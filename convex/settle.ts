"use node";

import { v } from "convex/values";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  getAddress,
  http,
  keccak256,
  parseGwei,
  stringToHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { ARC_TESTNET_RPC, TAP_VAULT_ABI, arcTestnet } from "./lib/abi";
import { ASSETS_CONFIG, touched8, type AssetId } from "./lib/grid";
import { fetchWindowTicks8 } from "./lib/market";

const HASH_TO_ASSET: Record<string, AssetId> = Object.fromEntries(
  Object.values(ASSETS_CONFIG).map((a) => [keccak256(stringToHex(a.pair)).toLowerCase(), a.id]),
) as Record<string, AssetId>;

function getClients() {
  const rpcUrl = process.env.ARC_TESTNET_RPC_URL ?? ARC_TESTNET_RPC;
  const vaultAddress = process.env.TAP_VAULT_ADDRESS as Address | undefined;
  if (!vaultAddress) throw new Error("TAP_VAULT_ADDRESS not configured");
  const publicClient = createPublicClient({ chain: arcTestnet, transport: http(rpcUrl) });
  return { publicClient, vaultAddress: getAddress(vaultAddress), rpcUrl };
}

/**
 * Verifies an on-chain BetPlaced transaction receipt, records it in Convex,
 * and schedules a one-shot settlement action right after windowEnd.
 */
export const registerBet = action({
  args: {
    txHash: v.string(),
    col: v.number(),
    row: v.number(),
  },
  handler: async (ctx, { txHash, col, row }) => {
    const { publicClient, vaultAddress } = getClients();
    const receipt = await publicClient.waitForTransactionReceipt({
      hash: txHash as Hex,
      timeout: 20_000,
    });
    if (receipt.status !== "success") {
      throw new Error("Transaction reverted on-chain");
    }

    let registeredBetId: number | null = null;
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== vaultAddress.toLowerCase()) continue;
      try {
        const decoded = decodeEventLog({
          abi: TAP_VAULT_ABI,
          data: log.data,
          topics: log.topics,
        });
        if (decoded.eventName !== "BetPlaced") continue;

        const { betId, player, assetId, quote, payout } = decoded.args;
        const assetName = HASH_TO_ASSET[assetId.toLowerCase()] ?? "ETH";
        const windowStart = Number(quote.windowStart);
        const windowEnd = windowStart + Number(quote.windowLength);
        const idNum = Number(betId);

        await ctx.runMutation(internal.bets.upsertBet, {
          betId: idNum,
          txHash,
          player: player.toLowerCase(),
          assetId: assetName,
          col,
          row,
          windowStart,
          windowEnd,
          priceLo8: quote.priceLo.toString(),
          priceHi8: quote.priceHi.toString(),
          stake: Number(quote.stake) / 1e6,
          stakeRaw: quote.stake.toString(),
          multiplierBps: Number(quote.multiplierBps),
          payout: Number(payout) / 1e6,
        });

        // One-shot settlement scheduled 1.5s after window closes (zero idle polling!)
        const delayMs = Math.max(1_500, windowEnd * 1000 + 1_500 - Date.now());
        await ctx.scheduler.runAfter(delayMs, internal.settle.settleBetOnChain, {
          betId: idNum,
          attempt: 1,
        });
        registeredBetId = idNum;
      } catch {
        /* ignore non-matching logs */
      }
    }

    if (registeredBetId === null) {
      throw new Error("No BetPlaced event found in receipt");
    }
    return { betId: registeredBetId };
  },
});

export const settleBetOnChain = internalAction({
  args: {
    betId: v.number(),
    attempt: v.number(),
  },
  handler: async (ctx, { betId, attempt }) => {
    const resolverKey = process.env.RESOLVER_PRIVATE_KEY as Hex | undefined;
    if (!resolverKey) throw new Error("RESOLVER_PRIVATE_KEY not configured");

    const { publicClient, vaultAddress, rpcUrl } = getClients();
    const bet = await ctx.runQuery(internal.bets.getBetById, { betId });
    if (!bet || bet.status !== "open") return;

    const onChain = await publicClient.readContract({
      address: vaultAddress,
      abi: TAP_VAULT_ABI,
      functionName: "bets",
      args: [BigInt(betId)],
    });
    // Status: 0=None, 1=Open, 2=Won, 3=Lost, 4=Refunded
    const status = Number(onChain[2]);
    if (status !== 1) return;

    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec < bet.windowEnd) {
      await ctx.scheduler.runAfter((bet.windowEnd - nowSec + 1) * 1000, internal.settle.settleBetOnChain, {
        betId,
        attempt,
      });
      return;
    }

    const reclaimAt = Number(
      await publicClient.readContract({
        address: vaultAddress,
        abi: TAP_VAULT_ABI,
        functionName: "reclaimableAt",
        args: [BigInt(betId)],
      }),
    );
    if (nowSec >= reclaimAt) {
      // Past deadline: leave open for player's reclaimStake
      return;
    }

    const ticks = await fetchWindowTicks8(bet.assetId as AssetId, bet.windowStart, bet.windowEnd);
    if (!ticks) {
      // Never falsely mark as lost when price feed coverage is missing!
      if (attempt < 4) {
        await ctx.scheduler.runAfter(5_000, internal.settle.settleBetOnChain, {
          betId,
          attempt: attempt + 1,
        });
      }
      return;
    }

    const won = touched8(ticks, bet.windowStart, bet.windowEnd, BigInt(bet.priceLo8), BigInt(bet.priceHi8));

    const account = privateKeyToAccount(resolverKey);
    const walletClient = createWalletClient({
      account,
      chain: arcTestnet,
      transport: http(rpcUrl),
    });

    const settleHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: TAP_VAULT_ABI,
      functionName: "settleBet",
      args: [BigInt(betId), won],
      maxFeePerGas: parseGwei("25"),
      maxPriorityFeePerGas: parseGwei("2"),
    });

    await publicClient.waitForTransactionReceipt({ hash: settleHash, timeout: 25_000 });
    await ctx.runMutation(internal.bets.settleBetRecord, {
      betId,
      won,
      settleTxHash: settleHash,
    });
  },
});

export const markBetRefunded = action({
  args: { betId: v.number(), txHash: v.string() },
  handler: async (ctx, { betId, txHash }) => {
    const { publicClient, vaultAddress } = getClients();
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash as Hex, timeout: 20_000 });
    if (receipt.status !== "success") throw new Error("Refund transaction reverted");
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== vaultAddress.toLowerCase()) continue;
      try {
        const decoded = decodeEventLog({ abi: TAP_VAULT_ABI, data: log.data, topics: log.topics });
        if (decoded.eventName === "BetRefunded" && Number(decoded.args.betId) === betId) {
          await ctx.runMutation(internal.bets.refundBetRecord, { betId, settleTxHash: txHash });
          return { refunded: true };
        }
      } catch {
        /* ignore */
      }
    }
    throw new Error("BetRefunded event not found");
  },
});
