// End-to-end devnet smoke: a fresh user (holding no SOL; the admin sponsors fees and rent) deposits,
// opens a session, places a bet co-signed by quote_signer + session key, the resolver settles it,
// and the user withdraws. Run after bootstrap-devnet.ts:
//   npx tsx scripts/smoke-devnet.ts
import { Keypair, PublicKey } from "@solana/web3.js";
import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import {
  betPda,
  configPda,
  decodeConfig,
  decodePlayer,
  depositIx,
  parseEventsFromLogs,
  placeBetIx,
  playerPda,
  setSessionIx,
  settleBetIx,
  withdrawIx,
} from "../src/chain/program.ts";
import { cliKeypair, connection, loadKey, send, sleep } from "./devnet-common.ts";

const USDC = 1_000_000n;
const E18 = 10n ** 18n;
// Raydium SOL/USDC AMM pool, used only as the bet's asset id.
const SOL_USDC_POOL = new PublicKey("58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2");

async function chainTime(): Promise<number> {
  const t = await connection.getBlockTime(await connection.getSlot("confirmed"));
  if (t === null) throw new Error("no block time");
  return t;
}

async function printEvents(sig: string) {
  const tx = await connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  for (const ev of parseEventsFromLogs(tx?.meta?.logMessages ?? [])) {
    const flat = Object.fromEntries(
      Object.entries(ev).map(([k, v]) => [k, v instanceof PublicKey ? v.toBase58() : typeof v === "bigint" ? v.toString() : v instanceof Uint8Array ? new PublicKey(v).toBase58() : v]),
    );
    console.log(`    event ${JSON.stringify(flat)}`);
  }
}

async function balance(owner: PublicKey) {
  const info = await connection.getAccountInfo(playerPda(owner), "confirmed");
  return info ? decodePlayer(info.data).balance : 0n;
}

async function main() {
  const admin = cliKeypair();
  const quoteSigner = loadKey("quote_signer");
  const resolver = loadKey("resolver");
  const faucet = loadKey("faucet");
  const config = decodeConfig((await connection.getAccountInfo(configPda()))!.data);
  const mint = config.usdcMint;

  const user = Keypair.generate();
  const session = Keypair.generate();
  console.log(`user ${user.publicKey.toBase58()}, session ${session.publicKey.toBase58()}`);

  const ata = await getOrCreateAssociatedTokenAccount(connection, admin, mint, user.publicKey, false, "confirmed");
  await mintTo(connection, admin, mint, ata.address, faucet, 100n * USDC, [], { commitment: "confirmed" });

  await send(
    "deposit 20 USDC",
    [depositIx({ payer: admin.publicKey, owner: user.publicKey, ownerToken: ata.address, usdcMint: mint, amount: 20n * USDC })],
    [admin, user],
  );

  const now = await chainTime();
  await send(
    "set_session",
    [
      setSessionIx({
        payer: admin.publicKey,
        owner: user.publicKey,
        key: session.publicKey,
        expiry: BigInt(now + 600),
        maxStake: 5n * USDC,
      }),
    ],
    [admin, user],
  );

  const nonce = BigInt(Date.now());
  const start = (await chainTime()) + 20;
  const placeSig = await send(
    "place_bet (quote_signer + session key)",
    [
      placeBetIx({
        quoteSigner: quoteSigner.publicKey,
        authority: session.publicKey,
        owner: user.publicKey,
        nonce,
        asset: SOL_USDC_POOL.toBytes(),
        windowStart: BigInt(start),
        windowLength: 5,
        priceLo: 150n * E18,
        priceHi: 151n * E18 + 5n * 10n ** 17n,
        stake: USDC,
        multiplierBps: 19_500,
        expiry: BigInt(start - 5),
      }),
    ],
    [quoteSigner, session],
  );
  await printEvents(placeSig);
  console.log(`  balance after bet: ${Number(await balance(user.publicKey)) / 1e6} USDC`);

  const windowEnd = start + 5;
  process.stdout.write("  waiting for window to end");
  while ((await chainTime()) < windowEnd + 1) {
    process.stdout.write(".");
    await sleep(2000);
  }
  console.log();

  const bet = betPda(user.publicKey, nonce);
  const settleSig = await send(
    "settle_bet won=true",
    [settleBetIx({ resolver: resolver.publicKey, bet, owner: user.publicKey, rentPayer: quoteSigner.publicKey, won: true })],
    [resolver],
  );
  await printEvents(settleSig);
  const final = await balance(user.publicKey);
  console.log(`  balance after settle: ${Number(final) / 1e6} USDC (expected 20.95)`);
  if (final !== 20n * USDC - USDC + 1_950_000n) throw new Error("unexpected balance");
  if (await connection.getAccountInfo(bet, "confirmed")) throw new Error("bet account not closed");

  await send(
    "withdraw all",
    [withdrawIx({ owner: user.publicKey, destination: ata.address, usdcMint: mint, amount: final })],
    [admin, user],
  );
  console.log("smoke OK");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
