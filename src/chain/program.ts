// Hand-written client for the clicky Anchor program (solana/programs/clicky). No Anchor TS package:
// discriminators are precomputed so the browser needs no node crypto. Account order in every builder
// must match the Rust `#[derive(Accounts)]` struct order.
import { Buffer } from "buffer";
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import type { AccountMeta } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";

const DEFAULT_PROGRAM_ID = "GnX37RFgeHFD2c6CVXXjpNv6ZRPv6PXw5Pfkz9EvR4j7";

const cleanEnv = (v: unknown) => (typeof v === "string" ? v.replace(/^﻿/, "").trim() : "");

// Optional chaining keeps the module importable from Node (tsx), where import.meta.env is undefined.
export const PROGRAM_ID = new PublicKey(
  cleanEnv(import.meta.env?.VITE_CLICKY_PROGRAM_ID) || DEFAULT_PROGRAM_ID,
);

// ------------------------------------------------------------------ discriminators

const d = (b: number[]) => Uint8Array.from(b);

/** sha256("global:<snake_name>")[0..8] */
export const IX_DISCRIMINATORS = {
  initialize: d([175, 175, 109, 31, 13, 152, 155, 237]),
  deposit: d([242, 35, 198, 137, 82, 225, 242, 182]),
  withdraw: d([183, 18, 70, 156, 148, 109, 161, 34]),
  fundBankroll: d([185, 21, 235, 14, 93, 161, 58, 231]),
  withdrawBankroll: d([192, 140, 2, 88, 97, 96, 72, 54]),
  setSession: d([156, 135, 126, 111, 184, 206, 194, 141]),
  revokeSession: d([86, 92, 198, 120, 144, 2, 7, 194]),
  placeBet: d([222, 62, 67, 220, 63, 166, 126, 33]),
  settleBet: d([115, 55, 234, 177, 227, 4, 10, 67]),
  reclaimStake: d([237, 113, 219, 76, 6, 246, 223, 84]),
  setLimits: d([207, 50, 250, 67, 211, 33, 70, 91]),
  setPaused: d([91, 60, 125, 192, 176, 225, 166, 218]),
  setRoles: d([119, 86, 129, 161, 55, 23, 250, 12]),
  createBattle: d([2, 249, 54, 216, 42, 99, 187, 102]),
  joinBattle: d([126, 0, 69, 130, 127, 145, 54, 100]),
  settleBattle: d([4, 146, 32, 157, 82, 216, 214, 28]),
  cancelBattle: d([234, 61, 97, 187, 97, 170, 101, 141]),
  refundBattleEntry: d([229, 15, 238, 11, 109, 69, 74, 111]),
} as const;

/** sha256("account:<Name>")[0..8] */
export const ACCOUNT_DISCRIMINATORS = {
  Config: d([155, 12, 170, 224, 30, 250, 204, 130]),
  Player: d([205, 222, 112, 7, 165, 155, 206, 218]),
  Bet: d([147, 23, 35, 59, 15, 75, 155, 32]),
  Battle: d([81, 148, 121, 71, 63, 166, 116, 24]),
  Entry: d([63, 18, 152, 113, 215, 246, 221, 250]),
} as const;

/** sha256("event:<Name>")[0..8] */
export const EVENT_DISCRIMINATORS = {
  BetPlaced: d([88, 88, 145, 226, 126, 206, 32, 0]),
  BetSettled: d([57, 145, 224, 160, 62, 119, 227, 206]),
  BetRefunded: d([32, 234, 173, 102, 106, 4, 2, 203]),
  BattleSettled: d([227, 254, 73, 116, 30, 106, 42, 155]),
} as const;

export const BetStatus = { Open: 1, Won: 2, Lost: 3, Refunded: 4 } as const;
export const BattleStatus = { Open: 1, Settled: 2, Cancelled: 3 } as const;

// ------------------------------------------------------------------ PDAs

const enc = new TextEncoder();
const u64le = (v: bigint) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, v, true);
  return b;
};
const pda = (seeds: Uint8Array[], programId: PublicKey) => PublicKey.findProgramAddressSync(seeds, programId)[0];

export const configPda = (programId = PROGRAM_ID) => pda([enc.encode("config")], programId);
export const vaultPda = (programId = PROGRAM_ID) => pda([enc.encode("vault")], programId);
export const playerPda = (owner: PublicKey, programId = PROGRAM_ID) =>
  pda([enc.encode("player"), owner.toBytes()], programId);
export const betPda = (owner: PublicKey, nonce: bigint, programId = PROGRAM_ID) =>
  pda([enc.encode("bet"), owner.toBytes(), u64le(nonce)], programId);
export const battlePda = (id: bigint, programId = PROGRAM_ID) => pda([enc.encode("battle"), u64le(id)], programId);
export const entryPda = (battle: PublicKey, owner: PublicKey, programId = PROGRAM_ID) =>
  pda([enc.encode("entry"), battle.toBytes(), owner.toBytes()], programId);

// ------------------------------------------------------------------ borsh encoding

class Writer {
  private parts: number[] = [];
  constructor(disc: Uint8Array) {
    this.parts.push(...disc);
  }
  private int(v: bigint, bytes: number, signed: boolean) {
    const bits = BigInt(bytes * 8);
    const min = signed ? -(1n << (bits - 1n)) : 0n;
    const max = signed ? (1n << (bits - 1n)) - 1n : (1n << bits) - 1n;
    if (v < min || v > max) throw new RangeError(`value ${v} out of range for ${signed ? "i" : "u"}${bits}`);
    let x = BigInt.asUintN(bytes * 8, v);
    for (let i = 0; i < bytes; i++) {
      this.parts.push(Number(x & 0xffn));
      x >>= 8n;
    }
    return this;
  }
  u16 = (v: number) => this.int(BigInt(v), 2, false);
  u32 = (v: number) => this.int(BigInt(v), 4, false);
  u64 = (v: bigint) => this.int(v, 8, false);
  i64 = (v: bigint) => this.int(v, 8, true);
  u128 = (v: bigint) => this.int(v, 16, false);
  bool = (v: boolean) => {
    this.parts.push(v ? 1 : 0);
    return this;
  };
  bytes32 = (v: Uint8Array) => {
    if (v.length !== 32) throw new RangeError("expected 32 bytes");
    this.parts.push(...v);
    return this;
  };
  pubkey = (v: PublicKey) => this.bytes32(v.toBytes());
  done = () => Buffer.from(this.parts);
}

class Reader {
  private o = 0;
  private view: DataView;
  private b: Uint8Array;
  constructor(b: Uint8Array) {
    this.b = b;
    this.view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  skip(n: number) {
    this.o += n;
    return this;
  }
  u8() {
    return this.view.getUint8(this.o++);
  }
  u16() {
    const v = this.view.getUint16(this.o, true);
    this.o += 2;
    return v;
  }
  u32() {
    const v = this.view.getUint32(this.o, true);
    this.o += 4;
    return v;
  }
  u64() {
    const v = this.view.getBigUint64(this.o, true);
    this.o += 8;
    return v;
  }
  i64() {
    const v = this.view.getBigInt64(this.o, true);
    this.o += 8;
    return v;
  }
  u128() {
    const lo = this.u64();
    return (this.u64() << 64n) | lo;
  }
  bool() {
    return this.u8() !== 0;
  }
  bytes32() {
    const v = this.b.slice(this.o, this.o + 32);
    this.o += 32;
    return v;
  }
  pubkey() {
    return new PublicKey(this.bytes32());
  }
}

const hasPrefix = (data: Uint8Array, disc: Uint8Array) => data.length >= 8 && disc.every((v, i) => data[i] === v);

// ------------------------------------------------------------------ instruction builders

const w = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: true });
const r = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: false });
const ix = (keys: AccountMeta[], data: Buffer, programId: PublicKey) =>
  new TransactionInstruction({ programId, keys, data });

export type Limits = {
  minStake: bigint;
  maxPayout: bigint;
  minMultBps: number;
  maxMultBps: number;
  settleTimeout: bigint;
};

const writeLimits = (wr: Writer, l: Limits) =>
  wr.u64(l.minStake).u64(l.maxPayout).u32(l.minMultBps).u32(l.maxMultBps).i64(l.settleTimeout);

export function initializeIx(
  a: { admin: PublicKey; usdcMint: PublicKey; quoteSigner: PublicKey; resolver: PublicKey } & Limits,
  programId = PROGRAM_ID,
) {
  const data = writeLimits(new Writer(IX_DISCRIMINATORS.initialize).pubkey(a.quoteSigner).pubkey(a.resolver), a);
  return ix(
    [
      w(a.admin, true),
      w(configPda(programId)),
      r(a.usdcMint),
      w(vaultPda(programId)),
      r(TOKEN_PROGRAM_ID),
      r(SystemProgram.programId),
    ],
    data.done(),
    programId,
  );
}

const adminOnly = (admin: PublicKey, data: Buffer, programId: PublicKey) =>
  ix([r(admin, true), w(configPda(programId))], data, programId);

export const setLimitsIx = (a: { admin: PublicKey } & Limits, programId = PROGRAM_ID) =>
  adminOnly(a.admin, writeLimits(new Writer(IX_DISCRIMINATORS.setLimits), a).done(), programId);

export const setPausedIx = (a: { admin: PublicKey; paused: boolean }, programId = PROGRAM_ID) =>
  adminOnly(a.admin, new Writer(IX_DISCRIMINATORS.setPaused).bool(a.paused).done(), programId);

export const setRolesIx = (
  a: { admin: PublicKey; quoteSigner: PublicKey; resolver: PublicKey },
  programId = PROGRAM_ID,
) =>
  adminOnly(
    a.admin,
    new Writer(IX_DISCRIMINATORS.setRoles).pubkey(a.quoteSigner).pubkey(a.resolver).done(),
    programId,
  );

export function fundBankrollIx(
  a: { admin: PublicKey; adminToken: PublicKey; usdcMint: PublicKey; amount: bigint },
  programId = PROGRAM_ID,
) {
  return ix(
    [
      r(a.admin, true),
      w(configPda(programId)),
      w(a.adminToken),
      w(vaultPda(programId)),
      r(a.usdcMint),
      r(TOKEN_PROGRAM_ID),
    ],
    new Writer(IX_DISCRIMINATORS.fundBankroll).u64(a.amount).done(),
    programId,
  );
}

export function withdrawBankrollIx(
  a: { admin: PublicKey; destination: PublicKey; usdcMint: PublicKey; amount: bigint },
  programId = PROGRAM_ID,
) {
  return ix(
    [
      r(a.admin, true),
      w(configPda(programId)),
      w(a.destination),
      w(vaultPda(programId)),
      r(a.usdcMint),
      r(TOKEN_PROGRAM_ID),
    ],
    new Writer(IX_DISCRIMINATORS.withdrawBankroll).u64(a.amount).done(),
    programId,
  );
}

/** `payer` funds the player account on first use (may equal `owner`). */
export function depositIx(
  a: { payer: PublicKey; owner: PublicKey; ownerToken: PublicKey; usdcMint: PublicKey; amount: bigint },
  programId = PROGRAM_ID,
) {
  return ix(
    [
      w(a.payer, true),
      r(a.owner, true),
      w(configPda(programId)),
      w(playerPda(a.owner, programId)),
      w(a.ownerToken),
      w(vaultPda(programId)),
      r(a.usdcMint),
      r(TOKEN_PROGRAM_ID),
      r(SystemProgram.programId),
    ],
    new Writer(IX_DISCRIMINATORS.deposit).u64(a.amount).done(),
    programId,
  );
}

/** `destination` is any token account of the USDC mint. */
export function withdrawIx(
  a: { owner: PublicKey; destination: PublicKey; usdcMint: PublicKey; amount: bigint },
  programId = PROGRAM_ID,
) {
  return ix(
    [
      r(a.owner, true),
      w(configPda(programId)),
      w(playerPda(a.owner, programId)),
      w(a.destination),
      w(vaultPda(programId)),
      r(a.usdcMint),
      r(TOKEN_PROGRAM_ID),
    ],
    new Writer(IX_DISCRIMINATORS.withdraw).u64(a.amount).done(),
    programId,
  );
}

/** key = PublicKey.default clears the session. */
export function setSessionIx(
  a: { payer: PublicKey; owner: PublicKey; key: PublicKey; expiry: bigint; maxStake: bigint },
  programId = PROGRAM_ID,
) {
  return ix(
    [
      w(a.payer, true),
      r(a.owner, true),
      r(configPda(programId)),
      w(playerPda(a.owner, programId)),
      r(SystemProgram.programId),
    ],
    new Writer(IX_DISCRIMINATORS.setSession).pubkey(a.key).i64(a.expiry).u64(a.maxStake).done(),
    programId,
  );
}

export const revokeSessionIx = (a: { owner: PublicKey }, programId = PROGRAM_ID) =>
  ix(
    [r(a.owner, true), w(playerPda(a.owner, programId))],
    new Writer(IX_DISCRIMINATORS.revokeSession).done(),
    programId,
  );

export type PlaceBetArgs = {
  nonce: bigint;
  /** 32-byte DEX pool address of the traded asset. */
  asset: Uint8Array;
  windowStart: bigint;
  windowLength: number;
  /** 18-decimal fixed point. */
  priceLo: bigint;
  priceHi: bigint;
  stake: bigint;
  multiplierBps: number;
  expiry: bigint;
};

/** Signers: quoteSigner (fee payer, pays bet rent) and authority (owner or its session key). */
export function placeBetIx(
  a: { quoteSigner: PublicKey; authority: PublicKey; owner: PublicKey } & PlaceBetArgs,
  programId = PROGRAM_ID,
) {
  const data = new Writer(IX_DISCRIMINATORS.placeBet)
    .u64(a.nonce)
    .bytes32(a.asset)
    .i64(a.windowStart)
    .u32(a.windowLength)
    .u128(a.priceLo)
    .u128(a.priceHi)
    .u64(a.stake)
    .u32(a.multiplierBps)
    .i64(a.expiry)
    .done();
  return ix(
    [
      w(a.quoteSigner, true),
      r(a.authority, true),
      r(a.owner),
      w(configPda(programId)),
      w(playerPda(a.owner, programId)),
      w(betPda(a.owner, a.nonce, programId)),
      r(SystemProgram.programId),
    ],
    data,
    programId,
  );
}

/** `rentPayer` must be bet.rentPayer (the quote signer that placed it). */
export function settleBetIx(
  a: { resolver: PublicKey; bet: PublicKey; owner: PublicKey; rentPayer: PublicKey; won: boolean },
  programId = PROGRAM_ID,
) {
  return ix(
    [r(a.resolver, true), w(a.bet), w(a.rentPayer), w(playerPda(a.owner, programId)), w(configPda(programId))],
    new Writer(IX_DISCRIMINATORS.settleBet).bool(a.won).done(),
    programId,
  );
}

export function reclaimStakeIx(
  a: { owner: PublicKey; bet: PublicKey; rentPayer: PublicKey },
  programId = PROGRAM_ID,
) {
  return ix(
    [r(a.owner, true), w(a.bet), w(a.rentPayer), w(playerPda(a.owner, programId)), w(configPda(programId))],
    new Writer(IX_DISCRIMINATORS.reclaimStake).done(),
    programId,
  );
}

/** `id` must be config.nextBattleId. */
export function createBattleIx(
  a: {
    admin: PublicKey;
    id: bigint;
    entryFee: bigint;
    startTime: bigint;
    endTime: bigint;
    maxPlayers: number;
    rakeBps: number;
  },
  programId = PROGRAM_ID,
) {
  return ix(
    [w(a.admin, true), w(configPda(programId)), w(battlePda(a.id, programId)), r(SystemProgram.programId)],
    new Writer(IX_DISCRIMINATORS.createBattle)
      .u64(a.entryFee)
      .i64(a.startTime)
      .i64(a.endTime)
      .u16(a.maxPlayers)
      .u16(a.rakeBps)
      .done(),
    programId,
  );
}

export function joinBattleIx(a: { payer: PublicKey; owner: PublicKey; battle: PublicKey }, programId = PROGRAM_ID) {
  return ix(
    [
      w(a.payer, true),
      r(a.owner, true),
      w(configPda(programId)),
      w(a.battle),
      w(playerPda(a.owner, programId)),
      w(entryPda(a.battle, a.owner, programId)),
      r(SystemProgram.programId),
    ],
    new Writer(IX_DISCRIMINATORS.joinBattle).done(),
    programId,
  );
}

export function settleBattleIx(
  a: { resolver: PublicKey; battle: PublicKey; winner: PublicKey },
  programId = PROGRAM_ID,
) {
  return ix(
    [
      r(a.resolver, true),
      w(configPda(programId)),
      w(a.battle),
      w(playerPda(a.winner, programId)),
      r(entryPda(a.battle, a.winner, programId)),
    ],
    new Writer(IX_DISCRIMINATORS.settleBattle).done(),
    programId,
  );
}

export const cancelBattleIx = (a: { admin: PublicKey; battle: PublicKey }, programId = PROGRAM_ID) =>
  ix(
    [r(a.admin, true), r(configPda(programId)), w(a.battle)],
    new Writer(IX_DISCRIMINATORS.cancelBattle).done(),
    programId,
  );

export function refundBattleEntryIx(a: { owner: PublicKey; battle: PublicKey }, programId = PROGRAM_ID) {
  return ix(
    [
      w(a.owner, true),
      w(configPda(programId)),
      w(a.battle),
      w(playerPda(a.owner, programId)),
      w(entryPda(a.battle, a.owner, programId)),
    ],
    new Writer(IX_DISCRIMINATORS.refundBattleEntry).done(),
    programId,
  );
}

// ------------------------------------------------------------------ account decoders

export type ConfigAccount = {
  admin: PublicKey;
  quoteSigner: PublicKey;
  resolver: PublicKey;
  usdcMint: PublicKey;
  vault: PublicKey;
  bankroll: bigint;
  totalPlayerBalance: bigint;
  totalOpenPayout: bigint;
  totalBattlePot: bigint;
  minStake: bigint;
  maxPayout: bigint;
  minMultiplierBps: number;
  maxMultiplierBps: number;
  settleTimeout: bigint;
  paused: boolean;
  nextBattleId: bigint;
  bump: number;
  vaultBump: number;
};

export type PlayerAccount = {
  owner: PublicKey;
  balance: bigint;
  sessionKey: PublicKey;
  sessionExpiry: bigint;
  sessionMaxStake: bigint;
  bump: number;
};

export type BetAccount = {
  owner: PublicKey;
  asset: Uint8Array;
  windowStart: bigint;
  windowEnd: bigint;
  priceLo: bigint;
  priceHi: bigint;
  stake: bigint;
  payout: bigint;
  multiplierBps: number;
  status: number;
  settleTimeout: bigint;
  rentPayer: PublicKey;
  nonce: bigint;
  bump: number;
};

export type BattleAccount = {
  id: bigint;
  entryFee: bigint;
  startTime: bigint;
  endTime: bigint;
  pot: bigint;
  maxPlayers: number;
  playerCount: number;
  rakeBps: number;
  status: number;
  winner: PublicKey;
  bump: number;
};

const account = (data: Uint8Array, name: keyof typeof ACCOUNT_DISCRIMINATORS) => {
  if (!hasPrefix(data, ACCOUNT_DISCRIMINATORS[name])) throw new Error(`not a ${name} account`);
  return new Reader(data).skip(8);
};

export function decodeConfig(data: Uint8Array): ConfigAccount {
  const rd = account(data, "Config");
  return {
    admin: rd.pubkey(),
    quoteSigner: rd.pubkey(),
    resolver: rd.pubkey(),
    usdcMint: rd.pubkey(),
    vault: rd.pubkey(),
    bankroll: rd.u64(),
    totalPlayerBalance: rd.u64(),
    totalOpenPayout: rd.u64(),
    totalBattlePot: rd.u64(),
    minStake: rd.u64(),
    maxPayout: rd.u64(),
    minMultiplierBps: rd.u32(),
    maxMultiplierBps: rd.u32(),
    settleTimeout: rd.i64(),
    paused: rd.bool(),
    nextBattleId: rd.u64(),
    bump: rd.u8(),
    vaultBump: rd.u8(),
  };
}

export function decodePlayer(data: Uint8Array): PlayerAccount {
  const rd = account(data, "Player");
  return {
    owner: rd.pubkey(),
    balance: rd.u64(),
    sessionKey: rd.pubkey(),
    sessionExpiry: rd.i64(),
    sessionMaxStake: rd.u64(),
    bump: rd.u8(),
  };
}

export function decodeBet(data: Uint8Array): BetAccount {
  const rd = account(data, "Bet");
  return {
    owner: rd.pubkey(),
    asset: rd.bytes32(),
    windowStart: rd.i64(),
    windowEnd: rd.i64(),
    priceLo: rd.u128(),
    priceHi: rd.u128(),
    stake: rd.u64(),
    payout: rd.u64(),
    multiplierBps: rd.u32(),
    status: rd.u8(),
    settleTimeout: rd.i64(),
    rentPayer: rd.pubkey(),
    nonce: rd.u64(),
    bump: rd.u8(),
  };
}

export function decodeBattle(data: Uint8Array): BattleAccount {
  const rd = account(data, "Battle");
  return {
    id: rd.u64(),
    entryFee: rd.u64(),
    startTime: rd.i64(),
    endTime: rd.i64(),
    pot: rd.u64(),
    maxPlayers: rd.u16(),
    playerCount: rd.u16(),
    rakeBps: rd.u16(),
    status: rd.u8(),
    winner: rd.pubkey(),
    bump: rd.u8(),
  };
}

// ------------------------------------------------------------------ events

export type ClickyEvent =
  | {
      name: "BetPlaced";
      bet: PublicKey;
      owner: PublicKey;
      asset: Uint8Array;
      windowStart: bigint;
      windowEnd: bigint;
      priceLo: bigint;
      priceHi: bigint;
      stake: bigint;
      payout: bigint;
      multiplierBps: number;
      nonce: bigint;
    }
  | { name: "BetSettled"; bet: PublicKey; owner: PublicKey; won: boolean; paidOut: bigint }
  | { name: "BetRefunded"; bet: PublicKey; owner: PublicKey; stake: bigint }
  | { name: "BattleSettled"; battle: PublicKey; id: bigint; winner: PublicKey; prize: bigint; rake: bigint };

/** Decodes one event payload (discriminator + borsh body). Returns null for unknown events. */
export function decodeEvent(data: Uint8Array): ClickyEvent | null {
  const rd = new Reader(data).skip(8);
  if (hasPrefix(data, EVENT_DISCRIMINATORS.BetPlaced)) {
    return {
      name: "BetPlaced",
      bet: rd.pubkey(),
      owner: rd.pubkey(),
      asset: rd.bytes32(),
      windowStart: rd.i64(),
      windowEnd: rd.i64(),
      priceLo: rd.u128(),
      priceHi: rd.u128(),
      stake: rd.u64(),
      payout: rd.u64(),
      multiplierBps: rd.u32(),
      nonce: rd.u64(),
    };
  }
  if (hasPrefix(data, EVENT_DISCRIMINATORS.BetSettled)) {
    return { name: "BetSettled", bet: rd.pubkey(), owner: rd.pubkey(), won: rd.bool(), paidOut: rd.u64() };
  }
  if (hasPrefix(data, EVENT_DISCRIMINATORS.BetRefunded)) {
    return { name: "BetRefunded", bet: rd.pubkey(), owner: rd.pubkey(), stake: rd.u64() };
  }
  if (hasPrefix(data, EVENT_DISCRIMINATORS.BattleSettled)) {
    return {
      name: "BattleSettled",
      battle: rd.pubkey(),
      id: rd.u64(),
      winner: rd.pubkey(),
      prize: rd.u64(),
      rake: rd.u64(),
    };
  }
  return null;
}

const PROGRAM_DATA = "Program data: ";

/**
 * Extracts clicky events from transaction log lines ("Program data: <base64>").
 * shortcut: does not track the invoke stack, so another program's identically-prefixed event could
 * match; fine while clicky is never CPI'd alongside programs emitting these discriminators.
 */
export function parseEventsFromLogs(logs: readonly string[]): ClickyEvent[] {
  const out: ClickyEvent[] = [];
  for (const line of logs) {
    if (!line.startsWith(PROGRAM_DATA)) continue;
    const ev = decodeEvent(Buffer.from(line.slice(PROGRAM_DATA.length), "base64"));
    if (ev) out.push(ev);
  }
  return out;
}
