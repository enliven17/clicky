"use node";

import { randomBytes } from "node:crypto";
import { ConvexError, v } from "convex/values";
import { PublicKey, Transaction } from "@solana/web3.js";
import { api, internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { betPda, decodePlayer, placeBetIx, playerPda } from "../src/chain/program";
import { rowEdge18 } from "./lib/decimal";
import { fetchPools } from "./lib/coingecko";
import { COL_SEC, estimateVol, firstBettableCol, multiplier } from "./lib/grid";
import { listable, payoutCap } from "./lib/listing";
import { connection, fromRaw, keypairFromEnv, pubkey, toRaw } from "./lib/solana";

const MIN_STAKE = 0.1;
const MAX_COLS_AHEAD = 60;
/**
 * A signed quote is an option until it lands, so it must die long before its window opens.
 * The devnet clock also runs ~3s behind wall time, which stretches this a little on-chain.
 */
const QUOTE_TTL_SEC = 8;
/** The swap stream trails the chain; price as if spot were this many seconds old. */
const STREAM_LAG_SEC = 5;
const STATS_MAX_AGE_MS = 5 * 60_000;
const SETTLE_DELAY_SEC = 12;

export type Quote = {
  tx: string; // base64 transaction, co-signed by the quote signer; the authority adds its signature
  bet: string;
  multiplier: number;
  windowStart: number;
  stake: number;
  maxPayout: number;
  lastValidBlockHeight: number;
};

/**
 * Prices one grid cell from the live CoinGecko swap stream and returns a ready-to-sign `place_bet`
 * transaction. The quote signer is both a required signer and the fee payer, so the player's session
 * key needs no SOL and the program only accepts prices this server produced.
 */
export const requestQuote = action({
  args: {
    owner: v.string(),
    authority: v.string(),
    pool: v.string(),
    col: v.number(),
    row: v.number(),
    stakeUsdc: v.number(),
  },
  handler: async (ctx, args): Promise<Quote> => {
    const owner = pubkey(args.owner, "wallet");
    const authority = pubkey(args.authority, "session");
    if (!Number.isInteger(args.col) || !Number.isInteger(args.row)) throw new ConvexError("Invalid cell");
    if (!(args.stakeUsdc >= MIN_STAKE)) throw new ConvexError(`Minimum stake is ${MIN_STAKE} USDC`);

    const nowMs = Date.now();
    const nowSec = nowMs / 1000;
    const minCol = firstBettableCol(nowSec);
    if (args.col < minCol) throw new ConvexError("That column is too close to now, pick a later one");
    if (args.col > minCol + MAX_COLS_AHEAD) throw new ConvexError("That column is too far ahead");

    const pool = await ctx.runQuery(internal.feed.getPool, { pool: args.pool });
    if (!pool) throw new ConvexError("Unknown market");
    const streamWarm = pool.coverageFrom > 0 && pool.coverageFrom <= nowSec && nowMs - pool.streamAliveAt < 15_000;
    if (!streamWarm && !(pool.lastPrice > 0)) {
      throw new ConvexError("Live swap feed is warming up, try again in a moment");
    }

    const conn = connection();
    const info = await conn.getAccountInfo(playerPda(owner));
    if (!info) throw new ConvexError("Deposit USDC first");
    const player = decodePlayer(info.data);
    const stake = toRaw(args.stakeUsdc);
    if (player.balance < stake) throw new ConvexError("Not enough USDC in your clicky balance");
    if (!authority.equals(owner)) {
      if (!player.sessionKey.equals(authority)) throw new ConvexError("1-Click session not active, enable it again");
      if (Number(player.sessionExpiry) <= nowSec + 5) throw new ConvexError("1-Click session expired, enable it again");
      if (stake > player.sessionMaxStake) throw new ConvexError("Stake is above your 1-Click session limit");
    }

    // liquidity backs the payout cap, so never quote off stale depth (a pool can be drained after listing)
    // every member pool feeds the price, so the thinnest one bounds the payout cap
    let minLiquidityUsd = pool.minLiquidityUsd;
    let spot = pool.lastPrice;
    if (!streamWarm || nowMs - pool.updatedAt > STATS_MAX_AGE_MS) {
      const fresh = await fetchPools(pool.members.map((m) => m.pool));
      if (fresh.length !== pool.members.length || !fresh.every(listable)) {
        throw new ConvexError(`${pool.symbol} has a pool below the liquidity floor, trading paused`);
      }
      minLiquidityUsd = Math.min(...fresh.map((f) => f.liquidityUsd));
      const deepest = fresh.reduce((a, b) => (b.liquidityUsd > a.liquidityUsd ? b : a));
      spot = deepest.price;
      await ctx.runMutation(internal.feed.patchMarketStats, {
        stats: [
          {
            pool: pool.pool,
            members: fresh.map((f) => ({ pool: f.pool, liquidityUsd: f.liquidityUsd, txns24h: f.txns24h })),
            minLiquidityUsd,
            liquidityUsd: fresh.reduce((sum, f) => sum + f.liquidityUsd, 0),
            volume24h: fresh.reduce((sum, f) => sum + f.volume24h, 0),
            change24h: deepest.change24h,
            lastPrice: deepest.price,
          },
        ],
      });
    }

    const ticks = await ctx.runQuery(api.feed.recentTicks, { pool: pool.pool });
    const vol = estimateVol(ticks.slice(-80), pool.vol);
    const lo = args.row * pool.step;
    const hi = lo + pool.step;
    const windowStart = args.col * COL_SEC;
    const mult = multiplier(spot, lo, hi, windowStart - nowSec + STREAM_LAG_SEC, vol);
    const multiplierBps = Math.max(11_000, Math.min(990_000, Math.floor(mult * 10_000)));

    const maxPayout = payoutCap(minLiquidityUsd);
    const payout = fromRaw((stake * BigInt(multiplierBps)) / 10_000n);
    if (payout > maxPayout) {
      throw new ConvexError(`Max payout on ${pool.symbol} is ${maxPayout.toFixed(2)}, lower the stake`);
    }

    const quoteSigner = keypairFromEnv("QUOTE_SIGNER_SECRET_KEY");
    const nonce = randomBytes(8).readBigUInt64LE();
    const bet = betPda(owner, nonce);
    await ctx.runMutation(internal.risk.reserveQuote, {
      owner: owner.toBase58(),
      pool: pool.pool,
      windowStart,
      payout,
      cap: maxPayout,
      bet: bet.toBase58(),
    });
    const ix = placeBetIx({
      quoteSigner: quoteSigner.publicKey,
      authority,
      owner,
      nonce,
      asset: new PublicKey(pool.pool).toBytes(),
      windowStart: BigInt(windowStart),
      windowLength: COL_SEC,
      priceLo: rowEdge18(args.row, pool.step),
      priceHi: rowEdge18(args.row + 1, pool.step),
      stake,
      multiplierBps,
      expiry: BigInt(Math.floor(nowSec) + QUOTE_TTL_SEC),
    });
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
    const tx = new Transaction({ feePayer: quoteSigner.publicKey, blockhash, lastValidBlockHeight }).add(ix);
    tx.partialSign(quoteSigner);

    // settlement is scheduled from the quote so a bet still resolves if the tab closes before registering it
    const windowEnd = windowStart + COL_SEC;
    await ctx.runMutation(internal.feed.keepAlive, { pool: pool.pool, untilMs: (windowEnd + 240) * 1000 });
    await ctx.scheduler.runAt((windowEnd + SETTLE_DELAY_SEC) * 1000, internal.settle.settleBet, {
      bet: bet.toBase58(),
      attempt: 1,
    });
    await ctx.scheduler.runAfter((QUOTE_TTL_SEC + 8) * 1000, internal.quote.releaseIfUnplaced, { bet: bet.toBase58() });

    return {
      tx: tx.serialize({ requireAllSignatures: false }).toString("base64"),
      bet: bet.toBase58(),
      multiplier: multiplierBps / 10_000,
      windowStart,
      stake: args.stakeUsdc,
      maxPayout,
      lastValidBlockHeight,
    };
  },
});

/** A quote that never landed stops holding payout capacity once it can no longer be used. */
export const releaseIfUnplaced = internalAction({
  args: { bet: v.string() },
  handler: async (ctx, { bet }): Promise<void> => {
    const info = await connection().getAccountInfo(new PublicKey(bet));
    if (!info) await ctx.runMutation(internal.risk.dropReservation, { bet });
  },
});
