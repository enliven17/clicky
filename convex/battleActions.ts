"use node";

import { ConvexError, v } from "convex/values";
import { PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import {
  BattleStatus,
  PROGRAM_ID,
  battlePda,
  configPda,
  createBattleIx,
  decodeBattle,
  decodeConfig,
  entryPda,
  settleBattleIx,
} from "../src/chain/program";
import { connection, fromRaw, keypairFromEnv, pubkey, toRaw } from "./lib/solana";

const ROUND_SEC = 3 * 60;
const LOBBY_SEC = 5 * 60; // time to join before a round starts
const ROUND_GAP_SEC = 10 * 60;
const UPCOMING_TARGET = 2;
const ENTRY_USDC = 1;
const MAX_PLAYERS = 16;
const RAKE_BPS = 500;
/** Bets in the last window may settle through the slow REST path, so wait for it before scoring. */
const SCORE_DELAY_SEC = 200;

const TITLES = ["Memecoin Rush", "xStock Sprint", "Long Tail Brawl", "SOL Scalp-off", "Degen Hour"];

/** Keeps a couple of rounds open to join. Runs on a cron; the resolver key is the battle operator. */
export const scheduleRounds = internalAction({
  args: {},
  handler: async (ctx): Promise<number[]> => {
    const upcoming = await ctx.runQuery(internal.battles.upcomingBattles, {});
    const conn = connection();
    const operator = keypairFromEnv("RESOLVER_SECRET_KEY");
    const nowSec = Math.floor(Date.now() / 1000);
    let nextStart = Math.max(
      Math.ceil((nowSec + LOBBY_SEC) / 60) * 60,
      ...upcoming.map((b) => b.startTime + ROUND_GAP_SEC),
    );
    const created: number[] = [];
    for (let i = upcoming.length; i < UPCOMING_TARGET; i++) {
      const cfgInfo = await conn.getAccountInfo(configPda());
      if (!cfgInfo) throw new ConvexError("clicky config not initialized");
      const id = decodeConfig(cfgInfo.data).nextBattleId;
      const startTime = nextStart;
      const endTime = startTime + ROUND_SEC;
      const ix = createBattleIx({
        admin: operator.publicKey,
        id,
        entryFee: toRaw(ENTRY_USDC),
        startTime: BigInt(startTime),
        endTime: BigInt(endTime),
        maxPlayers: MAX_PLAYERS,
        rakeBps: RAKE_BPS,
      });
      const signature = await sendAndConfirmTransaction(conn, new Transaction().add(ix), [operator]);
      const battleId = Number(id);
      await ctx.runMutation(internal.battles.upsertBattle, {
        battleId,
        title: `${TITLES[battleId % TITLES.length]} #${battleId}`,
        entryFee: ENTRY_USDC,
        entryFeeRaw: toRaw(ENTRY_USDC).toString(),
        startTime,
        endTime,
        maxPlayers: MAX_PLAYERS,
        playerCount: 0,
        pot: 0,
        rakeBps: RAKE_BPS,
        status: "open",
        entrants: [],
        txHash: signature,
      });
      await ctx.scheduler.runAt((endTime + SCORE_DELAY_SEC) * 1000, internal.battleActions.settleBattleOnChain, {
        battleId,
      });
      created.push(battleId);
      nextStart = startTime + ROUND_GAP_SEC;
    }
    return created;
  },
});

/** Records a join after verifying the player's entry account exists on-chain. */
export const registerBattleJoined = action({
  args: { battleId: v.number(), owner: v.string() },
  handler: async (ctx, { battleId, owner }): Promise<{ joined: boolean }> => {
    const ownerKey = pubkey(owner, "wallet");
    const entry = await connection().getAccountInfo(entryPda(battlePda(BigInt(battleId)), ownerKey));
    if (!entry || !entry.owner.equals(PROGRAM_ID)) throw new ConvexError("Battle entry not found on-chain");
    await ctx.runMutation(internal.battles.addEntrant, { battleId, player: ownerKey.toBase58() });
    return { joined: true };
  },
});

/** Drops a player from a round once their refunded entry account is gone on-chain. */
export const registerBattleRefunded = action({
  args: { battleId: v.number(), owner: v.string() },
  handler: async (ctx, { battleId, owner }): Promise<{ refunded: boolean }> => {
    const ownerKey = pubkey(owner, "wallet");
    const entry = await connection().getAccountInfo(entryPda(battlePda(BigInt(battleId)), ownerKey));
    if (entry) throw new ConvexError("Entry is still open on-chain");
    await ctx.runMutation(internal.battles.removeEntrant, { battleId, player: ownerKey.toBase58() });
    return { refunded: true };
  },
});

/** Scores entrants by net PnL of settled bets inside the round and pays the winner on-chain. */
export const settleBattleOnChain = internalAction({
  args: { battleId: v.number() },
  handler: async (ctx, { battleId }): Promise<void> => {
    const battle = await ctx.runQuery(internal.battles.getBattleById, { battleId });
    if (!battle || battle.status !== "open") return;
    const conn = connection();
    const battleKey = battlePda(BigInt(battleId));
    const info = await conn.getAccountInfo(battleKey);
    if (!info) return;
    const onChain = decodeBattle(info.data);
    if (onChain.status !== BattleStatus.Open) return;
    if (onChain.playerCount < 2) {
      // under-filled rounds are refundable by each entrant from the battles page
      await ctx.runMutation(internal.battles.markBattleCancelled, { battleId });
      return;
    }

    const settled = await ctx.runQuery(internal.bets.getSettledBetsInRange, {
      startTime: battle.startTime,
      endTime: battle.endTime,
    });
    const scores = new Map(battle.entrants.map((e) => [e, { pnl: 0, volume: 0 }]));
    for (const b of settled) {
      const s = scores.get(b.player);
      if (!s) continue;
      s.volume += b.stake;
      s.pnl += b.status === "won" ? b.payout - b.stake : -b.stake;
    }
    // highest net PnL, then highest volume, then earliest joiner
    let winner = battle.entrants[0];
    for (const e of battle.entrants.slice(1)) {
      const cur = scores.get(e)!;
      const best = scores.get(winner)!;
      if (cur.pnl > best.pnl || (cur.pnl === best.pnl && cur.volume > best.volume)) winner = e;
    }

    const resolver = keypairFromEnv("RESOLVER_SECRET_KEY");
    const ix = settleBattleIx({ resolver: resolver.publicKey, battle: battleKey, winner: new PublicKey(winner) });
    await sendAndConfirmTransaction(conn, new Transaction().add(ix), [resolver]);
    await ctx.runMutation(internal.battles.markBattleSettled, { battleId, winner });
    console.log(`battle ${battleId} won by ${winner}, prize ${fromRaw(onChain.pot)} USDC pot`);
  },
});
