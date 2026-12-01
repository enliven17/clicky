// Shared helpers for the devnet scripts (run with `npx tsx scripts/<name>.ts`).
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Connection, Keypair, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import type { TransactionInstruction } from "@solana/web3.js";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const KEYS_DIR = join(ROOT, "solana", ".keys");
export const RPC_URL = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
export const connection = new Connection(RPC_URL, "confirmed");

export function readKeypair(path: string): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8")) as number[]));
}

/** Loads solana/.keys/<name>.json, generating and saving it on first use. */
export function loadOrCreateKey(name: string): Keypair {
  const path = join(KEYS_DIR, `${name}.json`);
  if (existsSync(path)) return readKeypair(path);
  mkdirSync(KEYS_DIR, { recursive: true });
  const kp = Keypair.generate();
  writeFileSync(path, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

export function loadKey(name: string): Keypair {
  const path = join(KEYS_DIR, `${name}.json`);
  if (!existsSync(path)) throw new Error(`${path} missing: run scripts/bootstrap-devnet.ts first`);
  return readKeypair(path);
}

/** The Solana CLI default keypair (`solana config get`): admin and upgrade authority. */
export function cliKeypair(): Keypair {
  const out = execSync("solana config get", { encoding: "utf8" });
  const path = /Keypair Path:\s*(.+)/.exec(out)?.[1]?.trim();
  if (!path) throw new Error("could not read Keypair Path from `solana config get`");
  return readKeypair(path);
}

/** First signer pays the fee. */
export async function send(label: string, ixs: TransactionInstruction[], signers: Keypair[]): Promise<string> {
  const tx = new Transaction().add(...ixs);
  try {
    const sig = await sendAndConfirmTransaction(connection, tx, signers, { commitment: "confirmed" });
    console.log(`  ${label}: ${sig}`);
    return sig;
  } catch (e) {
    const logs = (e as { logs?: string[] }).logs;
    if (logs) console.error(logs.join("\n"));
    throw new Error(`${label} failed: ${(e as Error).message}`);
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
