import {
  createWalletClient,
  http,
  parseEther,
  parseGwei,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { TAP_VAULT_ABI } from "./abi";
import { ARC_CHAIN_ID, ARC_RPC_URL, arcTestnet, getAddresses } from "./config";
import { getWalletClient, publicClient } from "./wallet";

export type SessionInfo = {
  localAddress: Address | null;
  onChainKey: Address | null;
  expiry: number;
  maxStakeUsdc: number;
  gasUsdc: number;
  active: boolean;
};

export type SignedQuote = {
  player: string;
  assetId: string;
  windowStart: string;
  windowLength: number;
  priceLo: string;
  priceHi: string;
  stake: string;
  multiplierBps: number;
  expiry: string;
  nonce: string;
};

function storageKey(player: Address, vault: Address) {
  return `clicky.sk.${ARC_CHAIN_ID}.${vault.toLowerCase()}.${player.toLowerCase()}`;
}

export function getOrCreateSessionKey(player: Address): { privateKey: Hex; address: Address } | null {
  const { tapVault } = getAddresses();
  if (!tapVault) return null;
  const key = storageKey(player, tapVault);
  let pk = localStorage.getItem(key) as Hex | null;
  if (!pk || !pk.startsWith("0x") || pk.length !== 66) {
    pk = generatePrivateKey();
    localStorage.setItem(key, pk);
  }
  const account = privateKeyToAccount(pk);
  return { privateKey: pk, address: account.address };
}

export async function readSessionInfo(player: Address): Promise<SessionInfo> {
  const { tapVault } = getAddresses();
  if (!tapVault) {
    return { localAddress: null, onChainKey: null, expiry: 0, maxStakeUsdc: 0, gasUsdc: 0, active: false };
  }
  const local = getOrCreateSessionKey(player);
  const [onChain, gasBal] = await Promise.all([
    publicClient.readContract({
      address: tapVault,
      abi: TAP_VAULT_ABI,
      functionName: "sessions",
      args: [player],
    }),
    local ? publicClient.getBalance({ address: local.address }) : Promise.resolve(0n),
  ]);

  const onChainKey = onChain[0];
  const expiry = Number(onChain[1]);
  const maxStakeUsdc = Number(onChain[2]) / 1e6;
  const gasUsdc = Number(gasBal) / 1e18;
  const nowSec = Math.floor(Date.now() / 1000);
  const active =
    Boolean(local) &&
    onChainKey.toLowerCase() === local!.address.toLowerCase() &&
    expiry > nowSec + 30 &&
    gasUsdc >= 0.002;

  return {
    localAddress: local?.address ?? null,
    onChainKey,
    expiry,
    maxStakeUsdc,
    gasUsdc,
    active,
  };
}

/**
 * One-time session setup: tops up 0.05 native USDC for Arc gas (if needed)
 * and registers the ephemeral session key on TapVault with expiry + maxStakePerBet.
 */
export async function enableOneClickSession(
  player: Address,
  maxStakeUsdc = 50,
  durationHours = 24,
): Promise<SessionInfo> {
  const { tapVault } = getAddresses();
  if (!tapVault) throw new Error("TapVault address not configured");
  const local = getOrCreateSessionKey(player);
  if (!local) throw new Error("Failed to create local session key");

  const walletClient = await getWalletClient();
  const gasBal = await publicClient.getBalance({ address: local.address });
  if (gasBal < parseEther("0.02")) {
    const fundHash = await walletClient.sendTransaction({
      account: player,
      to: local.address,
      value: parseEther("0.05"),
      chain: arcTestnet,
    });
    await publicClient.waitForTransactionReceipt({ hash: fundHash });
  }

  const expiry = BigInt(Math.floor(Date.now() / 1000) + durationHours * 3600);
  const maxStakeRaw = BigInt(Math.round(maxStakeUsdc * 1e6));
  const hash = await walletClient.writeContract({
    account: player,
    address: tapVault,
    abi: TAP_VAULT_ABI,
    functionName: "setSession",
    args: [local.address, expiry, maxStakeRaw],
    chain: arcTestnet,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return await readSessionInfo(player);
}

export async function revokeOneClickSession(player: Address): Promise<void> {
  const { tapVault } = getAddresses();
  if (!tapVault) return;
  const walletClient = await getWalletClient();
  const hash = await walletClient.writeContract({
    account: player,
    address: tapVault,
    abi: TAP_VAULT_ABI,
    functionName: "revokeSession",
    args: [],
    chain: arcTestnet,
  });
  await publicClient.waitForTransactionReceipt({ hash });

  // Sweep remaining gas back to player if enough to cover transfer fee
  const local = getOrCreateSessionKey(player);
  if (local) {
    try {
      const bal = await publicClient.getBalance({ address: local.address });
      const gasCost = 21_000n * parseGwei("25");
      if (bal > gasCost + parseEther("0.002")) {
        const skClient = createWalletClient({
          account: privateKeyToAccount(local.privateKey),
          chain: arcTestnet,
          transport: http(ARC_RPC_URL),
        });
        await skClient.sendTransaction({
          to: player,
          value: bal - gasCost,
          gas: 21_000n,
          maxFeePerGas: parseGwei("25"),
          maxPriorityFeePerGas: parseGwei("2"),
        });
      }
    } catch {
      /* sweep is best-effort */
    }
  }
}

// Serialized nonce queue so rapid-fire taps never collide
let txQueue: Promise<unknown> = Promise.resolve();
let nextLocalNonce: { addr: string; nonce: number } | null = null;

export function placeBetWithSession(
  player: Address,
  quote: SignedQuote,
  signature: Hex,
): Promise<Hex> {
  const job = async (): Promise<Hex> => {
    const { tapVault } = getAddresses();
    if (!tapVault) throw new Error("TapVault address not configured");
    const local = getOrCreateSessionKey(player);
    if (!local) throw new Error("Session key missing");

    const account = privateKeyToAccount(local.privateKey);
    const skClient = createWalletClient({
      account,
      chain: arcTestnet,
      transport: http(ARC_RPC_URL),
    });

    const chainNonce = await publicClient.getTransactionCount({
      address: account.address,
      blockTag: "pending",
    });
    const useNonce =
      nextLocalNonce && nextLocalNonce.addr === account.address && nextLocalNonce.nonce >= chainNonce
        ? nextLocalNonce.nonce
        : chainNonce;

    try {
      const hash = await skClient.writeContract({
        address: tapVault,
        abi: TAP_VAULT_ABI,
        functionName: "placeBet",
        args: [
          {
            player: quote.player as Address,
            assetId: quote.assetId as Hex,
            windowStart: BigInt(quote.windowStart),
            windowLength: quote.windowLength,
            priceLo: BigInt(quote.priceLo),
            priceHi: BigInt(quote.priceHi),
            stake: BigInt(quote.stake),
            multiplierBps: quote.multiplierBps,
            expiry: BigInt(quote.expiry),
            nonce: BigInt(quote.nonce),
          },
          signature,
        ],
        nonce: useNonce,
        maxFeePerGas: parseGwei("25"),
        maxPriorityFeePerGas: parseGwei("2"),
      });
      nextLocalNonce = { addr: account.address, nonce: useNonce + 1 };
      return hash;
    } catch (err) {
      nextLocalNonce = null;
      throw err;
    }
  };

  const result = txQueue.then(job, job);
  txQueue = result.catch(() => {});
  return result;
}
