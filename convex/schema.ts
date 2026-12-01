import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  // one row per market: a token, priced by swaps across its most active liquid pools
  pools: defineTable({
    pool: v.string(), // market id = the token mint
    members: v.array(v.object({ pool: v.string(), liquidityUsd: v.number(), txns24h: v.number() })),
    minLiquidityUsd: v.number(), // the thinnest member pool bounds what one bet may pay
    name: v.string(),
    symbol: v.string(),
    baseToken: v.string(),
    image: v.optional(v.string()),
    dex: v.string(),
    category: v.union(v.literal("major"), v.literal("meme"), v.literal("stock"), v.literal("long-tail")),
    featured: v.boolean(),
    step: v.number(),
    vol: v.number(),
    liquidityUsd: v.number(),
    volume24h: v.number(),
    change24h: v.number(),
    lastPrice: v.number(),
    lastTradeAt: v.number(),
    coverageFrom: v.number(),
    streamAliveAt: v.number(),
    watchedUntil: v.number(),
    seededAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_pool", ["pool"])
    .index("by_volume", ["volume24h"]),

  streams: defineTable({
    name: v.string(),
    runId: v.string(),
    nextRunId: v.optional(v.string()),
    leaseUntil: v.number(),
  }).index("by_name", ["name"]),

  ticks: defineTable({
    pool: v.string(),
    t: v.number(),
    p: v.number(),
    p18: v.string(),
    tx: v.string(),
  })
    .index("by_pool_t", ["pool", "t"])
    .index("by_t", ["t"]),

  bets: defineTable({
    bet: v.string(), // bet PDA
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
    status: v.union(v.literal("open"), v.literal("won"), v.literal("lost"), v.literal("refunded")),
    settleSignature: v.optional(v.string()),
    settledFrom: v.optional(v.union(v.literal("stream"), v.literal("rest"))),
    createdAt: v.number(),
    settledAt: v.optional(v.number()),
  })
    .index("by_bet", ["bet"])
    .index("by_player", ["player", "createdAt"])
    .index("by_status", ["status"])
    .index("by_createdAt", ["createdAt"])
    .index("by_windowStart", ["windowStart"]),

  exposure: defineTable({
    owner: v.string(),
    pool: v.string(),
    windowStart: v.number(),
    payout: v.number(),
    bet: v.string(),
    createdAt: v.number(),
  })
    .index("by_pool_window", ["pool", "windowStart"])
    .index("by_owner", ["owner", "createdAt"])
    .index("by_bet", ["bet"])
    .index("by_createdAt", ["createdAt"]),

  faucetClaims: defineTable({
    owner: v.string(),
    claimedAt: v.number(),
  })
    .index("by_owner", ["owner"])
    .index("by_claimedAt", ["claimedAt"]),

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
