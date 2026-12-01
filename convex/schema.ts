import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  bets: defineTable({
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
    status: v.union(v.literal("open"), v.literal("won"), v.literal("lost"), v.literal("refunded")),
    settleTxHash: v.optional(v.string()),
    createdAt: v.number(),
    settledAt: v.optional(v.number()),
  })
    .index("by_betId", ["betId"])
    .index("by_player", ["player", "createdAt"])
    .index("by_status", ["status"])
    .index("by_createdAt", ["createdAt"]),

  battles: defineTable({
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
  }).index("by_battleId", ["battleId"]),
});
