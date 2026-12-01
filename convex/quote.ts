"use node";

import { v } from "convex/values";
import { randomBytes } from "node:crypto";
import { getAddress, keccak256, stringToHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { action } from "./_generated/server";
import { ARC_TESTNET_CHAIN_ID, QUOTE_TYPES } from "./lib/abi";
import { ASSETS_CONFIG, COL_SEC, firstBettableCol, multiplier, priceTo8, type AssetId } from "./lib/grid";
import { fetchLiveSpot } from "./lib/market";

export const requestQuote = action({
  args: {
    player: v.string(),
    assetId: v.union(v.literal("ETH"), v.literal("BTC"), v.literal("SOL")),
    col: v.number(),
    row: v.number(),
    stakeUsdc: v.number(),
  },
  handler: async (_ctx, args) => {
    const signerKey = process.env.QUOTE_SIGNER_PRIVATE_KEY as Hex | undefined;
    const vaultAddress = process.env.TAP_VAULT_ADDRESS as Address | undefined;
    if (!signerKey || !vaultAddress) {
      throw new Error("Server quote signer or TapVault address is not configured");
    }

    const player = getAddress(args.player);
    const asset = ASSETS_CONFIG[args.assetId as AssetId];
    const nowSec = Math.floor(Date.now() / 1000);
    const minCol = firstBettableCol(nowSec);
    if (args.col < minCol) {
      throw new Error("Column is too close to live edge; pick a future cell");
    }

    const stakeRaw = BigInt(Math.round(args.stakeUsdc * 1e6));
    if (stakeRaw < 100_000n) {
      throw new Error("Minimum stake is 0.10 USDC");
    }

    const spot = await fetchLiveSpot(asset.id);
    if (nowSec - spot.tsSec > 30) {
      throw new Error("Market price feed is stale");
    }

    const windowStart = BigInt(args.col * COL_SEC);
    const lo = args.row * asset.step;
    const hi = lo + asset.step;
    const dt = Number(windowStart) - Date.now() / 1000;
    const mult = multiplier(spot.price, lo, hi, dt, spot.vol);
    const multiplierBps = Math.max(11_000, Math.min(990_000, Math.floor(mult * 10_000)));

    const payoutRaw = (stakeRaw * BigInt(multiplierBps)) / 10_000n;
    if (payoutRaw > 10_000_000_000n) {
      throw new Error("Payout exceeds 10,000 USDC house cap");
    }

    const nonce = BigInt("0x" + randomBytes(32).toString("hex"));
    const expiry = BigInt(nowSec + 12);
    const assetIdHash = keccak256(stringToHex(asset.pair));
    const priceLo = priceTo8(lo);
    const priceHi = priceTo8(hi);

    const quote = {
      player,
      assetId: assetIdHash,
      windowStart,
      windowLength: COL_SEC,
      priceLo,
      priceHi,
      stake: stakeRaw,
      multiplierBps,
      expiry,
      nonce,
    };

    const account = privateKeyToAccount(signerKey);
    const signature = await account.signTypedData({
      domain: {
        name: "OneMoreTap",
        version: "1",
        chainId: ARC_TESTNET_CHAIN_ID,
        verifyingContract: getAddress(vaultAddress),
      },
      types: QUOTE_TYPES,
      primaryType: "Quote",
      message: quote,
    });

    return {
      quote: {
        player: quote.player,
        assetId: quote.assetId,
        windowStart: quote.windowStart.toString(),
        windowLength: quote.windowLength,
        priceLo: quote.priceLo.toString(),
        priceHi: quote.priceHi.toString(),
        stake: quote.stake.toString(),
        multiplierBps: quote.multiplierBps,
        expiry: quote.expiry.toString(),
        nonce: quote.nonce.toString(),
      },
      signature,
      multiplier: multiplierBps / 10_000,
      spotPrice: spot.price,
      vol: spot.vol,
      source: spot.source,
    };
  },
});
