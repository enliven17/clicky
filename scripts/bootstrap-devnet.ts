// Deploys the clicky program to devnet (if not deployed) and bootstraps it: test USDC mint,
// role keypairs, initialize, bankroll. Idempotent: safe to re-run.
//   npx tsx scripts/bootstrap-devnet.ts
import { execSync } from "node:child_process";
import { join } from "node:path";
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import type { Keypair } from "@solana/web3.js";
import { createMint, getMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import bs58 from "bs58";
import {
  PROGRAM_ID,
  configPda,
  decodeConfig,
  fundBankrollIx,
  initializeIx,
  vaultPda,
} from "../src/chain/program.ts";
import { ROOT, cliKeypair, connection, loadOrCreateKey, send } from "./devnet-common.ts";

const USDC = 1_000_000n;
const SO_PATH = join(ROOT, "solana", "target", "deploy", "clicky.so");
const PROGRAM_KEYPAIR = join(ROOT, "solana", "target", "deploy", "clicky-keypair.json");

async function deployIfNeeded() {
  const info = await connection.getAccountInfo(PROGRAM_ID);
  if (info?.executable) {
    console.log(`program ${PROGRAM_ID.toBase58()} already deployed`);
    return;
  }
  console.log(`deploying ${SO_PATH} ...`);
  execSync(`solana program deploy "${SO_PATH}" --program-id "${PROGRAM_KEYPAIR}" --url ${connection.rpcEndpoint}`, {
    stdio: "inherit",
  });
}

async function topUp(admin: Keypair, to: PublicKey, targetSol: number) {
  const target = Math.round(targetSol * LAMPORTS_PER_SOL);
  const have = await connection.getBalance(to);
  if (have >= target * 0.75) return;
  await send(
    `fund ${to.toBase58().slice(0, 8)} with ${(target - have) / LAMPORTS_PER_SOL} SOL`,
    [SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: to, lamports: target - have })],
    [admin],
  );
}

async function main() {
  const admin = cliKeypair();
  console.log(`admin ${admin.publicKey.toBase58()} on ${connection.rpcEndpoint}`);
  await deployIfNeeded();

  const faucet = loadOrCreateKey("faucet");
  const quoteSigner = loadOrCreateKey("quote_signer");
  const resolver = loadOrCreateKey("resolver");
  const mintKp = loadOrCreateKey("usdc_mint");

  await topUp(admin, quoteSigner.publicKey, 2);
  await topUp(admin, resolver.publicKey, 0.5);

  const mintInfo = await connection.getAccountInfo(mintKp.publicKey);
  if (!mintInfo) {
    await createMint(connection, admin, faucet.publicKey, null, 6, mintKp, { commitment: "confirmed" });
    console.log(`  created test USDC mint ${mintKp.publicKey.toBase58()}`);
  }
  const mint = mintKp.publicKey;
  const mintState = await getMint(connection, mint, "confirmed");
  if (!mintState.mintAuthority?.equals(faucet.publicKey) || mintState.decimals !== 6) {
    throw new Error("usdc_mint exists but does not match faucet/6 decimals");
  }

  let configInfo = await connection.getAccountInfo(configPda());
  if (!configInfo) {
    await send(
      "initialize",
      [
        initializeIx({
          admin: admin.publicKey,
          usdcMint: mint,
          quoteSigner: quoteSigner.publicKey,
          resolver: resolver.publicKey,
          minStake: 100_000n,
          maxPayout: 10_000_000_000n,
          minMultBps: 11_000,
          maxMultBps: 990_000,
          settleTimeout: 3600n,
        }),
      ],
      [admin],
    );
    configInfo = await connection.getAccountInfo(configPda());
  }
  let config = decodeConfig(configInfo!.data);
  if (!config.usdcMint.equals(mint)) throw new Error(`config uses mint ${config.usdcMint.toBase58()}, not ${mint}`);

  if (config.bankroll === 0n) {
    const adminAta = await getOrCreateAssociatedTokenAccount(connection, admin, mint, admin.publicKey, false, "confirmed");
    await mintTo(connection, admin, mint, adminAta.address, faucet, 100_000n * USDC, [], { commitment: "confirmed" });
    console.log("  minted 100000 test USDC to admin");
    await send(
      "fund_bankroll 50000",
      [fundBankrollIx({ admin: admin.publicKey, adminToken: adminAta.address, usdcMint: mint, amount: 50_000n * USDC })],
      [admin],
    );
    config = decodeConfig((await connection.getAccountInfo(configPda()))!.data);
  }

  console.log("\n=== clicky devnet ===");
  console.log(`program id        ${PROGRAM_ID.toBase58()}`);
  console.log(`usdc mint         ${mint.toBase58()}`);
  console.log(`config            ${configPda().toBase58()}`);
  console.log(`vault             ${vaultPda().toBase58()}`);
  console.log(`admin             ${admin.publicKey.toBase58()}`);
  console.log(`quote_signer      ${quoteSigner.publicKey.toBase58()}`);
  console.log(`resolver          ${resolver.publicKey.toBase58()}`);
  console.log(`faucet            ${faucet.publicKey.toBase58()}`);
  console.log(`bankroll          ${Number(config.bankroll) / 1e6} USDC`);
  console.log("\n--- secrets (base58, for Convex env) ---");
  console.log(`QUOTE_SIGNER_SECRET=${bs58.encode(quoteSigner.secretKey)}`);
  console.log(`RESOLVER_SECRET=${bs58.encode(resolver.secretKey)}`);
  console.log(`FAUCET_SECRET=${bs58.encode(faucet.secretKey)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
