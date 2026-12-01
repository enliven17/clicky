export type AssetId = "ETH" | "BTC" | "SOL" | "???";

export type Asset = {
  id: AssetId;
  start: number;
  step: number; // price band height of one grid row
  vol: number; // simulated std-dev per sqrt(second)
  color: string;
  glyph: string;
  soon?: boolean;
};

export const ASSETS: Asset[] = [
  { id: "ETH", start: 1763.9, step: 1, vol: 0.48, color: "#6f7cf0", glyph: "◆" },
  { id: "BTC", start: 62931.6, step: 25, vol: 12, color: "#f7931a", glyph: "₿" },
  { id: "SOL", start: 73.45, step: 0.05, vol: 0.024, color: "#111", glyph: "≡", soon: true },
  { id: "???", start: 442.9, step: 0.25, vol: 0.12, color: "#c6f432", glyph: "?" },
];

export type User = {
  name: string;
  handle: string;
  color: string;
  trades?: number;
  volume?: string;
  pnl?: number;
  pnlPct?: number;
};

export const ME: User = { name: "Loving Abbot", handle: "lovingabbot40659", color: "#f5b82e", trades: 0, volume: "$0", pnl: 0, pnlPct: 0 };

export const TRADERS: User[] = [
  { name: "forret", handle: "forretevm", color: "#f8d24a", trades: 366, volume: "$2k", pnl: 142, pnlPct: 8.5 },
  { name: "vssema11", handle: "vssema11", color: "#e2554f", trades: 475, volume: "$47.5", pnl: 2, pnlPct: 4.3 },
  { name: "w1zzy", handle: "w1zzy72", color: "#a33a3a", trades: 422, volume: "$42.2", pnl: -0.75, pnlPct: -1.8 },
  { name: "Vampire", handle: "degenvampir", color: "#4c8a7c", trades: 712, volume: "$71.2", pnl: -5, pnlPct: -7.2 },
  { name: "Ren", handle: "to_the_mars_", color: "#d9a35e", trades: 501, volume: "$50.1", pnl: -7.9, pnlPct: -15.9 },
  { name: "Mr Lucky", handle: "sporadiccuisine493", color: "#e66bd0", trades: 1840, volume: "$92k", pnl: -10000, pnlPct: -11.3 },
];

export const LEADERBOARD: User[] = [
  { name: "Mr Lucky", handle: "sporadiccuisine493", color: "#e66bd0", pnl: 18351.2 },
  { name: "Flabby Technicality", handle: "flabbytechnicality503", color: "#f9a58b", pnl: 1081.4 },
  { name: "All-important Stinker", handle: "allimportantstinker606", color: "#6cc6f2", pnl: 350.41 },
  { name: "Partylife", handle: "artyxeth", color: "#8fb4e8", pnl: 347.69 },
  { name: "Apocalyptic Breakaway", handle: "apocalypticbreakaway710", color: "#f6b8d8", pnl: 327 },
  { name: "The Tappening", handle: "thetappeningishere", color: "#eeeeee", pnl: 204.54 },
  { name: "Lithio31", handle: "lithio31", color: "#5cc0c7", pnl: 155.49 },
  { name: "Aloncusen", handle: "danhnguyenbt91", color: "#6ea14f", pnl: 108.67 },
  { name: "forret", handle: "forretevm", color: "#f8d24a", pnl: 43.44 },
  { name: "Skipper", handle: "skipperbtc", color: "#c0602a", pnl: 14.53 },
  { name: "Night Owl", handle: "nightowl", color: "#9a85e8", pnl: 9.8 },
  { name: "Gummy", handle: "gummybear22", color: "#f08080", pnl: 4.12 },
];

export type Battle = {
  id: string;
  title: string;
  status: "waiting" | "upcoming" | "live";
  players: number;
  maxPlayers: number;
  prize: number;
  startsInSec?: number;
  date?: string;
  host?: boolean;
  mine?: boolean;
  assets: AssetId[];
  roster: string[]; // handles
};

export const BATTLES: Battle[] = [
  {
    id: "main",
    title: "Community Battles",
    status: "upcoming",
    players: 10,
    maxPlayers: 64,
    prize: 500,
    startsInSec: 23 * 3600 + 14 * 60,
    date: "Nov 19, 20:00 GMT+3",
    host: true,
    assets: ["BTC", "ETH", "???"],
    roster: ["sporadiccuisine493", "forretevm", "artyxeth", "lithio31"],
  },
  { id: "open", title: "Open Battle", status: "waiting", players: 0, maxPlayers: 50, prize: 0, assets: ["BTC", "ETH", "???"], roster: [] },
  {
    id: "night",
    title: "Midnight Shift",
    status: "live",
    players: 18,
    maxPlayers: 32,
    prize: 120,
    assets: ["???"],
    roster: ["degenvampir", "to_the_mars_", "w1zzy72", "vssema11"],
  },
  {
    id: "duo",
    title: "Chrome vs Gold",
    status: "upcoming",
    players: 2,
    maxPlayers: 2,
    prize: 50,
    startsInSec: 2 * 3600 + 5 * 60,
    date: "Nov 18, 23:00 GMT+3",
    assets: ["ETH"],
    roster: ["flabbytechnicality503", "allimportantstinker606"],
  },
];

export const STAKES = [0.1, 0.5, 1, 5, 10, 25, 50];

export const fmtUsd = (n: number, digits = 2) =>
  "$" + n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const fmtSigned = (n: number) => (n >= 0 ? "+" : "-") + fmtUsd(Math.abs(n));

