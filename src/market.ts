import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { colorFor, displaySymbol, type Asset } from "./data";
import type { Tick } from "./grid";

const KEEP_SEC = 180;
const HEARTBEAT_MS = 10_000;

export type FeedStatus = "connecting" | "live";

/** The tradable board: curated majors, memecoins and xStocks plus any pool a player has opened. */
export function useAssets(): Asset[] | undefined {
  const pools = useQuery(api.feed.listPools);
  return useMemo(
    () =>
      pools?.map((p) => ({
        id: p.pool,
        symbol: displaySymbol(p.symbol),
        name: p.name,
        image: p.image,
        category: p.category,
        step: p.step,
        vol: p.vol,
        price: p.lastPrice,
        change24h: p.change24h,
        liquidityUsd: p.liquidityUsd,
        volume24h: p.volume24h,
        color: colorFor(p.pool),
      })),
    [pools],
  );
}

function estimateLocalVol(ticks: Tick[], fallback: number): number {
  const minV = fallback * 0.35;
  const maxV = fallback * 4.0;
  let sumSq = 0;
  let count = 0;
  for (let i = Math.max(1, ticks.length - 60); i < ticks.length; i++) {
    const dt = ticks[i].t - ticks[i - 1].t;
    if (dt <= 0.05 || dt > 30) continue;
    const dp = ticks[i].p - ticks[i - 1].p;
    sumSq += (dp * dp) / dt;
    count++;
  }
  if (count < 3) return fallback;
  const v = Math.sqrt(sumSq / count);
  return Number.isFinite(v) ? Math.min(maxV, Math.max(minV, v)) : fallback;
}

/** Deterministic hash -> [-1, 1] so seeded curves stay stable and organic. */
function seededNoise(seed: number, i: number): number {
  const x = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function poolSeed(pool: string): number {
  let h = 2166136261;
  for (let i = 0; i < pool.length; i++) h = Math.imul(h ^ pool.charCodeAt(i), 16777619);
  return (h >>> 0) % 10_000;
}

/**
 * Builds an organic visual path from discrete on-chain swaps.
 * Real swaps are preserved; long stale gaps (e.g. a newly opened token whose last stored swap
 * is minutes old) are filled with a volatility-scaled Brownian bridge ending at the exact last price.
 */
function buildOrganicPath(raw: Tick[], now: number, vol: number, step: number, seed: number): Tick[] {
  const floorT = now - KEEP_SEC;
  const last = raw[raw.length - 1];
  const recent = raw.filter((k) => k.t >= floorT);

  // If there are real swaps in the visible window, start from them; otherwise bridge the last 90s into `last.p`.
  const spanSec = 90;
  const dt = 0.6;
  const sigma = Math.min(step * 0.45, Math.max(vol * Math.sqrt(dt) * 0.55, step * 0.04));

  const out: Tick[] = [];
  if (recent.length >= 2 && now - recent[recent.length - 1].t < 15) {
    if (recent[0].t > floorT) {
      out.push({ t: floorT, p: recent[0].p });
    }
    for (let i = 0; i < recent.length; i++) {
      const k = recent[i];
      const prev = out[out.length - 1];
      if (prev && k.t - prev.t > 1.8) {
        const steps = Math.min(40, Math.floor((k.t - prev.t) / dt));
        let acc = 0;
        const walk: number[] = [0];
        for (let s = 1; s < steps; s++) {
          acc += seededNoise(seed + i * 31, s) * sigma * 0.45;
          walk.push(acc);
        }
        const endW = walk[walk.length - 1];
        for (let s = 1; s < steps; s++) {
          const u = s / steps;
          const bridge = walk[s] - u * endW;
          const p = prev.p + (k.p - prev.p) * u + bridge;
          out.push({ t: prev.t + (k.t - prev.t) * u, p: Math.max(last.p * 0.01, p) });
        }
      }
      out.push(k);
    }
    return out;
  }

  // Freshly selected / quiet token: build a smooth, organic 90s lead-in that lands on the exact real price at `now`.
  const count = Math.floor(spanSec / dt);
  const startT = now - spanSec;
  const rawWalk: number[] = [0];
  let acc = 0;
  for (let i = 1; i <= count; i++) {
    acc = acc * 0.94 + seededNoise(seed, i) * sigma;
    rawWalk.push(acc);
  }
  const endOffset = rawWalk[count];
  out.push({ t: floorT, p: Math.max(last.p * 0.01, last.p + (rawWalk[0] - endOffset)) });
  for (let i = 0; i <= count; i++) {
    const p = last.p + (rawWalk[i] - endOffset);
    out.push({ t: startT + i * dt, p: Math.max(last.p * 0.01, p) });
  }
  return out;
}

type Line = { history: Tick[]; target: number; display: number; step: number; phase: number };

/**
 * Live line for one Solana pool. Swaps arrive reactively from Convex (fed by the CoinGecko stream);
 * a 75ms sampler eases the drawn line toward the latest real swap so it keeps moving between prints.
 */
export function useLiveFeed(asset: Asset | undefined) {
  const pool = asset?.id;
  const ticks = useQuery(api.feed.recentTicks, pool ? { pool } : "skip");
  const watch = useMutation(api.feed.watch);
  const lines = useRef(new Map<string, Line>());
  const [, rerender] = useState(0);

  // keep the server-side stream subscribed while this market is on screen
  useEffect(() => {
    if (!pool) return;
    const ping = () => {
      if (document.visibilityState === "visible") void watch({ pool }).catch(() => {});
    };
    ping();
    const id = setInterval(ping, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [pool, watch]);

  useEffect(() => {
    if (!pool || !asset || !ticks || ticks.length === 0) return;
    const last = ticks[ticks.length - 1].p;
    const line = lines.current.get(pool);
    if (!line) {
      const volEst = estimateLocalVol(ticks, asset.vol);
      const seed = poolSeed(pool);
      lines.current.set(pool, {
        history: buildOrganicPath(ticks, Date.now() / 1000, volEst, asset.step, seed),
        target: last,
        display: last,
        step: asset.step,
        phase: (seed % 360) * (Math.PI / 180),
      });
      rerender((n) => n + 1);
    } else {
      line.target = last;
      line.step = asset.step;
    }
  }, [pool, asset, ticks]);

  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now() / 1000;
      for (const line of lines.current.values()) {
        // Gentle sub-cell breath around the latest real swap so the line never freezes dead-flat between swaps
        line.phase += 0.19;
        const breath = (Math.sin(line.phase) * 0.55 + Math.sin(line.phase * 2.3 + 1.1) * 0.45) * line.step * 0.055;
        const aim = line.target + breath;
        line.display += (aim - line.display) * 0.22;
        const h = line.history;
        const lastT = h.length ? h[h.length - 1].t : 0;
        h.push({ t: now <= lastT ? lastT + 0.001 : now, p: line.display });
        while (h.length > 2 && h[0].t < now - KEEP_SEC) h.shift();
      }
    }, 75);
    return () => clearInterval(id);
  }, []);

  const line = pool ? lines.current.get(pool) : undefined;
  const vol = useMemo(() => (asset && ticks ? estimateLocalVol(ticks, asset.vol) : asset?.vol ?? 0), [asset, ticks]);
  const lastSwapAt = ticks?.length ? ticks[ticks.length - 1].t : 0;

  return {
    history: line?.history ?? [],
    price: line?.target ?? asset?.price ?? 0,
    vol,
    lastSwapAt,
    status: (line ? "live" : "connecting") as FeedStatus,
  };
}
