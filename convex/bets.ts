import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";

export const getPlayerBets = query({
  args: { player: v.string() },
  handler: async (ctx, { player }) => {
    return await ctx.db
      .query("bets")
      .withIndex("by_player", (q) => q.eq("player", player))
      .order("desc")
      .take(100);
  },
});

export const getRecentBets = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("bets").withIndex("by_createdAt").order("desc").take(80);
  },
});

export const getBet = internalQuery({
  args: { bet: v.string() },
  handler: async (ctx, { bet }) => {
    return await ctx.db
      .query("bets")
      .withIndex("by_bet", (q) => q.eq("bet", bet))
      .unique();
  },
});

export const getSettledBetsInRange = internalQuery({
  args: { startTime: v.number(), endTime: v.number() },
  handler: async (ctx, { startTime, endTime }) => {
    const inRound = await ctx.db
      .query("bets")
      .withIndex("by_windowStart", (q) => q.gte("windowStart", startTime).lt("windowStart", endTime))
      .collect();
    return inRound.filter((b) => (b.status === "won" || b.status === "lost") && b.windowEnd <= endTime);
  },
});

export const getLeaderboard = query({
  args: { period: v.union(v.literal("Day"), v.literal("Week"), v.literal("Month"), v.literal("All")) },
  handler: async (ctx, { period }) => {
    const nowMs = Date.now();
    const cutoff =
      period === "Day"
        ? nowMs - 86_400_000
        : period === "Week"
          ? nowMs - 7 * 86_400_000
          : period === "Month"
            ? nowMs - 30 * 86_400_000
            : 0;

    const all = await ctx.db.query("bets").withIndex("by_createdAt").order("desc").take(2000);
    const byPlayer = new Map<string, { player: string; pnl: number; volume: number; trades: number; wins: number }>();

    for (const b of all) {
      if (b.status !== "won" && b.status !== "lost") continue;
      if ((b.settledAt ?? b.createdAt) < cutoff) continue;
      const cur = byPlayer.get(b.player) ?? { player: b.player, pnl: 0, volume: 0, trades: 0, wins: 0 };
      cur.trades += 1;
      cur.volume += b.stake;
      if (b.status === "won") {
        cur.wins += 1;
        cur.pnl += b.payout - b.stake;
      } else {
        cur.pnl -= b.stake;
      }
      byPlayer.set(b.player, cur);
    }

    return [...byPlayer.values()]
      .map((r) => ({
        ...r,
        pnl: Math.round(r.pnl * 100) / 100,
        volume: Math.round(r.volume * 100) / 100,
        pnlPct: r.volume > 0 ? Math.round((r.pnl / r.volume) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.pnl - a.pnl)
      .slice(0, 50);
  },
});

/** Most-traded markets in the last 24h, for the board's "hot" badge and the share card. */
export const getMarketActivity = query({
  args: {},
  handler: async (ctx) => {
    const since = Date.now() - 86_400_000;
    const recent = await ctx.db
      .query("bets")
      .withIndex("by_createdAt", (q) => q.gte("createdAt", since))
      .take(2000);
    const byPool = new Map<string, { pool: string; symbol: string; bets: number; volume: number }>();
    for (const b of recent) {
      const cur = byPool.get(b.pool) ?? { pool: b.pool, symbol: b.symbol, bets: 0, volume: 0 };
      cur.bets += 1;
      cur.volume += b.stake;
      byPool.set(b.pool, cur);
    }
    return [...byPool.values()].sort((a, b) => b.volume - a.volume);
  },
});

export const upsertBet = internalMutation({
  args: {
    bet: v.string(),
    signature: v.string(),
    player: v.string(),
    pool: v.string(),
    symbol: v.string(),
    col: v.number(),
    row: v.number(),
    windowStart: v.number(),
    windowEnd: v.number(),
    priceLo18: v.string(),
    priceHi18: v.string(),
    stake: v.number(),
    multiplierBps: v.number(),
    payout: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("bets")
      .withIndex("by_bet", (q) => q.eq("bet", args.bet))
      .unique();
    if (existing) return existing._id;
    return await ctx.db.insert("bets", { ...args, status: "open", createdAt: Date.now() });
  },
});

export const recordOutcome = internalMutation({
  args: {
    bet: v.string(),
    status: v.union(v.literal("won"), v.literal("lost"), v.literal("refunded")),
    settleSignature: v.string(),
    settledFrom: v.optional(v.union(v.literal("stream"), v.literal("rest"))),
  },
  handler: async (ctx, { bet, ...outcome }) => {
    const existing = await ctx.db
      .query("bets")
      .withIndex("by_bet", (q) => q.eq("bet", bet))
      .unique();
    if (!existing || existing.status !== "open") return;
    await ctx.db.patch(existing._id, { ...outcome, settledAt: Date.now() });
  },
});
