// Run: node src/grid.check.ts
import assert from "node:assert/strict";
import { MAX_MULT, MIN_MULT, cellHash, multiplier, touched } from "./grid.ts";

// nearer cells pay less, far cells pay more, everything inside [MIN, MAX]
assert.ok(multiplier(100, 99.875, 100.125, 5, 0.12) < multiplier(100, 100.25, 100.5, 5, 0.12));
assert.ok(multiplier(100, 99.875, 100.125, 5, 0.12) >= MIN_MULT);
// a band around the price gets pricier with time
assert.ok(multiplier(100, 99.875, 100.125, 50, 0.12) > multiplier(100, 99.875, 100.125, 5, 0.12));
assert.ok(multiplier(100, 101, 101.25, 5, 0.2) > multiplier(100, 100.5, 100.75, 5, 0.2));
assert.equal(multiplier(100, 150, 151, 1, 0.12), MAX_MULT);
// a far band gets cheaper the more time it has
assert.ok(multiplier(100, 101, 101.25, 30, 0.2) < multiplier(100, 101, 101.25, 5, 0.2));

const h = [
  { t: 0, p: 100 },
  { t: 1, p: 100.1 },
  { t: 2, p: 100.9 }, // jumps over 100.5..100.75 between t=1 and t=2
  { t: 3, p: 100 },
];
assert.equal(touched(h, 0, 4, 100.05, 100.15), true);
assert.equal(touched(h, 1, 3, 100.5, 100.75), true, "crossing between ticks counts");
assert.equal(touched(h, 3, 4, 100.5, 100.75), false);
assert.equal(touched(h, 0, 4, 101, 102), false);

const v = cellHash(3, -2);
assert.ok(v >= 0 && v < 1 && v === cellHash(3, -2));
console.log("grid ok");
