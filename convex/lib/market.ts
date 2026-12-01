import { ASSETS_CONFIG, estimateVol, priceTo8, type AssetId, type Tick, type Tick8 } from "./grid";

export type SpotSnapshot = {
  price: number;
  vol: number;
  source: "coinbase" | "binance";
  tsSec: number;
};

/**
 * On-demand spot price + recent volatility fetch.
 * Zero background polling: only called when a user requests a quote.
 */
export async function fetchLiveSpot(assetId: AssetId): Promise<SpotSnapshot> {
  const cfg = ASSETS_CONFIG[assetId];

  // Primary: Coinbase Exchange recent trades (true USD, global, no API key)
  try {
    const res = await fetch(`https://api.exchange.coinbase.com/products/${cfg.coinbaseProduct}/trades?limit=40`, {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const trades = (await res.json()) as Array<{ time: string; price: string }>;
      if (Array.isArray(trades) && trades.length > 0) {
        const ticks: Tick[] = trades
          .map((tr) => ({ t: Date.parse(tr.time) / 1000, p: Number(tr.price) }))
          .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.p))
          .reverse();
        if (ticks.length > 0) {
          const latest = ticks[ticks.length - 1];
          return {
            price: latest.p,
            vol: estimateVol(ticks, cfg.fallbackVol),
            source: "coinbase",
            tsSec: latest.t,
          };
        }
      }
    }
  } catch {
    /* fallback to Binance */
  }

  // Fallback: Binance aggTrades
  const res = await fetch(`https://api.binance.com/api/v3/aggTrades?symbol=${cfg.binanceSymbol}&limit=40`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Failed to fetch spot price for ${assetId}`);
  const trades = (await res.json()) as Array<{ T: number; p: string }>;
  const ticks: Tick[] = trades
    .map((tr) => ({ t: tr.T / 1000, p: Number(tr.p) }))
    .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.p));
  if (ticks.length === 0) throw new Error(`No trades returned for ${assetId}`);
  const latest = ticks[ticks.length - 1];
  return {
    price: latest.p,
    vol: estimateVol(ticks, cfg.fallbackVol),
    source: "binance",
    tsSec: latest.t,
  };
}

/**
 * Fetches exact trade ticks covering [windowStart, windowEnd) for on-chain settlement.
 * Returns null if neither exchange can provide verified coverage for the window.
 */
export async function fetchWindowTicks8(
  assetId: AssetId,
  windowStart: number,
  windowEnd: number,
): Promise<Tick8[] | null> {
  const cfg = ASSETS_CONFIG[assetId];

  // Primary: Coinbase Exchange recent trades (covers last several seconds/minutes with exact USD prints)
  try {
    const res = await fetch(`https://api.exchange.coinbase.com/products/${cfg.coinbaseProduct}/trades?limit=200`, {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const trades = (await res.json()) as Array<{ time: string; price: string }>;
      if (Array.isArray(trades) && trades.length > 0) {
        const all: Tick8[] = trades
          .map((tr) => ({ t: Date.parse(tr.time) / 1000, p8: priceTo8(Number(tr.price)) }))
          .filter((k) => Number.isFinite(k.t))
          .reverse();
        const oldest = all[0]?.t ?? Infinity;
        const newest = all[all.length - 1]?.t ?? 0;
        // Covered if Coinbase's returned window spans [windowStart, windowEnd]
        if (oldest <= windowStart + 1 && newest >= windowEnd - 1) {
          return all;
        }
      }
    }
  } catch {
    /* try Binance historical window */
  }

  // Fallback: Binance exact time-range aggTrades (works even for older windows!)
  try {
    const startMs = Math.floor((windowStart - 2) * 1000);
    const endMs = Math.ceil((windowEnd + 2) * 1000);
    const res = await fetch(
      `https://api.binance.com/api/v3/aggTrades?symbol=${cfg.binanceSymbol}&startTime=${startMs}&endTime=${endMs}&limit=1000`,
      { headers: { Accept: "application/json" } },
    );
    if (res.ok) {
      const trades = (await res.json()) as Array<{ T: number; p: string }>;
      if (Array.isArray(trades) && trades.length > 0) {
        return trades
          .map((tr) => ({ t: tr.T / 1000, p8: priceTo8(Number(tr.p)) }))
          .filter((k) => Number.isFinite(k.t));
      }
    }
  } catch {
    /* return null so resolver skips safely instead of mis-settling */
  }

  return null;
}
