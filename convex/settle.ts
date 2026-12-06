"use node";

import { ConvexError, v } from "convex/values";
import { PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { internal } from "./_generated/api";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { BetStatus, IX_DISCRIMINATORS, PROGRAM_ID, decodeBet, settleBetIx, type BetAccount } from "../src/chain/program";
import { fetchMarketTrades } from "./lib/coingecko";
import { to18 } from "./lib/decimal";
import { COL_SEC, touched18 } from "./lib/grid";
import { connection, fromRaw, keypairFromEnv, pubkey } from "./lib/solana";

const STREAM_GRACE_SEC = 5; // swaps reach the stream ~5s after the block
const REST_DELAY_SEC = 45; // fallback REST trades check if stream had a gap
/** A carried price older than this before coverage could hide swaps missed before the stream connected. */
const CARRY_LOOKBACK_SEC = 150;

type Outcome = { won: boolean; from: "stream" | "rest" } | { retryAt: number } | { unsettleable: string };

async function loadBet(betAddr: PublicKey): Promise<BetAccount | null> {
  const info = await connection().getAccountInfo(betAddr);
  if (!info || !info.owner.equals(PROGRAM_ID)) return null;
  return decodeBet(info.data);
}

/** Records an on-chain bet in Convex. Reads the bet account itself, so nothing the client sends is trusted. */
async function record(ctx: ActionCtx, betAddr: PublicKey, b: BetAccount, signature: string) {
  const pool = await ctx.runQuery(internal.feed.getPool, { pool: new PublicKey(b.asset).toBase58() });
  if (!pool) throw new ConvexError("Bet is on an unknown market");
  const windowStart = Number(b.windowStart);
  await ctx.runMutation(internal.bets.upsertBet, {
    bet: betAddr.toBase58(),
    signature,
    player: b.owner.toBase58(),
    pool: pool.pool,
    symbol: pool.symbol,
    col: Math.floor(windowStart / COL_SEC),
    row: Number(b.priceLo / to18(pool.step)),
    windowStart,
    windowEnd: Number(b.windowEnd),
    priceLo18: b.priceLo.toString(),
    priceHi18: b.priceHi.toString(),
    stake: fromRaw(b.stake),
    multiplierBps: b.multiplierBps,
    payout: fromRaw(b.payout),
  });
}

export const registerBet = action({
  args: { bet: v.string(), signature: v.string() },
  handler: async (ctx, { bet, signature }): Promise<{ bet: string }> => {
    const addr = pubkey(bet, "bet");
    // the client sends right after confirming; give a lagging RPC node a few chances to catch up
    for (let i = 0; i < 6; i++) {
      const b = await loadBet(addr);
      if (b) {
        await record(ctx, addr, b, signature);
        return { bet };
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new ConvexError("Bet not found on-chain");
  },
});

async function decide(ctx: ActionCtx, b: BetAccount): Promise<Outcome> {
  const poolAddr = new PublicKey(b.asset).toBase58();
  const t0 = Number(b.windowStart);
  const t1 = Number(b.windowEnd);
  const nowSec = Date.now() / 1000;
  const pool = await ctx.runQuery(internal.feed.getPool, { pool: poolAddr });
  if (!pool) return { unsettleable: "unknown market" };

  // fast path: check live stream ticks first
  const w = await ctx.runQuery(internal.feed.windowTicks, { pool: poolAddr, t0, t1 });
  // If any confirmed on-chain swap inside [t0, t1) already touched the band, it is a proven win regardless of warmup
  if (w.inside.length > 0 && touched18(null, w.inside.map(BigInt), b.priceLo, b.priceHi)) {
    return { won: true, from: "stream" };
  }
  const streamCovered =
    pool.coverageFrom > 0 && pool.coverageFrom <= t0 && pool.streamAliveAt >= (t1 + STREAM_GRACE_SEC) * 1000;
  if (streamCovered) {
    if (w.carriedAt !== null && w.carriedAt >= pool.coverageFrom - CARRY_LOOKBACK_SEC) {
      const won = touched18(BigInt(w.carried!), w.inside.map(BigInt), b.priceLo, b.priceHi);
      return { won, from: "stream" };
    }
  }

  // slow path: CoinGecko REST trades, once they have caught up past the window
  if (nowSec < t1 + REST_DELAY_SEC) return { retryAt: (t1 + REST_DELAY_SEC) * 1000 };
  const { trades, reach } = await fetchMarketTrades(pool.members.map((m) => m.pool), pool.baseToken);
  // every member pool's page must reach back before the window, or a swap in it could be missing
  if (trades.length === 0 || reach.some((r) => r >= t0)) return { unsettleable: "swap history no longer covers the window" };
  let carried: bigint | null = null;
  const inside: bigint[] = [];
  for (const tr of trades) {
    if (tr.t < t0) carried = BigInt(tr.p18);
    else if (tr.t < t1) inside.push(BigInt(tr.p18));
  }
  return { won: touched18(carried, inside, b.priceLo, b.priceHi), from: "rest" };
}

/** Resolves one bet on-chain from real swap data. Scheduled by the quote, so it runs even if nobody registers. */
export const settleBet = internalAction({
  args: { bet: v.string(), attempt: v.number() },
  handler: async (ctx, { bet, attempt }): Promise<void> => {
    const addr = new PublicKey(bet);
    const b = await loadBet(addr);
    if (!b || b.status !== BetStatus.Open) return; // never placed, or already settled / reclaimed

    const known = await ctx.runQuery(internal.bets.getBet, { bet });
    if (!known) await record(ctx, addr, b, "");

    const nowSec = Date.now() / 1000;
    if (nowSec >= Number(b.windowEnd + b.settleTimeout)) return; // past the deadline: the player reclaims

    const outcome = await decide(ctx, b);
    if ("retryAt" in outcome) {
      await ctx.scheduler.runAt(outcome.retryAt, internal.settle.settleBet, { bet, attempt });
      return;
    }
    if ("unsettleable" in outcome) {
      console.warn(`bet ${bet} left for reclaim: ${outcome.unsettleable}`);
      return;
    }

    const resolver = keypairFromEnv("RESOLVER_SECRET_KEY");
    const ix = settleBetIx({
      resolver: resolver.publicKey,
      bet: addr,
      owner: b.owner,
      rentPayer: b.rentPayer,
      won: outcome.won,
    });
    try {
      const sig = await sendAndConfirmTransaction(connection(), new Transaction().add(ix), [resolver]);
      await ctx.runMutation(internal.bets.recordOutcome, {
        bet,
        status: outcome.won ? "won" : "lost",
        settleSignature: sig,
        settledFrom: outcome.from,
      });
    } catch (err) {
      console.error(`settle ${bet} attempt ${attempt} failed:`, (err as Error).message);
      if (attempt < 5) {
        await ctx.scheduler.runAfter(3_000 * attempt, internal.settle.settleBet, { bet, attempt: attempt + 1 });
      }
    }
  },
});

/**
 * Marks a bet refunded after the player's own reclaim_stake. Verified at the instruction level (not from
 * logs, which any program can forge): a successful clicky reclaim_stake on this bet, and the bet is closed.
 */
export const markBetRefunded = action({
  args: { bet: v.string(), signature: v.string() },
  handler: async (ctx, { bet, signature }): Promise<{ refunded: boolean }> => {
    const conn = connection();
    const betKey = pubkey(bet, "bet");
    const tx = await conn.getTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    if (!tx || tx.meta?.err) throw new ConvexError("Refund transaction not confirmed");
    const msg = tx.transaction.message;
    const keys = msg.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses });
    const disc = IX_DISCRIMINATORS.reclaimStake;
    const reclaimed = msg.compiledInstructions.some((ix) => {
      if (!keys.get(ix.programIdIndex)?.equals(PROGRAM_ID)) return false;
      if (ix.data.length < 8 || !disc.every((b, i) => ix.data[i] === b)) return false;
      // ReclaimStake accounts: [owner, bet, rent_payer, player, config]
      return keys.get(ix.accountKeyIndexes[1])?.equals(betKey) ?? false;
    });
    if (!reclaimed) throw new ConvexError("No reclaim_stake for this bet in that transaction");
    if (await conn.getAccountInfo(betKey)) throw new ConvexError("Bet is still open on-chain");
    await ctx.runMutation(internal.bets.recordOutcome, { bet, status: "refunded", settleSignature: signature });
    return { refunded: true };
  },
});
