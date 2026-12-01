import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { fetchMarketTrades, fetchPools, fetchTokenPools, searchPools, trendingPools, type PoolMeta } from "./lib/coingecko";
import { gridParams } from "./lib/grid";
import { MIN_LIQUIDITY_USD, MIN_TXNS_24H, listable } from "./lib/listing";

type Category = "major" | "meme" | "stock" | "long-tail";

/** A market streams swaps from up to this many of its token's most active liquid pools. */
const MAX_MEMBERS = 5;

/**
 * Seed pools only identify the token; each market then gathers that token's busiest pools.
 * Picked for swap activity (tens of thousands of swaps a day) so every featured chart keeps moving.
 */
const FEATURED: Array<{ pool: string; category: Category }> = [
  { pool: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", category: "major" }, // SOL
  { pool: "HxA6SKW5qA4o12fjVgTpXdq2YnZ5Zv1s7SB4FFomsyLM", category: "major" }, // cbBTC
  { pool: "HktfL7iwGKT5QHjywQkcDnZXScoh811k7akrMZJkCcEF", category: "major" }, // WETH
  { pool: "3C5YE97HADPDxZehYq9Cis8AXr9aNyrUsczKzE1nDbW9", category: "meme" }, // TRUMP
  { pool: "zxTpi4BtaWX3mgdAPoezkMD1hxx8CdeCfrqXMWvSCLX", category: "meme" }, // STONK
  { pool: "Fe7bpDYCs74GqiCUF14HwgUMToPKV1d9mDYVX5BTohFr", category: "meme" }, // CLAUDIA
  { pool: "GUWkEzDVFeKz8ksSxEJ2AWoKSPAwsJYaVf5vy9JTwEHa", category: "meme" }, // EMBER
  { pool: "FjuBy7jjf9DXj9d3R7cHpvcnoFW2iQxf7F7P3vqx4Jza", category: "long-tail" }, // SPCX
  { pool: "4tm9bBHZQ6ZxhsYu8dQ45DCFqSw67eJpYuBpaJALJnBL", category: "long-tail" }, // XTEN
  { pool: "49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6", category: "stock" }, // NVDAx
  { pool: "8aDaBQkTrS6HVMjyc6EZebgdiaXhLYGriDWKWWp1NpFF", category: "stock" }, // TSLAx
  { pool: "4pCZCVEiYyT4efNdXUdL2tJF8VGMgiMXrZWq6FiNXhRw", category: "stock" }, // SPYx
];

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

type Member = { pool: string; liquidityUsd: number; txns24h: number };
type Listed = { pool: string; symbol: string; step: number };

/** The token's busiest liquid pools that price it directly (it is their base token). */
async function membersFor(mint: string): Promise<PoolMeta[]> {
  const pools = await fetchTokenPools(mint);
  return pools
    .filter((p) => p.baseToken === mint && listable(p))
    .sort((a, b) => b.txns24h - a.txns24h)
    .slice(0, MAX_MEMBERS);
}

/** Board stats for a market: price and change from its deepest pool, totals across all of them. */
function marketStats(members: PoolMeta[]) {
  const deepest = members.reduce((a, b) => (b.liquidityUsd > a.liquidityUsd ? b : a));
  return {
    members: members.map((m): Member => ({ pool: m.pool, liquidityUsd: m.liquidityUsd, txns24h: m.txns24h })),
    minLiquidityUsd: Math.min(...members.map((m) => m.liquidityUsd)),
    liquidityUsd: members.reduce((s, m) => s + m.liquidityUsd, 0),
    volume24h: members.reduce((s, m) => s + m.volume24h, 0),
    change24h: deepest.change24h,
    lastPrice: deepest.price,
  };
}

/** Loads REST swap history (about two minutes behind live) for a chart that is about to stream. */
export const seed = internalAction({
  args: { pool: v.string() },
  handler: async (ctx, { pool }): Promise<void> => {
    const p = await ctx.runQuery(internal.feed.getPool, { pool });
    if (!p) return;
    const { trades } = await fetchMarketTrades(p.members.map((m) => m.pool), p.baseToken);
    await ctx.runMutation(internal.feed.ingestHistory, { pool, trades: trades.map((t) => ({ ...t, pool })) });
  },
});

async function register(ctx: ActionCtx, mint: string, category: Category, featured: boolean): Promise<Listed> {
  const members = await membersFor(mint);
  if (members.length === 0) {
    throw new ConvexError(`Needs a pool with $${MIN_LIQUIDITY_USD / 1000}k+ liquidity and ${MIN_TXNS_24H}+ swaps/24h`);
  }
  const head = members[0];
  const stats = marketStats(members);
  const { trades } = await fetchMarketTrades(stats.members.map((m) => m.pool), mint);
  const price = trades.at(-1)?.p ?? stats.lastPrice;
  const { step, vol } = gridParams(trades, price);
  await ctx.runMutation(internal.feed.upsertPool, {
    pool: mint,
    name: `${head.symbol} on ${members.length} pool${members.length > 1 ? "s" : ""}`,
    symbol: head.symbol,
    baseToken: mint,
    image: head.image,
    dex: [...new Set(members.map((m) => m.dex))].join(", "),
    category,
    featured,
    step,
    vol,
    ...stats,
    lastPrice: price,
  });
  await ctx.runMutation(internal.feed.ingestHistory, { pool: mint, trades: trades.map((t) => ({ ...t, pool: mint })) });
  return { pool: mint, symbol: head.symbol, step };
}

/** Registers the curated board. Run once: `npx convex run feedActions:seedFeatured`. */
export const seedFeatured = internalAction({
  args: {},
  handler: async (ctx): Promise<Listed[]> => {
    const metas = await fetchPools(FEATURED.map((f) => f.pool));
    const out: Listed[] = [];
    for (const f of FEATURED) {
      const meta = metas.find((m) => m.pool === f.pool);
      if (meta) out.push(await register(ctx, meta.baseToken, f.category, true));
    }
    return out;
  },
});

/** Refreshes 24h stats and member depth for the board (30 pools per call), at most once a minute. */
export const refreshBoard = action({
  args: {},
  handler: async (ctx): Promise<void> => {
    const markets = await ctx.runQuery(internal.feed.featuredPools, {});
    if (markets.length === 0 || markets.every((p) => Date.now() - p.updatedAt < 60_000)) return;
    const all = markets.flatMap((m) => m.members.map((x) => x.pool));
    const metas: PoolMeta[] = [];
    for (let i = 0; i < all.length; i += 30) metas.push(...(await fetchPools(all.slice(i, i + 30))));
    const stats = markets.flatMap((m) => {
      const members = metas.filter((x) => m.members.some((y) => y.pool === x.pool));
      return members.length ? [{ pool: m.pool, ...marketStats(members) }] : [];
    });
    await ctx.runMutation(internal.feed.patchMarketStats, { stats });
  },
});

/** Search any Solana token; one row per token, only if it has a liquid, active pool. */
export const search = action({
  args: { query: v.string() },
  handler: async (_ctx, { query }): Promise<PoolMeta[]> => {
    const q = query.trim().slice(0, 64);
    if (q.length < 2) return [];
    const results = q === "trending" ? await trendingPools() : await searchPools(q);
    const seen = new Set<string>();
    return results
      .filter(listable)
      .sort((a, b) => b.volume24h - a.volume24h)
      .filter((p) => !seen.has(p.baseToken) && !!seen.add(p.baseToken))
      .slice(0, 12);
  },
});

/** Opens a grid on the token behind any listable Solana pool. Returns the market id (token mint). */
export const addPool = action({
  args: { pool: v.string() },
  handler: async (ctx, { pool }): Promise<Listed> => {
    if (!BASE58.test(pool)) throw new ConvexError("Invalid pool address");
    const [meta] = await fetchPools([pool]);
    if (!meta) throw new ConvexError("Pool not found on CoinGecko");
    const existing = await ctx.runQuery(internal.feed.getPool, { pool: meta.baseToken });
    if (existing) return { pool: existing.pool, symbol: existing.symbol, step: existing.step };
    if (!listable(meta)) {
      throw new ConvexError(`Needs $${MIN_LIQUIDITY_USD / 1000}k+ liquidity and ${MIN_TXNS_24H}+ swaps/24h to list`);
    }
    return await register(ctx, meta.baseToken, "long-tail", false);
  },
});
