import { useEffect, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { ERC20_ABI, TAP_VAULT_ABI } from "./chain/abi";
import { getAddresses } from "./chain/config";
import { readSessionInfo, type SessionInfo } from "./chain/session";
import { publicClient, useWallet } from "./chain/wallet";

export type VaultSnapshot = {
  vaultBalance: number;
  walletUsdc: number;
  bankroll: number;
  session: SessionInfo;
  loading: boolean;
};

const EMPTY_SESSION: SessionInfo = {
  localAddress: null,
  onChainKey: null,
  expiry: 0,
  maxStakeUsdc: 0,
  gasUsdc: 0,
  active: false,
};

let snap: VaultSnapshot = {
  vaultBalance: 0,
  walletUsdc: 0,
  bankroll: 0,
  session: EMPTY_SESSION,
  loading: false,
};

const subs = new Set<() => void>();
let lastFetchedAddr: Address | null = null;

function emit(next: Partial<VaultSnapshot>) {
  snap = { ...snap, ...next };
  subs.forEach((f) => f());
}

export const getBalance = () => snap.vaultBalance;

export function optimisticBalanceDelta(delta: number) {
  emit({ vaultBalance: Math.max(0, Math.round((snap.vaultBalance + delta) * 100) / 100) });
}

export async function refreshVaultState(address: Address | null) {
  const { tapVault, usdc } = getAddresses();
  if (!address || !tapVault) {
    emit({ vaultBalance: 0, walletUsdc: 0, bankroll: 0, session: EMPTY_SESSION, loading: false });
    return;
  }
  emit({ loading: true });
  try {
    const [vBal, wBal, bankroll, session] = await Promise.all([
      publicClient.readContract({
        address: tapVault,
        abi: TAP_VAULT_ABI,
        functionName: "balanceOf",
        args: [address],
      }),
      publicClient.readContract({
        address: usdc,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [address],
      }),
      publicClient.readContract({
        address: tapVault,
        abi: TAP_VAULT_ABI,
        functionName: "bankroll",
      }),
      readSessionInfo(address),
    ]);
    emit({
      vaultBalance: Number(vBal) / 1e6,
      walletUsdc: Number(wBal) / 1e6,
      bankroll: Number(bankroll) / 1e6,
      session,
      loading: false,
    });
  } catch {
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
