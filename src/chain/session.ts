import bs58 from "bs58";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { CLUSTER, USDC_MINT, connection } from "./config";
import {
  PROGRAM_ID,
  battlePda,
  depositIx,
  joinBattleIx,
  reclaimStakeIx,
  refundBattleEntryIx,
  revokeSessionIx,
  setSessionIx,
  withdrawIx,
  type PlayerAccount,
} from "./program";
import type { SendTx } from "./wallet";

export const USDC = 1_000_000;
const toRaw = (usdc: number) => BigInt(Math.round(usdc * USDC));

export type SessionInfo = {
  localAddress: string | null;
  onChainKey: string | null;
  expiry: number;
  maxStakeUsdc: number;
  active: boolean;
};

export const NO_SESSION: SessionInfo = { localAddress: null, onChainKey: null, expiry: 0, maxStakeUsdc: 0, active: false };

const storageKey = (owner: string) => `clicky.sk.${CLUSTER}.${PROGRAM_ID.toBase58()}.${owner}`;

/**
 * Browser-held key the player authorizes on-chain to place bets (and only bets) for a limited time.
 * It never pays fees: the quote signer is the fee payer, so it needs no SOL.
 */
const memo = new Map<string, Keypair>();

export function getOrCreateSessionKey(owner: string): Keypair {
  const cached = memo.get(owner);
  if (cached) return cached;
  const kp = loadOrCreate(storageKey(owner));
  memo.set(owner, kp);
  return kp;
}

function loadOrCreate(key: string): Keypair {
  try {
    const saved = localStorage.getItem(key);
    if (saved) return Keypair.fromSecretKey(bs58.decode(saved));
  } catch {
    /* corrupted or blocked storage: mint a fresh key below */
  }
  const kp = Keypair.generate();
  try {
    localStorage.setItem(key, bs58.encode(kp.secretKey));
  } catch {
    /* private mode: the session lasts for this tab only */
  }
  return kp;
}

export function sessionInfo(owner: string, player: PlayerAccount | null): SessionInfo {
  if (!player) return NO_SESSION;
  const local = getOrCreateSessionKey(owner).publicKey.toBase58();
  const onChainKey = player.sessionKey.equals(PublicKey.default) ? null : player.sessionKey.toBase58();
  const expiry = Number(player.sessionExpiry);
  return {
    localAddress: local,
    onChainKey,
    expiry,
    maxStakeUsdc: Number(player.sessionMaxStake) / USDC,
    active: onChainKey === local && expiry > Date.now() / 1000 + 30,
  };
}

export async function enableOneClickSession(send: SendTx, owner: PublicKey, maxStakeUsdc = 50, hours = 24) {
  const key = getOrCreateSessionKey(owner.toBase58()).publicKey;
  const expiry = BigInt(Math.floor(Date.now() / 1000) + hours * 3600);
  return await send(
    new Transaction().add(setSessionIx({ payer: owner, owner, key, expiry, maxStake: toRaw(maxStakeUsdc) })),
  );
}

export async function revokeOneClickSession(send: SendTx, owner: PublicKey) {
  return await send(new Transaction().add(revokeSessionIx({ owner })));
}

/** Adds the session key's signature to a server co-signed `place_bet` and submits it. */
export async function placeBetWithSession(
  owner: string,
  base64Tx: string,
  lastValidBlockHeight?: number,
): Promise<string> {
  const tx = Transaction.from(Uint8Array.from(atob(base64Tx), (c) => c.charCodeAt(0)));
  tx.partialSign(getOrCreateSessionKey(owner));
  const signature = await connection.sendRawTransaction(tx.serialize());
  const blockhash = tx.recentBlockhash!;
  const height =
    lastValidBlockHeight ?? (await connection.getLatestBlockhash("confirmed")).lastValidBlockHeight;
  const res = await connection.confirmTransaction(
    { signature, blockhash, lastValidBlockHeight: height },
    "confirmed",
  );
  if (res.value.err) throw new Error("Bet rejected on-chain");
  return signature;
}

export async function depositUsdc(send: SendTx, owner: PublicKey, usdc: number) {
  const ownerToken = getAssociatedTokenAddressSync(USDC_MINT, owner);
  return await send(
    new Transaction().add(depositIx({ payer: owner, owner, ownerToken, usdcMint: USDC_MINT, amount: toRaw(usdc) })),
  );
}

/** Withdraws to the wallet's own USDC account, creating it first if the wallet never held USDC. */
export async function withdrawUsdc(send: SendTx, owner: PublicKey, usdc: number) {
  const destination = getAssociatedTokenAddressSync(USDC_MINT, owner);
  return await send(
    new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(owner, destination, owner, USDC_MINT),
      withdrawIx({ owner, destination, usdcMint: USDC_MINT, amount: toRaw(usdc) }),
    ),
  );
}

export async function reclaimBet(send: SendTx, owner: PublicKey, bet: PublicKey, rentPayer: PublicKey) {
  return await send(new Transaction().add(reclaimStakeIx({ owner, bet, rentPayer })));
}

export async function joinBattle(send: SendTx, owner: PublicKey, battleId: number) {
  return await send(new Transaction().add(joinBattleIx({ payer: owner, owner, battle: battlePda(BigInt(battleId)) })));
}

export async function refundBattle(send: SendTx, owner: PublicKey, battleId: number) {
  return await send(new Transaction().add(refundBattleEntryIx({ owner, battle: battlePda(BigInt(battleId)) })));
}
