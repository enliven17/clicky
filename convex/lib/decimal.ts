/** 18-decimal fixed point, wide enough for $0.00000005 memecoins and $100k BTC alike. */
export const SCALE18 = 10n ** 18n;

/** Parses a decimal or scientific-notation string (or number) into an 18-decimal bigint, truncating extra digits. */
export function to18(input: string | number): bigint {
  const str = typeof input === "number" ? input.toPrecision(15) : input.trim();
  const m = /^(-?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(str);
  if (!m || (!m[2] && !m[3])) throw new Error(`Invalid decimal: ${str}`);
  const [, sign, ip = "", fp = "", ex = "0"] = m;
  const digits = BigInt((ip + fp).replace(/^0+(?=\d)/, "") || "0");
  const scale = 18 + Number(ex) - fp.length;
  const v = scale >= 0 ? digits * 10n ** BigInt(scale) : digits / 10n ** BigInt(-scale);
  return sign ? -v : v;
}

/** Smallest "nice" number (1, 2, 2.5, 5 x 10^k) that is >= x. */
export function niceStep(x: number): number {
  if (!(x > 0) || !Number.isFinite(x)) throw new Error(`Invalid step base: ${x}`);
  const exp = Math.floor(Math.log10(x));
  for (const k of [1, 2, 2.5, 5, 10]) {
    const s = Number((k * 10 ** exp).toPrecision(6));
    if (s >= x * (1 - 1e-9)) return s;
  }
  return Number((10 ** (exp + 1)).toPrecision(6));
}

/** Exact 18-decimal band edge for grid row `row` of height `step` (both sides compute it identically). */
export function rowEdge18(row: number, step: number): bigint {
  return BigInt(row) * to18(step);
}
