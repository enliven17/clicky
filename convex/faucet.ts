"use node";

import { ConvexError, v } from "convex/values";
import { LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { connection, keypairFromEnv, pubkey, toRaw, usdcMint } from "./lib/solana";

const DRIP_USDC = 1_000;
const DRIP_SOL = 0.02; // enough for deposit, 1-Click setup and withdrawals; bets are server-paid
const SOL_FLOOR = 0.01;

/** Devnet faucet: test USDC plus a little SOL for wallet-signed transactions. */
export const drip = action({
  args: { owner: v.string() },
  handler: async (ctx, { owner }): Promise<{ signature: string; usdc: number; sol: number }> => {
    const to = pubkey(owner, "wallet");
    if (!(await ctx.runMutation(internal.faucetClaims.claim, { owner: to.toBase58() }))) {
      throw new ConvexError("Faucet already used, try again in an hour");
    }
    try {
      const faucet = keypairFromEnv("FAUCET_SECRET_KEY");
      const mint = usdcMint();
      const conn = connection();
      const ata = getAssociatedTokenAddressSync(mint, to);
      const tx = new Transaction().add(
        createAssociatedTokenAccountIdempotentInstruction(faucet.publicKey, ata, to, mint),
        createMintToInstruction(mint, ata, faucet.publicKey, toRaw(DRIP_USDC)),
      );
      const lamports = await conn.getBalance(to);
      const sol = lamports < SOL_FLOOR * LAMPORTS_PER_SOL ? DRIP_SOL : 0;
      if (sol > 0) {
        tx.add(SystemProgram.transfer({ fromPubkey: faucet.publicKey, toPubkey: to, lamports: sol * LAMPORTS_PER_SOL }));
      }
      const signature = await sendAndConfirmTransaction(conn, tx, [faucet]);
      return { signature, usdc: DRIP_USDC, sol };
    } catch (err) {
      await ctx.runMutation(internal.faucetClaims.release, { owner: to.toBase58() });
      throw new ConvexError(`Faucet failed: ${(err as Error).message.slice(0, 120)}`);
    }
  },
});
