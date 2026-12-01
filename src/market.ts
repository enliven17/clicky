import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { colorFor, type Asset } from "./data";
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
        symbol: p.symbol,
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

/** Swaps are discrete, so the seeded line holds each price until the next swap, anchored past the left edge. */
function stepPath(raw: Tick[], now: number): Tick[] {
  const out: Tick[] = [];
  const floorT = now - KEEP_SEC;
  if (raw.length > 0 && raw[0].t > floorT) {
    out.push({ t: floorT, p: raw[0].p });
  }
  for (const k of raw) {
    const prev = out[out.length - 1];
    if (prev && k.t > prev.t + 0.2) out.push({ t: k.t - 0.2, p: prev.p });
    out.push(k);
  }
  return out;
}

type Line = { history: Tick[]; target: number; display: number };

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
    if (!pool || !ticks || ticks.length === 0) return;
    const last = ticks[ticks.length - 1].p;
    const line = lines.current.get(pool);
    if (!line) {
      lines.current.set(pool, { history: stepPath(ticks, Date.now() / 1000), target: last, display: last });
      rerender((n) => n + 1);
    } else {
      line.target = last;
    }
  }, [pool, ticks]);

  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now() / 1000;
      for (const line of lines.current.values()) {
        line.display += (line.target - line.display) * 0.24;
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
