// Node-only helpers: import from "use node" actions only.
import { ConvexError } from "convex/values";
import bs58 from "bs58";
import { Connection, Keypair, PublicKey, type Commitment } from "@solana/web3.js";

export const DEVNET_RPC = "https://api.devnet.solana.com";
export const COMMITMENT: Commitment = "confirmed";

export function connection() {
  return new Connection(process.env.SOLANA_RPC_URL || DEVNET_RPC, COMMITMENT);
}

export function keypairFromEnv(name: "QUOTE_SIGNER_SECRET_KEY" | "RESOLVER_SECRET_KEY" | "FAUCET_SECRET_KEY") {
  const secret = process.env[name];
  if (!secret) throw new ConvexError(`${name} not configured`);
  return Keypair.fromSecretKey(bs58.decode(secret));
}

export function usdcMint() {
  const mint = process.env.USDC_MINT;
  if (!mint) throw new ConvexError("USDC_MINT not configured");
  return new PublicKey(mint);
}

/** Throws a readable error for anything that is not a valid base58 public key. */
export function pubkey(value: string, label: string) {
  try {
    return new PublicKey(value);
  } catch {
    throw new ConvexError(`Invalid ${label} address`);
  }
}

export const USDC = 1_000_000;
export const toRaw = (usdc: number) => BigInt(Math.round(usdc * USDC));
export const fromRaw = (raw: bigint) => Number(raw) / USDC;
