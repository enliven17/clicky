import { useEffect, useSyncExternalStore } from "react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { USDC_MINT, connection } from "./chain/config";
import { configPda, decodeConfig, decodePlayer, playerPda } from "./chain/program";
import { NO_SESSION, USDC, sessionInfo, type SessionInfo } from "./chain/session";
import { useWallet } from "./chain/wallet";

export type VaultSnapshot = {
  vaultBalance: number; // USDC held in the clicky program for this player
  walletUsdc: number;
  walletSol: number;
  bankroll: number;
  session: SessionInfo;
  loading: boolean;
};

let snap: VaultSnapshot = { vaultBalance: 0, walletUsdc: 0, walletSol: 0, bankroll: 0, session: NO_SESSION, loading: false };

const subs = new Set<() => void>();
let lastFetchedAddr: string | null = null;

function emit(next: Partial<VaultSnapshot>) {
  snap = { ...snap, ...next };
  subs.forEach((f) => f());
}

export const getBalance = () => snap.vaultBalance;

export function optimisticBalanceDelta(delta: number) {
  emit({ vaultBalance: Math.max(0, Math.round((snap.vaultBalance + delta) * 100) / 100) });
}

export async function refreshVaultState(address: string | null) {
  if (!address) {
    emit({ vaultBalance: 0, walletUsdc: 0, walletSol: 0, bankroll: 0, session: NO_SESSION, loading: false });
    return;
  }
  emit({ loading: true });
  try {
    const owner = new PublicKey(address);
    const [playerInfo, configInfo, ata, lamports] = await Promise.all([
      connection.getAccountInfo(playerPda(owner)),
      connection.getAccountInfo(configPda()),
      connection.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC_MINT, owner)).catch(() => null),
      connection.getBalance(owner),
    ]);
    const player = playerInfo ? decodePlayer(playerInfo.data) : null;
    emit({
      vaultBalance: player ? Number(player.balance) / USDC : 0,
      walletUsdc: ata?.value.uiAmount ?? 0,
      walletSol: lamports / LAMPORTS_PER_SOL,
      bankroll: configInfo ? Number(decodeConfig(configInfo.data).bankroll) / USDC : 0,
      session: sessionInfo(address, player),
      loading: false,
    });
  } catch (err) {
    console.error("vault refresh failed:", err);
    emit({ loading: false });
  }
}

export function useVaultState() {
  const { address } = useWallet();
  const state = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => snap,
  );

  useEffect(() => {
    if (address !== lastFetchedAddr) {
      lastFetchedAddr = address;
      void refreshVaultState(address);
    }
  }, [address]);

  return {
    ...state,
    refresh: () => refreshVaultState(address),
  };
}

export const useBalance = () => useVaultState().vaultBalance;
