import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { fetchPools, fetchTrades, searchPools, trendingPools, type PoolMeta } from "./lib/coingecko";
import { gridParams } from "./lib/grid";

/** Listing floor: thin pools are cheap to push around, which would let a player paint their own winning cell. */
export const MIN_LIQUIDITY_USD = 100_000;
const MIN_TXNS_24H = 1_000;

type Category = "major" | "meme" | "stock" | "long-tail";

const FEATURED: Array<{ pool: string; category: Category }> = [
  { pool: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", category: "major" }, // SOL / USDC
  { pool: "HxA6SKW5qA4o12fjVgTpXdq2YnZ5Zv1s7SB4FFomsyLM", category: "major" }, // cbBTC / USDC
  { pool: "HktfL7iwGKT5QHjywQkcDnZXScoh811k7akrMZJkCcEF", category: "major" }, // WETH / SOL
  { pool: "3C5YE97HADPDxZehYq9Cis8AXr9aNyrUsczKzE1nDbW9", category: "meme" }, // TRUMP / USDC
  { pool: "5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9", category: "meme" }, // BONK / SOL
  { pool: "D6NdKrKNQPmRZCCnG1GqXtF7MMoHB7qR6GU5TkG59Qz1", category: "meme" }, // WIF / SOL
  { pool: "C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg", category: "long-tail" }, // JUP / SOL
  { pool: "49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6", category: "stock" }, // NVDAx / USDC
  { pool: "8aDaBQkTrS6HVMjyc6EZebgdiaXhLYGriDWKWWp1NpFF", category: "stock" }, // TSLAx / USDC
  { pool: "4pCZCVEiYyT4efNdXUdL2tJF8VGMgiMXrZWq6FiNXhRw", category: "stock" }, // SPYx / USDC
];

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Loads REST swap history (about two minutes behind live) for a chart that is about to stream. */
export const seed = internalAction({
  args: { pool: v.string() },
  handler: async (ctx, { pool }): Promise<void> => {
    const p = await ctx.runQuery(internal.feed.getPool, { pool });
    if (!p) return;
    const trades = await fetchTrades(pool, p.baseToken);
    await ctx.runMutation(internal.feed.ingestHistory, { pool, trades: trades.map((t) => ({ ...t, pool })) });
  },
});

type Listed = { pool: string; symbol: string; step: number };

async function register(
  ctx: ActionCtx,
  meta: PoolMeta,
  category: Category,
  featured: boolean,
): Promise<Listed> {
  const trades = await fetchTrades(meta.pool, meta.baseToken);
  const price = trades.at(-1)?.p ?? meta.price;
  const { step, vol } = gridParams(trades, price);
  await ctx.runMutation(internal.feed.upsertPool, {
    pool: meta.pool,
    name: meta.name,
    symbol: meta.symbol,
    baseToken: meta.baseToken,
    image: meta.image,
    dex: meta.dex,
    category,
    featured,
    step,
    vol,
    liquidityUsd: meta.liquidityUsd,
    volume24h: meta.volume24h,
    change24h: meta.change24h,
    lastPrice: price,
  });
  await ctx.runMutation(internal.feed.ingestHistory, {
    pool: meta.pool,
    trades: trades.map((t) => ({ ...t, pool: meta.pool })),
  });
  return { pool: meta.pool, symbol: meta.symbol, step };
}

/** Registers the curated board. Run once: `npx convex run feedActions:seedFeatured`. */
export const seedFeatured = internalAction({
  args: {},
  handler: async (ctx): Promise<Listed[]> => {
    const metas = await fetchPools(FEATURED.map((f) => f.pool));
    const out: Listed[] = [];
    for (const f of FEATURED) {
      const meta = metas.find((m) => m.pool === f.pool);
      if (meta) out.push(await register(ctx, meta, f.category, true));
    }
    return out;
  },
});

/** Refreshes 24h stats for the board (one call for up to 30 pools), at most once a minute. */
export const refreshBoard = action({
  args: {},
  handler: async (ctx): Promise<void> => {
    const pools = await ctx.runQuery(internal.feed.featuredPools, {});
    const fresh = pools.every((p) => Date.now() - p.updatedAt < 60_000);
    if (fresh || pools.length === 0) return;
    const metas = await fetchPools(pools.map((p) => p.pool));
    await ctx.runMutation(internal.feed.patchMarketStats, {
      stats: metas.map((m) => ({
        pool: m.pool,
        liquidityUsd: m.liquidityUsd,
        volume24h: m.volume24h,
        change24h: m.change24h,
        lastPrice: m.price,
      })),
    });
  },
});

function listable(m: PoolMeta) {
  return m.liquidityUsd >= MIN_LIQUIDITY_USD && m.txns24h >= MIN_TXNS_24H && m.price > 0;
}

/** Search any Solana token or pool; only liquid, active pools are offered. */
export const search = action({
  args: { query: v.string() },
  handler: async (_ctx, { query }): Promise<PoolMeta[]> => {
    const q = query.trim().slice(0, 64);
    if (q.length < 2) return [];
    const results = q === "trending" ? await trendingPools() : await searchPools(q);
    return results
      .filter(listable)
      .sort((a, b) => b.volume24h - a.volume24h)
      .slice(0, 12);
  },
});

/** Opens a grid on any listable Solana pool. */
export const addPool = action({
  args: { pool: v.string() },
  handler: async (ctx, { pool }): Promise<Listed> => {
    if (!BASE58.test(pool)) throw new ConvexError("Invalid pool address");
    const existing = await ctx.runQuery(internal.feed.getPool, { pool });
    if (existing) return { pool, symbol: existing.symbol, step: existing.step };
    const [meta] = await fetchPools([pool]);
    if (!meta) throw new ConvexError("Pool not found on CoinGecko");
    if (!listable(meta)) {
      throw new ConvexError(`Needs $${MIN_LIQUIDITY_USD / 1000}k+ liquidity and ${MIN_TXNS_24H}+ swaps/24h to list`);
    }
    return await register(ctx, meta, "long-tail", false);
  },
});
