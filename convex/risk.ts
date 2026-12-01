import { ConvexError, v } from "convex/values";
import { internalMutation } from "./_generated/server";

const QUOTES_PER_MINUTE = 40;
/** Payouts on one pool are pooled across neighbouring windows, so one price push can't hit many cells at once. */
const EXPOSURE_SPAN_SEC = 30;
const EXPOSURE_RETENTION_MS = 60 * 60_000;

/**
 * Reserves room for a quote: per-wallet rate limit plus a cap on total potential payout per pool
 * around the quoted window (the cap scales with pool liquidity, set by the caller).
 */
export const reserveQuote = internalMutation({
  args: { owner: v.string(), pool: v.string(), windowStart: v.number(), payout: v.number(), cap: v.number(), bet: v.string() },
  handler: async (ctx, { owner, pool, windowStart, payout, cap, bet }) => {
    const now = Date.now();
    const recent = await ctx.db
      .query("exposure")
      .withIndex("by_owner", (q) => q.eq("owner", owner).gte("createdAt", now - 60_000))
      .collect();
    if (recent.length >= QUOTES_PER_MINUTE) throw new ConvexError("Too many taps, slow down for a moment");

    const nearby = await ctx.db
      .query("exposure")
      .withIndex("by_pool_window", (q) =>
        q.eq("pool", pool).gte("windowStart", windowStart - EXPOSURE_SPAN_SEC).lte("windowStart", windowStart + EXPOSURE_SPAN_SEC),
      )
      .collect();
    const used = nearby.reduce((sum, r) => sum + r.payout, 0);
    if (used + payout > cap) {
      throw new ConvexError(`This market is at its payout limit for these windows ($${Math.max(0, cap - used).toFixed(2)} left)`);
    }
    await ctx.db.insert("exposure", { owner, pool, windowStart, payout, bet, createdAt: now });
  },
});

/** Frees capacity held by a quote that never made it on-chain. */
export const dropReservation = internalMutation({
  args: { bet: v.string() },
  handler: async (ctx, { bet }) => {
    const r = await ctx.db
      .query("exposure")
      .withIndex("by_bet", (q) => q.eq("bet", bet))
      .unique();
    if (r) await ctx.db.delete(r._id);
  },
});

export const pruneExposure = internalMutation({
  args: {},
  handler: async (ctx) => {
    const old = await ctx.db
      .query("exposure")
      .withIndex("by_createdAt", (q) => q.lt("createdAt", Date.now() - EXPOSURE_RETENTION_MS))
      .take(1000);
    for (const r of old) await ctx.db.delete(r._id);
  },
});
