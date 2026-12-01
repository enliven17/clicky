import test from "node:test";
import assert from "node:assert/strict";
import {
  ASSETS_CONFIG,
  COL_SEC,
  estimateVol,
  firstBettableCol,
  multiplier,
  priceTo8,
  touched8,
  type Tick8,
} from "../convex/lib/grid.ts";

test("priceTo8 converts USD floats to 8-decimal fixed-point bigints", () => {
  assert.equal(priceTo8(1763.9), 176_390_000_000n);
  assert.equal(priceTo8(62931.65), 6_293_165_000_000n);
  assert.equal(priceTo8(73.45), 7_345_000_000n);
});

test("touched8 detects in-band hit, crossing between ticks, and ignores out-of-window ticks", () => {
  const ticks: Tick8[] = [
    { t: 99, p8: 100_000_000_000n }, // before window
    { t: 100.5, p8: 99_000_000_000n },
    { t: 102.0, p8: 102_000_000_000n }, // crosses [100, 101]
    { t: 105.0, p8: 100_500_000_000n }, // at window end (exclusive)
  ];
  assert.equal(touched8(ticks, 100, 105, 100_000_000_000n, 101_000_000_000n), true);
  assert.equal(touched8(ticks, 100, 105, 103_000_000_000n, 104_000_000_000n), false);

  // Only out-of-window ticks should not count as a hit
  const outOnly: Tick8[] = [
    { t: 99.9, p8: 100_500_000_000n },
    { t: 105.0, p8: 100_500_000_000n },
  ];
  assert.equal(touched8(outOnly, 100, 105, 100_000_000_000n, 101_000_000_000n), false);
});

test("estimateVol clamps realized volatility within safe bounds around fallback", () => {
  const eth = ASSETS_CONFIG.ETH;
  // Flat ticks -> clamped to minimum floor (0.35 * fallbackVol)
  const flat = Array.from({ length: 20 }, (_, i) => ({ t: 1000 + i, p: 2000 }));
  const vFlat = estimateVol(flat, eth.fallbackVol);
  assert.ok(vFlat >= eth.fallbackVol * 0.34 && vFlat <= eth.fallbackVol * 0.36);

  // Extreme swings -> clamped to maximum ceiling (4.0 * fallbackVol)
  const wild = Array.from({ length: 20 }, (_, i) => ({ t: 1000 + i, p: 2000 + (i % 2 === 0 ? 50 : -50) }));
  const vWild = estimateVol(wild, eth.fallbackVol);
  assert.ok(vWild <= eth.fallbackVol * 4.01);
});

test("multiplier stays within [1.1, 99] and increases farther from spot", () => {
  const near = multiplier(2000, 2000, 2001, COL_SEC * 2, 0.5);
  const far = multiplier(2000, 2010, 2011, COL_SEC * 2, 0.5);
  assert.ok(near >= 1.1 && near <= 99);
  assert.ok(far > near && far <= 99);
});

test("firstBettableCol skips current and immediately-starting columns", () => {
  assert.equal(firstBettableCol(100), 22);
  assert.equal(firstBettableCol(104.9), 22);
});
