"use node";

import { v } from "convex/values";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  getAddress,
  http,
  parseGwei,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { ARC_TESTNET_RPC, BATTLE_POOL_ABI, arcTestnet } from "./lib/abi";

function getBattleClients() {
  const rpcUrl = process.env.ARC_TESTNET_RPC_URL ?? ARC_TESTNET_RPC;
  const poolAddress = process.env.BATTLE_POOL_ADDRESS as Address | undefined;
  if (!poolAddress) throw new Error("BATTLE_POOL_ADDRESS not configured");
  const publicClient = createPublicClient({ chain: arcTestnet, transport: http(rpcUrl) });
  return { publicClient, poolAddress: getAddress(poolAddress), rpcUrl };
}

export const registerBattleCreated = action({
  args: { txHash: v.string(), title: v.string() },
  handler: async (ctx, { txHash, title }) => {
    const { publicClient, poolAddress } = getBattleClients();
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash as Hex, timeout: 20_000 });
    if (receipt.status !== "success") throw new Error("Battle creation reverted");

    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== poolAddress.toLowerCase()) continue;
      try {
        const decoded = decodeEventLog({ abi: BATTLE_POOL_ABI, data: log.data, topics: log.topics });
        if (decoded.eventName !== "BattleCreated") continue;
        const { battleId, entryFee, startTime, endTime, maxPlayers, rakeBps } = decoded.args;
        const idNum = Number(battleId);
        await ctx.runMutation(internal.battles.upsertBattle, {
          battleId: idNum,
          title: title.trim() || `Battle #${idNum}`,
          entryFee: Number(entryFee) / 1e6,
          entryFeeRaw: entryFee.toString(),
          startTime: Number(startTime),
          endTime: Number(endTime),
          maxPlayers: Number(maxPlayers),
          playerCount: 0,
          pot: 0,
          rakeBps: Number(rakeBps),
          status: "open",
          entrants: [],
          txHash,
        });

        const delayMs = Math.max(2_000, Number(endTime) * 1000 + 2_000 - Date.now());
        await ctx.scheduler.runAfter(delayMs, internal.battleActions.settleBattleOnChain, { battleId: idNum });
        return { battleId: idNum };
      } catch {
        /* ignore */
      }
    }
    throw new Error("BattleCreated event not found");
  },
});

export const registerBattleJoined = action({
  args: { battleId: v.number(), txHash: v.string() },
  handler: async (ctx, { battleId, txHash }) => {
    const { publicClient, poolAddress } = getBattleClients();
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash as Hex, timeout: 20_000 });
    if (receipt.status !== "success") throw new Error("Join transaction reverted");

    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== poolAddress.toLowerCase()) continue;
      try {
        const decoded = decodeEventLog({ abi: BATTLE_POOL_ABI, data: log.data, topics: log.topics });
        if (decoded.eventName === "Joined" && Number(decoded.args.battleId) === battleId) {
          await ctx.runMutation(internal.battles.addEntrant, {
            battleId,
            player: decoded.args.player.toLowerCase(),
          });
          return { joined: true };
        }
      } catch {
        /* ignore */
      }
    }
    throw new Error("Joined event not found");
  },
});

export const settleBattleOnChain = internalAction({
  args: { battleId: v.number() },
  handler: async (ctx, { battleId }) => {
    const resolverKey = process.env.RESOLVER_PRIVATE_KEY as Hex | undefined;
    if (!resolverKey) return;
    const { publicClient, poolAddress, rpcUrl } = getBattleClients();
    const battle = await ctx.runQuery(internal.battles.getBattleById, { battleId });
    if (!battle || battle.status !== "open" || battle.entrants.length < 2) return;

    const settledBets = await ctx.runQuery(internal.bets.getSettledBetsInRange, {
      startTime: battle.startTime,
      endTime: battle.endTime,
    });

    const scores = new Map<string, { pnl: number; volume: number }>();
    for (const e of battle.entrants) scores.set(e, { pnl: 0, volume: 0 });
    for (const b of settledBets) {
      const s = scores.get(b.player);
      if (!s) continue;
      s.volume += b.stake;
      s.pnl += b.status === "won" ? b.payout - b.stake : -b.stake;
    }

    // Winner: highest net PnL, tie-breaker highest volume, then earliest joiner
    let winner = battle.entrants[0];
    let best = scores.get(winner)!;
    for (const entrant of battle.entrants.slice(1)) {
      const cur = scores.get(entrant)!;
      if (cur.pnl > best.pnl || (cur.pnl === best.pnl && cur.volume > best.volume)) {
        winner = entrant;
        best = cur;
      }
    }

    const account = privateKeyToAccount(resolverKey);
    const walletClient = createWalletClient({
      account,
      chain: arcTestnet,
      transport: http(rpcUrl),
    });
    const hash = await walletClient.writeContract({
      address: poolAddress,
      abi: BATTLE_POOL_ABI,
      functionName: "settle",
      args: [BigInt(battleId), getAddress(winner)],
      maxFeePerGas: parseGwei("25"),
      maxPriorityFeePerGas: parseGwei("2"),
    });
    await publicClient.waitForTransactionReceipt({ hash, timeout: 25_000 });
    await ctx.runMutation(internal.battles.markBattleSettled, { battleId, winner });
  },
});
