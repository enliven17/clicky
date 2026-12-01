// Run with: npx tsx --test tests/grid.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { niceStep, rowEdge18, to18 } from "../convex/lib/decimal";
import { COL_SEC, estimateVol, firstBettableCol, gridParams, multiplier, touched18 } from "../convex/lib/grid";

test("to18 parses decimals and scientific notation exactly", () => {
  assert.equal(to18("73.61"), 73_610_000_000_000_000_000n);
  assert.equal(to18("0.0000021782"), 2_178_200_000_000n);
  assert.equal(to18(5e-8), 50_000_000_000n);
  assert.equal(to18("1.5e3"), 1_500n * 10n ** 18n);
  // CoinGecko sends ~60 decimals: extra digits are truncated, not rounded
  assert.equal(to18("0.874589335254902062016195468026"), 874_589_335_254_902_062n);
  assert.throws(() => to18("abc"));
});

test("niceStep picks 1/2/2.5/5 multiples at or above the input", () => {
  assert.equal(niceStep(0.037), 0.05);
  assert.equal(niceStep(42), 50);
  assert.equal(niceStep(1.09e-9), 2e-9);
  assert.equal(niceStep(0.2), 0.2);
  assert.equal(niceStep(2.2), 2.5);
});

test("rowEdge18 is exact for tiny steps", () => {
  assert.equal(rowEdge18(436, 5e-9), 2_180_000_000_000n); // 436 * 0.000000005 = 0.00000218
  assert.equal(rowEdge18(368, 0.2), 73_600_000_000_000_000_000n);
});

test("touched18: carried price, swaps in window, and jumps across the band", () => {
  const lo = 100n;
  const hi = 101n;
  assert.equal(touched18(100n, [], lo, hi), true, "carried price already in band");
  assert.equal(touched18(99n, [], lo, hi), false, "no swap, price stays outside");
  assert.equal(touched18(99n, [100n], lo, hi), true, "swap lands in band");
  assert.equal(touched18(99n, [102n], lo, hi), true, "jump from below to above crosses band");
  assert.equal(touched18(null, [102n, 98n], lo, hi), true, "jump between two swaps crosses band");
  assert.equal(touched18(103n, [104n, 105n], lo, hi), false, "stays above band");
  assert.equal(touched18(null, [], lo, hi), false, "no data is never a win");
});

test("estimateVol clamps realized volatility around the fallback", () => {
  const fallback = 0.5;
  const flat = Array.from({ length: 20 }, (_, i) => ({ t: 1000 + i, p: 2000 }));
  assert.equal(estimateVol(flat, fallback), fallback * 0.35);
  const wild = Array.from({ length: 20 }, (_, i) => ({ t: 1000 + i, p: 2000 + (i % 2 ? -50 : 50) }));
  assert.equal(estimateVol(wild, fallback), fallback * 4);
});

test("gridParams sizes rows to the asset's price", () => {
  const sol = Array.from({ length: 30 }, (_, i) => ({ t: i, p: 73.6 + (i % 2 ? 0.01 : -0.01) }));
  const { step } = gridParams(sol, 73.6);
  assert.ok(step >= 0.03 && step <= 0.5, `SOL step ${step}`);
  const bonk = Array.from({ length: 30 }, (_, i) => ({ t: i, p: 2.18e-6 }));
  const tiny = gridParams(bonk, 2.18e-6).step;
  assert.ok(tiny > 0 && tiny < 1e-8, `BONK step ${tiny}`);
});

test("multiplier stays within [1.1, 99] and grows away from spot", () => {
  const near = multiplier(2000, 2000, 2001, COL_SEC * 2, 0.5);
  const far = multiplier(2000, 2010, 2011, COL_SEC * 2, 0.5);
  assert.ok(near >= 1.1 && near <= 99);
  assert.ok(far > near && far <= 99);
});

test("firstBettableCol leaves a full window beyond the ~5s stream lag", () => {
  assert.equal(firstBettableCol(100), 23);
  assert.equal(firstBettableCol(104.9), 23);
});

test("stepDigits gives enough decimals for every row size", async () => {
  const { stepDigits } = await import("../src/data");
  assert.equal(stepDigits(200), 0);
  assert.equal(stepDigits(0.25), 2);
  assert.equal(stepDigits(0.001), 3);
  assert.equal(stepDigits(5e-9), 9);
  assert.equal(stepDigits(2.5e-9), 10);
});
