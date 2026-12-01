export type AssetId = "ETH" | "BTC" | "SOL";

export type Asset = {
  id: AssetId;
  pair: string;
  coinbaseProduct: string;
  binanceSymbol: string;
  start: number;
  step: number; // price band height of one grid row
  vol: number; // baseline std-dev per sqrt(second)
  color: string;
  glyph: string;
  soon?: boolean;
};

export const ASSETS: Asset[] = [
  { id: "ETH", pair: "ETH-USD", coinbaseProduct: "ETH-USD", binanceSymbol: "ETHUSDT", start: 1710, step: 1, vol: 0.48, color: "#6f7cf0", glyph: "◆" },
  { id: "BTC", pair: "BTC-USD", coinbaseProduct: "BTC-USD", binanceSymbol: "BTCUSDT", start: 63000, step: 25, vol: 12, color: "#f7931a", glyph: "₿" },
  { id: "SOL", pair: "SOL-USD", coinbaseProduct: "SOL-USD", binanceSymbol: "SOLUSDT", start: 75, step: 0.05, vol: 0.024, color: "#111111", glyph: "≡" },
];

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

const PALETTE = ["#ff5a1f", "#6f7cf0", "#1a9a52", "#f7931a", "#e66bd0", "#5cc0c7", "#9a85e8", "#d9a35e"];

export function userFromAddress(addr: string, extra?: Partial<User>): User {
  const low = addr.toLowerCase();
  let h = 0;
  for (let i = 0; i < low.length; i++) h = (h * 31 + low.charCodeAt(i)) | 0;
  const color = PALETTE[Math.abs(h) % PALETTE.length];
  const short = low.length > 10 ? `${low.slice(0, 6)}…${low.slice(-4)}` : low;
  return {
    name: short,
    handle: low.slice(2, 10),
    color,
    address: low,
    ...extra,
  };
}

export const STAKES = [0.1, 0.5, 1, 5, 10, 25, 50];

export const fmtUsd = (n: number, digits = 2) =>
  "$" + n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const fmtSigned = (n: number) => (n >= 0 ? "+" : "-") + fmtUsd(Math.abs(n));
