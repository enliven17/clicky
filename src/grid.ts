export type Tick = { t: number; p: number };

export const COL_SEC = 5; // seconds per grid column
export const MIN_MULT = 1.1;
export const MAX_MULT = 99;
const HOUSE = 0.8;

// Abramowitz-Stegun erf, |error| < 1.5e-7
const erf = (x: number) => {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
};
const phi = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));

/**
 * Payout multiplier for the price band [lo, hi] during the column that starts `dt` seconds from now.
 * ponytail: band widened by the in-window excursion, fat tails via a two-normal mixture;
 * replace with the pricing engine's quote once there is a backend.
 */
export function multiplier(price: number, lo: number, hi: number, dt: number, vol: number) {
  const s = vol * Math.sqrt(Math.max(dt, 0) + COL_SEC / 2);
  const w = 0.5 * vol * Math.sqrt(COL_SEC);
  const a = lo - w - price;
  const b = hi + w - price;
  const band = (k: number) => phi(b / (s * k)) - phi(a / (s * k));
  const p = 0.62 * band(1) + 0.38 * band(3.5);
  return Math.min(MAX_MULT, Math.max(MIN_MULT, HOUSE / Math.max(p, 1e-9)));
}

/** True if any tick inside [t0, t1) lies in the band [lo, hi], or the path crossed it between ticks. */
export function touched(history: Tick[], t0: number, t1: number, lo: number, hi: number) {
  let prev: Tick | undefined;
  for (const k of history) {
    if (k.t >= t1) break;
    if (k.t >= t0) {
      if (k.p >= lo && k.p <= hi) return true;
      if (prev && prev.t >= t0 && Math.min(prev.p, k.p) <= hi && Math.max(prev.p, k.p) >= lo) return true;
    }
    prev = k;
  }
  return false;
}

/** Deterministic 0..1 hash for a grid cell, used for the simulated crowd. */
export function cellHash(col: number, row: number) {
  let h = (col * 374761393 + row * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
