import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";

export const listBattles = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("battles").withIndex("by_battleId").order("desc").take(50);
  },
});

export const getBattleById = internalQuery({
  args: { battleId: v.number() },
  handler: async (ctx, { battleId }) => {
    return await ctx.db
      .query("battles")
      .withIndex("by_battleId", (q) => q.eq("battleId", battleId))
      .unique();
  },
});

export const upsertBattle = internalMutation({
  args: {
    battleId: v.number(),
    title: v.string(),
    entryFee: v.number(),
    entryFeeRaw: v.string(),
    startTime: v.number(),
    endTime: v.number(),
    maxPlayers: v.number(),
    playerCount: v.number(),
    pot: v.number(),
    rakeBps: v.number(),
    status: v.union(v.literal("open"), v.literal("settled"), v.literal("cancelled")),
    entrants: v.array(v.string()),
    winner: v.optional(v.string()),
    txHash: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("battles")
      .withIndex("by_battleId", (q) => q.eq("battleId", args.battleId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, args);
      return existing._id;
    }
    return await ctx.db.insert("battles", args);
  },
});

export const addEntrant = internalMutation({
  args: {
    battleId: v.number(),
    player: v.string(),
  },
  handler: async (ctx, { battleId, player }) => {
    const b = await ctx.db
      .query("battles")
      .withIndex("by_battleId", (q) => q.eq("battleId", battleId))
      .unique();
    if (!b) return;
    const addr = player.toLowerCase();
    if (b.entrants.includes(addr)) return;
    const entrants = [...b.entrants, addr];
    await ctx.db.patch(b._id, {
      entrants,
      playerCount: entrants.length,
      pot: Math.round(entrants.length * b.entryFee * 100) / 100,
    });
  },
});

export const markBattleSettled = internalMutation({
  args: {
    battleId: v.number(),
    winner: v.string(),
  },
  handler: async (ctx, { battleId, winner }) => {
    const b = await ctx.db
      .query("battles")
      .withIndex("by_battleId", (q) => q.eq("battleId", battleId))
      .unique();
    if (!b) return;
    await ctx.db.patch(b._id, {
      status: "settled",
      winner: winner.toLowerCase(),
    });
  },
});
