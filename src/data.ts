export type AssetCategory = "major" | "meme" | "stock" | "long-tail";

/** A tradable market: one Solana DEX pool, priced by its on-chain swaps (via CoinGecko). */
export type Asset = {
  id: string; // pool address
  symbol: string;
  name: string;
  image?: string;
  category: AssetCategory;
  step: number; // price band height of one grid row
  vol: number; // baseline std-dev per sqrt(second)
  price: number;
  change24h: number;
  liquidityUsd: number;
  volume24h: number;
  color: string;
};

export const CATEGORY_LABEL: Record<AssetCategory, string> = {
  major: "Majors",
  meme: "Memecoins",
  stock: "xStocks",
  "long-tail": "Long tail",
};

const CANONICAL_SYMBOL: Record<string, string> = {
  cbbtc: "BTC",
  wbtc: "BTC",
  weth: "ETH",
  wsol: "SOL",
};

/** Clean display symbol for wrapped majors on Solana (cbBTC -> BTC, WETH -> ETH). */
export function displaySymbol(symbol: string) {
  return CANONICAL_SYMBOL[symbol.toLowerCase()] ?? symbol;
}

export function colorFor(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}

/** Decimals needed to print multiples of `step` exactly (0.25 -> 2, 5e-9 -> 9). */
export function stepDigits(step: number) {
  for (let d = 0; d <= 14; d++) {
    const x = step * 10 ** d;
    // relative tolerance: an absolute one would call 5e-9 "whole" at d = 0
    if (x >= 1 - 1e-9 && Math.abs(x - Math.round(x)) < 1e-6 * x) return d;
  }
  return 14;
}

/** USD price with enough significant digits for anything from $100k BTC to $0.000002 BONK. */
export function fmtPrice(p: number) {
  if (!Number.isFinite(p) || p <= 0) return "$–";
  if (p >= 1) return "$" + p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: p >= 1000 ? 2 : 4 });
  const digits = Math.min(14, 3 - Math.floor(Math.log10(p)));
  return "$" + p.toFixed(digits);
}

export type User = {
  name: string;
  handle: string;
  color: string;
  address?: string;
  trades?: number;
  volume?: string;
  pnl?: number;
  pnlPct?: number;
};

export const PALETTE = ["#ff5a1f", "#6f7cf0", "#1a9a52", "#f7931a", "#e66bd0", "#5cc0c7", "#9a85e8", "#d9a35e"];

/** Base58 Solana addresses are case-sensitive: never lowercase them. */
export function userFromAddress(addr: string, extra?: Partial<User>): User {
  const short = addr.length > 10 ? `${addr.slice(0, 4)}…${addr.slice(-4)}` : addr;
  return {
    name: short,
    handle: addr.slice(0, 8),
    color: colorFor(addr),
    address: addr,
    ...extra,
  };
}

export const STAKES = [0.1, 0.5, 1, 5, 10, 25, 50];

export const fmtUsd = (n: number, digits = 2) =>
  "$" + n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const fmtSigned = (n: number) => (n >= 0 ? "+" : "-") + fmtUsd(Math.abs(n));
