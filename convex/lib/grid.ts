export type AssetId = "ETH" | "BTC" | "SOL";

export type AssetConfig = {
  id: AssetId;
  pair: string;
  coinbaseProduct: string;
  binanceSymbol: string;
  step: number;
  fallbackVol: number;
};

export const ASSETS_CONFIG: Record<AssetId, AssetConfig> = {
  ETH: {
    id: "ETH",
    pair: "ETH-USD",
    coinbaseProduct: "ETH-USD",
    binanceSymbol: "ETHUSDT",
    step: 1,
    fallbackVol: 0.48,
  },
  BTC: {
    id: "BTC",
    pair: "BTC-USD",
    coinbaseProduct: "BTC-USD",
    binanceSymbol: "BTCUSDT",
    step: 25,
    fallbackVol: 12,
  },
  SOL: {
    id: "SOL",
    pair: "SOL-USD",
    coinbaseProduct: "SOL-USD",
    binanceSymbol: "SOLUSDT",
    step: 0.05,
    fallbackVol: 0.024,
  },
};

export const COL_SEC = 5;
export const MIN_MULT = 1.1;
export const MAX_MULT = 99;
const HOUSE = 0.8;

export type Tick = { t: number; p: number };
export type Tick8 = { t: number; p8: bigint };

export function priceTo8(p: number): bigint {
  return BigInt(Math.round(p * 1e8));
}

export function firstBettableCol(nowSec: number): number {
  return Math.floor(nowSec / COL_SEC) + 2;
}

const erf = (x: number) => {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-a * a);
  return s * y;
};

const phi = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));

export function multiplier(price: number, lo: number, hi: number, dt: number, vol: number): number {
  const s = vol * Math.sqrt(Math.max(dt, 0) + COL_SEC / 2);
  const w = 0.5 * vol * Math.sqrt(COL_SEC);
  const a = lo - w - price;
  const b = hi + w - price;
  const band = (k: number) => phi(b / (s * k)) - phi(a / (s * k));
  const p = 0.62 * band(1) + 0.38 * band(3.5);
  return Math.min(MAX_MULT, Math.max(MIN_MULT, HOUSE / Math.max(p, 1e-9)));
}

/** Exact 8-decimal band touch check inside [t0, t1). */
export function touched8(ticks: Tick8[], t0: number, t1: number, lo8: bigint, hi8: bigint): boolean {
  let prev: Tick8 | undefined;
  for (const k of ticks) {
    if (k.t >= t1) break;
    if (k.t >= t0) {
      if (k.p8 >= lo8 && k.p8 <= hi8) return true;
      if (prev && prev.t >= t0) {
        const minP = prev.p8 < k.p8 ? prev.p8 : k.p8;
        const maxP = prev.p8 > k.p8 ? prev.p8 : k.p8;
        if (minP <= hi8 && maxP >= lo8) return true;
      }
    }
    prev = k;
  }
  return false;
}

/** Estimates std-dev per sqrt(second) from recent ticks, clamped safely around fallbackVol. */
export function estimateVol(ticks: Tick[], fallbackVol: number): number {
  const minV = fallbackVol * 0.35;
  const maxV = fallbackVol * 4.0;
  if (ticks.length < 4) return fallbackVol;

  let sumSq = 0;
  let count = 0;
  for (let i = 1; i < ticks.length; i++) {
    const dt = ticks[i].t - ticks[i - 1].t;
    if (dt <= 0.05 || dt > 30) continue;
    const dp = ticks[i].p - ticks[i - 1].p;
    sumSq += (dp * dp) / dt;
    count++;
  }
  if (count < 3) return fallbackVol;
  const vol = Math.sqrt(sumSq / count);
  if (!Number.isFinite(vol)) return fallbackVol;
  return Math.min(maxV, Math.max(minV, vol));
}
