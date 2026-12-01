import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";

const WATCH_MS = 25_000;
const LEASE_MS = 15_000;
const SEED_EVERY_MS = 10 * 60_000;
const TICK_RETENTION_SEC = 2 * 3600;
const STREAM = "coingecko-onchain";

const tradeV = v.object({ pool: v.string(), t: v.number(), p: v.number(), p18: v.string(), tx: v.string() });
const categoryV = v.union(v.literal("major"), v.literal("meme"), v.literal("stock"), v.literal("long-tail"));
const memberV = v.object({ pool: v.string(), liquidityUsd: v.number(), txns24h: v.number() });

async function poolDoc(ctx: Pick<QueryCtx, "db">, pool: string) {
  return await ctx.db
    .query("pools")
    .withIndex("by_pool", (q) => q.eq("pool", pool))
    .unique();
}

export const listPools = query({
  args: {},
  handler: async (ctx) => {
    const pools = await ctx.db.query("pools").withIndex("by_volume").order("desc").take(100);
    return pools
      .map((p) => ({
        pool: p.pool,
        name: p.name,
        symbol: p.symbol,
        baseToken: p.baseToken,
        image: p.image,
        dex: p.dex,
        category: p.category,
        featured: p.featured,
        step: p.step,
        vol: p.vol,
        liquidityUsd: p.liquidityUsd,
        pools: p.members.length,
        volume24h: p.volume24h,
        change24h: p.change24h,
        lastPrice: p.lastPrice,
        lastTradeAt: p.lastTradeAt,
        updatedAt: p.updatedAt,
      }))
      .sort((a, b) => Number(b.featured) - Number(a.featured));
  },
});

export const getPool = internalQuery({
  args: { pool: v.string() },
  handler: async (ctx, { pool }) => await poolDoc(ctx, pool),
});

export const featuredPools = internalQuery({
  args: {},
  handler: async (ctx) => (await ctx.db.query("pools").collect()).filter((p) => p.featured),
});

/** Last ~400 swaps of a market (all its pools), oldest first. Reactive: every ingest pushes to subscribed clients. */
export const recentTicks = query({
  args: { pool: v.string() },
  handler: async (ctx, { pool }) => {
    const rows = await ctx.db
      .query("ticks")
      .withIndex("by_pool_t", (q) => q.eq("pool", pool))
      .order("desc")
      .take(400);
    return rows.reverse().map((r) => ({ t: r.t, p: r.p }));
  },
});

/** Swaps needed to settle a window: the last one before t0 (carried price) and all inside [t0, t1). */
export const windowTicks = internalQuery({
  args: { pool: v.string(), t0: v.number(), t1: v.number() },
  handler: async (ctx, { pool, t0, t1 }) => {
    const before = await ctx.db
      .query("ticks")
      .withIndex("by_pool_t", (q) => q.eq("pool", pool).lt("t", t0))
      .order("desc")
      .first();
    const inside = await ctx.db
      .query("ticks")
      .withIndex("by_pool_t", (q) => q.eq("pool", pool).gte("t", t0).lt("t", t1))
      .collect();
    return { carried: before?.p18 ?? null, carriedAt: before?.t ?? null, inside: inside.map((k) => k.p18) };
  },
});

async function wake(ctx: MutationCtx, pool: string, untilMs: number) {
  const p = await poolDoc(ctx, pool);
  if (!p) throw new ConvexError("Unknown market");
  const now = Date.now();
  const needsSeed = now - p.seededAt > SEED_EVERY_MS && p.coverageFrom === 0;
  await ctx.db.patch(p._id, {
    watchedUntil: Math.max(p.watchedUntil, untilMs),
    ...(needsSeed ? { seededAt: now } : {}),
  });
  if (needsSeed) await ctx.scheduler.runAfter(0, internal.feedActions.seed, { pool });
  const lease = await ctx.db
    .query("streams")
    .withIndex("by_name", (q) => q.eq("name", STREAM))
    .unique();
  if (!lease || lease.leaseUntil < now) await ctx.scheduler.runAfter(0, internal.streamer.run, {});
}

/** Client heartbeat: keeps the pool's swap stream flowing while someone is looking at it. */
export const watch = mutation({
  args: { pool: v.string() },
  handler: async (ctx, { pool }) => await wake(ctx, pool, Date.now() + WATCH_MS),
});

/** Keeps a pool streaming until its open bets can be settled. */
export const keepAlive = internalMutation({
  args: { pool: v.string(), untilMs: v.number() },
  handler: async (ctx, { pool, untilMs }) => await wake(ctx, pool, untilMs),
});

export const claimLease = internalMutation({
  args: { runId: v.string() },
  handler: async (ctx, { runId }) => {
    const now = Date.now();
    const lease = await ctx.db
      .query("streams")
      .withIndex("by_name", (q) => q.eq("name", STREAM))
      .unique();
    if (lease && lease.leaseUntil > now) return false;
    if (lease) await ctx.db.patch(lease._id, { runId, nextRunId: undefined, leaseUntil: now + LEASE_MS });
    else await ctx.db.insert("streams", { name: STREAM, runId, leaseUntil: now + LEASE_MS });
    return true;
  },
});

/** A successor registers while the current run still streams; it takes over once subscribed. */
export const claimSuccession = internalMutation({
  args: { runId: v.string(), predecessor: v.string() },
  handler: async (ctx, { runId, predecessor }) => {
    const lease = await ctx.db
      .query("streams")
      .withIndex("by_name", (q) => q.eq("name", STREAM))
      .unique();
    if (!lease || lease.runId !== predecessor || lease.leaseUntil < Date.now()) return false;
    await ctx.db.patch(lease._id, { nextRunId: runId });
    return true;
  },
});

export const completeHandoff = internalMutation({
  args: { runId: v.string() },
  handler: async (ctx, { runId }) => {
    const lease = await ctx.db
      .query("streams")
      .withIndex("by_name", (q) => q.eq("name", STREAM))
      .unique();
    if (!lease || lease.nextRunId !== runId) return false;
    // the old run sees the runId change on its next flush and exits without touching coverage
    await ctx.db.patch(lease._id, { runId, nextRunId: undefined, leaseUntil: Date.now() + LEASE_MS });
    return true;
  },
});

export const streamTargets = internalQuery({
  args: {},
  handler: async (ctx) => ({ targets: await targets(ctx) }),
});

/** Markets with a viewer or an open bet right now, with the pools to subscribe for each. */
async function targets(ctx: Pick<QueryCtx, "db">) {
  const now = Date.now();
  return (await ctx.db.query("pools").collect())
    .filter((p) => p.watchedUntil > now)
    .map((p) => ({ market: p.pool, members: p.members.map((m) => m.pool) }));
}

/**
 * Streamer flush: stores live swaps, records which pools have unbroken coverage, renews the lease
 * and returns the pools that should be subscribed. `stop` means another run owns the stream.
 */
export const ingestStream = internalMutation({
  args: {
    runId: v.string(),
    trades: v.array(tradeV),
    alive: v.array(v.string()),
    covered: v.array(v.object({ pool: v.string(), from: v.number() })),
    dropped: v.array(v.string()),
  },
  handler: async (ctx, { runId, trades, alive, covered, dropped }) => {
    const now = Date.now();
    const lease = await ctx.db
      .query("streams")
      .withIndex("by_name", (q) => q.eq("name", STREAM))
      .unique();
    if (!lease || lease.runId !== runId) return { stop: true, targets: [] as Awaited<ReturnType<typeof targets>> };
    await ctx.db.patch(lease._id, { leaseUntil: now + LEASE_MS });

    const latest = new Map<string, { t: number; p: number }>();
    for (const tr of trades) {
      await ctx.db.insert("ticks", tr);
      const cur = latest.get(tr.pool);
      if (!cur || tr.t >= cur.t) latest.set(tr.pool, { t: tr.t, p: tr.p });
    }
    const touched = new Set([...alive, ...latest.keys(), ...covered.map((c) => c.pool), ...dropped]);
    for (const pool of touched) {
      const p = await poolDoc(ctx, pool);
      if (!p) continue;
      const last = latest.get(pool);
      const cov = covered.find((c) => c.pool === pool);
      await ctx.db.patch(p._id, {
        ...(last && last.t >= p.lastTradeAt ? { lastTradeAt: last.t, lastPrice: last.p } : {}),
        ...(alive.includes(pool) ? { streamAliveAt: now } : {}),
        // a pool already covered (e.g. across a run handoff) keeps its unbroken coverage start
        ...(cov && p.coverageFrom === 0 ? { coverageFrom: cov.from } : {}),
        ...(dropped.includes(pool) ? { coverageFrom: 0 } : {}),
      });
    }
    return { stop: false, targets: await targets(ctx) };
  },
});

/** Stream closed: no pool has live coverage until the next run re-subscribes. */
export const releaseLease = internalMutation({
  args: { runId: v.string() },
  handler: async (ctx, { runId }) => {
    const lease = await ctx.db
      .query("streams")
      .withIndex("by_name", (q) => q.eq("name", STREAM))
      .unique();
    if (!lease || lease.runId !== runId) return { resume: false };
    await ctx.db.patch(lease._id, { leaseUntil: 0 });
    for (const p of await ctx.db.query("pools").collect()) {
      if (p.coverageFrom !== 0) await ctx.db.patch(p._id, { coverageFrom: 0 });
    }
    return { resume: (await targets(ctx)).length > 0 };
  },
});

/** REST history (about two minutes behind) so a freshly opened chart has a line before live swaps arrive. */
export const ingestHistory = internalMutation({
  args: { pool: v.string(), trades: v.array(tradeV) },
  handler: async (ctx, { pool, trades }) => {
    const p = await poolDoc(ctx, pool);
    if (!p || trades.length === 0) return;
    const from = trades[0].t;
    const known = new Set(
      (
        await ctx.db
          .query("ticks")
          .withIndex("by_pool_t", (q) => q.eq("pool", pool).gte("t", from))
          .collect()
      ).map((k) => `${k.tx}:${k.t}`),
    );
    // live coverage is authoritative from coverageFrom on
    const cutoff = p.coverageFrom || Infinity;
    for (const tr of trades) {
      if (tr.t >= cutoff || known.has(`${tr.tx}:${tr.t}`)) continue;
      await ctx.db.insert("ticks", tr);
    }
    const last = trades[trades.length - 1];
    if (last.t > p.lastTradeAt) await ctx.db.patch(p._id, { lastTradeAt: last.t, lastPrice: last.p });
  },
});

export const upsertPool = internalMutation({
  args: {
    pool: v.string(),
    name: v.string(),
    symbol: v.string(),
    baseToken: v.string(),
    image: v.optional(v.string()),
    dex: v.string(),
    category: categoryV,
    featured: v.boolean(),
    step: v.number(),
    vol: v.number(),
    members: v.array(memberV),
    minLiquidityUsd: v.number(),
    liquidityUsd: v.number(),
    volume24h: v.number(),
    change24h: v.number(),
    lastPrice: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await poolDoc(ctx, args.pool);
    const now = Date.now();
    if (existing) {
      // step is part of every open bet's band math, never change it once a pool is live
      await ctx.db.patch(existing._id, { ...args, step: existing.step, updatedAt: now });
      return existing._id;
    }
    return await ctx.db.insert("pools", {
      ...args,
      lastTradeAt: 0,
      coverageFrom: 0,
      streamAliveAt: 0,
      watchedUntil: 0,
      seededAt: now,
      updatedAt: now,
    });
  },
});

export const patchMarketStats = internalMutation({
  args: {
    stats: v.array(
      v.object({
        pool: v.string(),
        members: v.array(memberV),
        minLiquidityUsd: v.number(),
        liquidityUsd: v.number(),
        volume24h: v.number(),
        change24h: v.number(),
        lastPrice: v.number(),
      }),
    ),
  },
  handler: async (ctx, { stats }) => {
    const now = Date.now();
    for (const s of stats) {
      const p = await poolDoc(ctx, s.pool);
      if (!p) continue;
      // while streaming, live swaps are fresher than the aggregate price
      const lastPrice = p.coverageFrom > 0 ? p.lastPrice : s.lastPrice;
      await ctx.db.patch(p._id, { ...s, lastPrice, updatedAt: now });
    }
  },
});

export const pruneTicks = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() / 1000 - TICK_RETENTION_SEC;
    const old = await ctx.db
      .query("ticks")
      .withIndex("by_t", (q) => q.lt("t", cutoff))
      .take(2000);
    for (const k of old) await ctx.db.delete(k._id);
    if (old.length === 2000) await ctx.scheduler.runAfter(0, internal.feed.pruneTicks, {});
  },
});
