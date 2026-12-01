import { useEffect, useState } from "react";
import type { Asset, AssetId } from "./data";
import type { Tick } from "./grid";

const KEEP_SEC = 180;
const COINBASE_WS = "wss://ws-feed.exchange.coinbase.com";
const BINANCE_WS = "wss://stream.binance.com:9443/stream?streams=ethusdt@aggTrade/btcusdt@aggTrade/solusdt@aggTrade";

export type FeedStatus = "connecting" | "live" | "reconnecting";

function estimateLocalVol(ticks: Tick[], fallback: number): number {
  const minV = fallback * 0.35;
  const maxV = fallback * 4.0;
  if (ticks.length < 4) return fallback;
  let sumSq = 0;
  let count = 0;
  for (let i = Math.max(1, ticks.length - 40); i < ticks.length; i++) {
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

async function seedAsset(asset: Asset): Promise<Tick[]> {
  // Seed recent real trades from Coinbase Exchange REST (fallback to Binance REST)
  try {
    const res = await fetch(`https://api.exchange.coinbase.com/products/${asset.coinbaseProduct}/trades?limit=60`);
    if (res.ok) {
      const rows = (await res.json()) as Array<{ time: string; price: string }>;
      const ticks = rows
        .map((r) => ({ t: Date.parse(r.time) / 1000, p: Number(r.price) }))
        .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.p))
        .reverse();
      if (ticks.length > 0) return ticks;
    }
  } catch {
    /* fallback to Binance */
  }
  try {
    const res = await fetch(`https://api.binance.com/api/v3/aggTrades?symbol=${asset.binanceSymbol}&limit=60`);
    if (res.ok) {
      const rows = (await res.json()) as Array<{ T: number; p: string }>;
      const ticks = rows
        .map((r) => ({ t: r.T / 1000, p: Number(r.p) }))
        .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.p));
      if (ticks.length > 0) return ticks;
    }
  } catch {
    /* ignore */
  }
  return [];
}

// Singleton live price manager so switching routes does NOT tear down or re-fetch WS
type SharedPriceStore = {
  feeds: Record<AssetId, Tick[]>;
  vols: Record<AssetId, number>;
  prices: Record<AssetId, number>;
  targets: Record<AssetId, number>;
  display: Record<AssetId, number>;
  status: FeedStatus;
  source: "coinbase" | "binance";
  ready: boolean;
  started: boolean;
  subs: Set<() => void>;
};

let shared: SharedPriceStore | null = null;

function ensureStore(assets: Asset[]): SharedPriceStore {
  if (shared) return shared;
  const feeds = Object.fromEntries(assets.map((a) => [a.id, [] as Tick[]])) as Record<AssetId, Tick[]>;
  const vols = Object.fromEntries(assets.map((a) => [a.id, a.vol])) as Record<AssetId, number>;
  const prices = Object.fromEntries(assets.map((a) => [a.id, a.start])) as Record<AssetId, number>;
  const targets = { ...prices };
  const display = { ...prices };
  shared = {
    feeds,
    vols,
    prices,
    targets,
    display,
    status: "connecting",
    source: "coinbase",
    ready: false,
    started: false,
    subs: new Set(),
  };
  return shared;
}

function notify(store: SharedPriceStore) {
  store.subs.forEach((f) => f());
}

/** Records a real exchange print as the target; a 60ms sampler eases the visual line smoothly to it. */
function setRealPrice(store: SharedPriceStore, asset: Asset, price: number, tsSec: number) {
  store.targets[asset.id] = price;
  store.prices = { ...store.prices, [asset.id]: price };
  const h = store.feeds[asset.id];
  if (h.length === 0) {
    store.display[asset.id] = price;
    h.push({ t: tsSec, p: price });
  }
}

/** Resamples seeded historical trades onto an even 0.25s grid with gentle smoothing so the initial line is organic. */
function smoothSeed(raw: Tick[]): Tick[] {
  if (raw.length < 2) return raw;
  const tStart = raw[0].t;
  const tEnd = raw[raw.length - 1].t;
  const step = 0.25;
  const out: Tick[] = [];
  let idx = 0;
  let ema = raw[0].p;
  for (let t = tStart; t <= tEnd; t += step) {
    while (idx + 1 < raw.length && raw[idx + 1].t <= t) idx++;
    ema += (raw[idx].p - ema) * 0.35;
    out.push({ t, p: ema });
  }
  out.push({ t: tEnd, p: raw[raw.length - 1].p });
  return out;
}

function startLiveFeed(assets: Asset[], store: SharedPriceStore) {
  if (store.started) return;
  store.started = true;

  const byCoinbase = new Map(assets.map((a) => [a.coinbaseProduct, a]));
  const byBinance = new Map(assets.map((a) => [a.binanceSymbol.toLowerCase(), a]));
  let lastTickAt = 0;
  let ws: WebSocket | null = null;
  let useBinance = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let uiThrottle = 0;

  const maybeNotify = (force = false) => {
    const now = Date.now();
    if (force || now - uiThrottle >= 220) {
      uiThrottle = now;
      notify(store);
    }
  };

  // 1. Seed initial real prices via REST
  Promise.all(
    assets.map(async (a) => {
      const ticks = await seedAsset(a);
      if (ticks.length > 0) {
        const lastP = ticks[ticks.length - 1].p;
        store.feeds[a.id] = smoothSeed(ticks);
        store.prices = { ...store.prices, [a.id]: lastP };
        store.targets[a.id] = lastP;
        store.display[a.id] = lastP;
        store.vols[a.id] = estimateLocalVol(ticks, a.vol);
      }
    }),
  ).then(() => {
    const hasAll = assets.some((a) => store.feeds[a.id].length > 0);
    if (hasAll) {
      store.ready = true;
      store.status = "live";
      maybeNotify(true);
    }
  });

  // Even 75ms visual sampler: glides smoothly toward the latest real exchange print (zero fake drift)
  setInterval(() => {
    if (!store.ready) return;
    const now = Date.now() / 1000;
    for (const a of assets) {
      const h = store.feeds[a.id];
      if (h.length === 0) continue;
      const target = store.targets[a.id];
      const cur = store.display[a.id];
      const next = cur + (target - cur) * 0.24;
      store.display[a.id] = next;
      const last = h[h.length - 1];
      const t = last && now <= last.t ? last.t + 0.001 : now;
      h.push({ t, p: next });
      const cutoff = t - KEEP_SEC;
      while (h.length > 2 && h[0].t < cutoff) h.shift();
    }
  }, 75);

  // 2. Connect live WebSocket (Coinbase primary, Binance failover)
  const connect = () => {
    if (ws) {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    }
    const url = useBinance ? BINANCE_WS : COINBASE_WS;
    store.source = useBinance ? "binance" : "coinbase";
    ws = new WebSocket(url);

    ws.onopen = () => {
      if (!useBinance && ws) {
        ws.send(
          JSON.stringify({
            type: "subscribe",
            product_ids: assets.map((a) => a.coinbaseProduct),
            channels: ["ticker"],
          }),
        );
      }
      store.status = "live";
      maybeNotify(true);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (!useBinance) {
          if (msg.type === "ticker" && msg.product_id && msg.price) {
            const a = byCoinbase.get(msg.product_id);
            const p = Number(msg.price);
            if (a && Number.isFinite(p)) {
              const t = msg.time ? Date.parse(msg.time) / 1000 : Date.now() / 1000;
              setRealPrice(store, a, p, t);
              lastTickAt = Date.now();
              store.ready = true;
              store.status = "live";
              maybeNotify();
            }
          }
        } else if (msg.data?.s && msg.data?.p) {
          const a = byBinance.get(String(msg.data.s).toLowerCase());
          const p = Number(msg.data.p);
          if (a && Number.isFinite(p)) {
            const t = msg.data.T ? msg.data.T / 1000 : Date.now() / 1000;
            setRealPrice(store, a, p, t);
            lastTickAt = Date.now();
            store.ready = true;
            store.status = "live";
            maybeNotify();
          }
        }
      } catch {
        /* ignore malformed frame */
      }
    };

    ws.onerror = () => {
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
    };

    ws.onclose = () => {
      store.status = "reconnecting";
      maybeNotify(true);
      useBinance = !useBinance;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connect, 1800);
    };
  };

  connect();

  // Watchdog: if no tick arrives for 8s, failover to the other exchange
  setInterval(() => {
    if (lastTickAt > 0 && Date.now() - lastTickAt > 8000) {
      lastTickAt = Date.now();
      store.status = "reconnecting";
      maybeNotify(true);
      useBinance = !useBinance;
      connect();
    }
  }, 4000);
}

/** Live real-time exchange price feeds per asset. Only starts when the app mounts (zero idle background calls). */
export function usePriceFeeds(assets: Asset[]) {
  const store = ensureStore(assets);
  const [, setTick] = useState(0);

  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    store.subs.add(fn);
    startLiveFeed(assets, store);
    return () => {
      store.subs.delete(fn);
    };
  }, [assets, store]);

  return {
    feeds: store.feeds,
    prices: store.prices,
    vols: store.vols,
    status: store.status,
    source: store.source,
    ready: store.ready,
  };
}
