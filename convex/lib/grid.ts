import { niceStep } from "./decimal";

export const COL_SEC = 5;
export const MIN_MULT = 1.1;
export const MAX_MULT = 99;
const HOUSE = 0.8;

export type Tick = { t: number; p: number };

/** Matches the client: the swap stream lags the chain by ~5s, so bets start one full window past that. */
export function firstBettableCol(nowSec: number): number {
  return Math.floor(nowSec / COL_SEC) + 3;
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

/**
 * DEX prices move in discrete swaps, so the path is the last swap price carried forward.
 * A band is touched if the carried price at t0, any swap in [t0, t1), or a jump between them crosses it.
 */
export function touched18(carried: bigint | null, inWindow: bigint[], lo: bigint, hi: bigint): boolean {
  let last = carried;
  if (last !== null && last >= lo && last <= hi) return true;
  for (const p of inWindow) {
    if (p >= lo && p <= hi) return true;
    if (last !== null && (last < p ? last : p) <= hi && (last > p ? last : p) >= lo) return true;
    last = p;
  }
  return false;
}

/** Std-dev per sqrt(second) from recent ticks, clamped around fallbackVol. */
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

/** Grid row height + baseline volatility for a pool, sized so one row is roughly one 5s move. */
export function gridParams(ticks: Tick[], price: number): { step: number; vol: number } {
  const vol = estimateVol(ticks, price * 3e-4);
  const step = niceStep(Math.max(price * 5e-4, vol * Math.sqrt(COL_SEC) * 0.8));
  return { step, vol };
}
