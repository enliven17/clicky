"use node";

import { randomBytes } from "node:crypto";
import { ConvexError, v } from "convex/values";
import { PublicKey, Transaction } from "@solana/web3.js";
import { api, internal } from "./_generated/api";
import { action } from "./_generated/server";
import { betPda, decodePlayer, placeBetIx, playerPda } from "../src/chain/program";
import { rowEdge18 } from "./lib/decimal";
import { COL_SEC, estimateVol, firstBettableCol, multiplier } from "./lib/grid";
import { connection, fromRaw, keypairFromEnv, pubkey, toRaw } from "./lib/solana";

const MIN_STAKE = 0.1;
const HOUSE_MAX_PAYOUT = 10_000;
/** Cap each payout at a sliver of pool depth so no single bet is worth moving a pool for. */
const LIQUIDITY_PAYOUT_RATIO = 0.002;
const MAX_COLS_AHEAD = 60;
const QUOTE_TTL_SEC = 20;
const SETTLE_DELAY_SEC = 12;

export type Quote = {
  tx: string; // base64 transaction, co-signed by the quote signer; the authority adds its signature
  bet: string;
  multiplier: number;
  windowStart: number;
  stake: number;
  maxPayout: number;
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
    const live = pool.coverageFrom > 0 && pool.coverageFrom <= nowSec && nowMs - pool.streamAliveAt < 10_000;
    if (!live) throw new ConvexError("Live swap feed is warming up, try again in a moment");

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

    const ticks = await ctx.runQuery(api.feed.recentTicks, { pool: pool.pool });
    const vol = estimateVol(ticks.slice(-80), pool.vol);
    const spot = pool.lastPrice;
    const lo = args.row * pool.step;
    const hi = lo + pool.step;
    const windowStart = args.col * COL_SEC;
    const mult = multiplier(spot, lo, hi, windowStart - nowSec, vol);
    const multiplierBps = Math.max(11_000, Math.min(990_000, Math.floor(mult * 10_000)));

    const maxPayout = Math.min(HOUSE_MAX_PAYOUT, pool.liquidityUsd * LIQUIDITY_PAYOUT_RATIO);
    const payout = fromRaw((stake * BigInt(multiplierBps)) / 10_000n);
    if (payout > maxPayout) {
      throw new ConvexError(`Max payout on ${pool.symbol} is $${maxPayout.toFixed(2)}, lower the stake`);
    }

    const quoteSigner = keypairFromEnv("QUOTE_SIGNER_SECRET_KEY");
    const nonce = randomBytes(8).readBigUInt64LE();
    const bet = betPda(owner, nonce);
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
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash();
    const tx = new Transaction({ feePayer: quoteSigner.publicKey, blockhash, lastValidBlockHeight }).add(ix);
    tx.partialSign(quoteSigner);

    // settlement is scheduled from the quote so a bet still resolves if the tab closes before registering it
    const windowEnd = windowStart + COL_SEC;
    await ctx.runMutation(internal.feed.keepAlive, { pool: pool.pool, untilMs: (windowEnd + 240) * 1000 });
    await ctx.scheduler.runAt((windowEnd + SETTLE_DELAY_SEC) * 1000, internal.settle.settleBet, {
      bet: bet.toBase58(),
      attempt: 1,
    });

    return {
      tx: tx.serialize({ requireAllSignatures: false }).toString("base64"),
      bet: bet.toBase58(),
      multiplier: multiplierBps / 10_000,
      windowStart,
      stake: args.stakeUsdc,
      maxPayout,
    };
  },
});
