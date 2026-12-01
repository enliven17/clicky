// End-to-end check of the full player loop against the live Convex deployment and devnet:
// deposit -> 1-Click session -> quote (CoinGecko-priced, server co-signed) -> bet -> automatic settlement.
// Usage: npx tsx scripts/e2e-convex.ts <player-keypair.json> [market mint]
import { readFileSync } from "node:fs";
import { ConvexHttpClient } from "convex/browser";
import { Connection, Keypair, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { api } from "../convex/_generated/api";
import { decodePlayer, depositIx, playerPda, setSessionIx } from "../src/chain/program";

const SOL = "So11111111111111111111111111111111111111112"; // market id = token mint
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\uFEFF/, "").split("="))
    .filter((p) => p.length >= 2)
    .map(([k, ...v]) => [k.trim(), v.join("=").trim()]),
);

async function main() {
  const [keyPath, pool = SOL] = process.argv.slice(2);
  if (!keyPath) throw new Error("usage: e2e-convex.ts <player-keypair.json> [pool]");
  const owner = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(keyPath, "utf8"))));
  const convex = new ConvexHttpClient(env.VITE_CONVEX_URL);
  const cfg = await convex.query(api.config.getPublicConfig, {});
  const conn = new Connection(cfg.rpcUrl, "confirmed");
  const mint = new (await import("@solana/web3.js")).PublicKey(cfg.usdcMint);
  const session = Keypair.generate();
  const now = Math.floor(Date.now() / 1000);

  const setup = new Transaction().add(
    depositIx({
      payer: owner.publicKey,
      owner: owner.publicKey,
      ownerToken: getAssociatedTokenAddressSync(mint, owner.publicKey),
      usdcMint: mint,
      amount: 50_000_000n,
    }),
    setSessionIx({
      payer: owner.publicKey,
      owner: owner.publicKey,
      key: session.publicKey,
      expiry: BigInt(now + 3600),
      maxStake: 10_000_000n,
    }),
  );
  console.log("deposit + session:", await sendAndConfirmTransaction(conn, setup, [owner]));

  // keep the stream warm, then wait out the warm-up before quoting
  const beat = setInterval(() => void convex.mutation(api.feed.watch, { pool }), 10_000);
  await convex.mutation(api.feed.watch, { pool });
  let quote;
  for (let i = 0; i < 30 && !quote; i++) {
    const ticks = await convex.query(api.feed.recentTicks, { pool });
    const assets = await convex.query(api.feed.listPools, {});
    const a = assets.find((p) => p.pool === pool)!;
    const price = ticks.at(-1)?.p ?? a.lastPrice;
    const col = Math.floor(Date.now() / 1000 / 5) + 4;
    const row = Math.floor(price / a.step); // the cell straddling spot: likely a win
    try {
      quote = await convex.action(api.quote.requestQuote, {
        owner: owner.publicKey.toBase58(),
        authority: session.publicKey.toBase58(),
        pool,
        col,
        row,
        stakeUsdc: 1,
      });
    } catch (err) {
      console.log("quote not ready:", (err as Error).message.split("\n")[0].slice(0, 120));
      await new Promise((r) => setTimeout(r, 10_000));
    }
  }
  if (!quote) throw new Error("no quote");
  console.log(`quote ${quote.multiplier}x on bet ${quote.bet}`);

  const tx = Transaction.from(Buffer.from(quote.tx, "base64"));
  tx.partialSign(session);
  const sig = await conn.sendRawTransaction(tx.serialize());
  await conn.confirmTransaction(sig, "confirmed");
  console.log("placed:", sig);
  await convex.action(api.settle.registerBet, { bet: quote.bet, signature: sig });

  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 6_000));
    const bets = await convex.query(api.bets.getPlayerBets, { player: owner.publicKey.toBase58() });
    const b = bets.find((x) => x.bet === quote.bet);
    process.stdout.write(`${b?.status ?? "?"} `);
    if (b && b.status !== "open") {
      const player = decodePlayer((await conn.getAccountInfo(playerPda(owner.publicKey)))!.data);
      console.log(`\nsettled ${b.status} via ${b.settledFrom}: ${b.settleSignature}`);
      console.log(`vault balance ${Number(player.balance) / 1e6} USDC`);
      clearInterval(beat);
      return;
    }
  }
  clearInterval(beat);
  throw new Error("bet did not settle in time");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
