import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";

export const getPlayerBets = query({
  args: { player: v.string() },
  handler: async (ctx, { player }) => {
    const addr = player.toLowerCase();
    return await ctx.db
      .query("bets")
      .withIndex("by_player", (q) => q.eq("player", addr))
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

export const getBetById = internalQuery({
  args: { betId: v.number() },
  handler: async (ctx, { betId }) => {
    return await ctx.db
      .query("bets")
      .withIndex("by_betId", (q) => q.eq("betId", betId))
      .unique();
  },
});

export const getSettledBetsInRange = internalQuery({
  args: { startTime: v.number(), endTime: v.number() },
  handler: async (ctx, { startTime, endTime }) => {
    const all = await ctx.db.query("bets").withIndex("by_createdAt").order("desc").take(1000);
    return all.filter(
      (b) =>
        (b.status === "won" || b.status === "lost") &&
        b.windowStart >= startTime &&
        b.windowEnd <= endTime,
    );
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

export const upsertBet = internalMutation({
  args: {
    betId: v.number(),
    txHash: v.string(),
    player: v.string(),
    assetId: v.string(),
    col: v.number(),
    row: v.number(),
    windowStart: v.number(),
    windowEnd: v.number(),
    priceLo8: v.string(),
    priceHi8: v.string(),
    stake: v.number(),
    stakeRaw: v.string(),
    multiplierBps: v.number(),
    payout: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("bets")
      .withIndex("by_betId", (q) => q.eq("betId", args.betId))
      .unique();
    if (existing) return existing._id;
    return await ctx.db.insert("bets", {
      ...args,
      player: args.player.toLowerCase(),
      status: "open",
      createdAt: Date.now(),
    });
  },
});

export const settleBetRecord = internalMutation({
  args: {
    betId: v.number(),
    won: v.boolean(),
    settleTxHash: v.string(),
  },
  handler: async (ctx, { betId, won, settleTxHash }) => {
    const existing = await ctx.db
      .query("bets")
      .withIndex("by_betId", (q) => q.eq("betId", betId))
      .unique();
    if (!existing || existing.status !== "open") return;
    await ctx.db.patch(existing._id, {
      status: won ? "won" : "lost",
      settleTxHash,
      settledAt: Date.now(),
    });
  },
});

export const refundBetRecord = internalMutation({
  args: {
    betId: v.number(),
    settleTxHash: v.string(),
  },
  handler: async (ctx, { betId, settleTxHash }) => {
    const existing = await ctx.db
      .query("bets")
      .withIndex("by_betId", (q) => q.eq("betId", betId))
      .unique();
    if (!existing || existing.status !== "open") return;
    await ctx.db.patch(existing._id, {
      status: "refunded",
      settleTxHash,
      settledAt: Date.now(),
    });
  },
});
