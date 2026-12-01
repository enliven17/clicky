import { useSyncExternalStore } from "react";
import {
  createPublicClient,
  createWalletClient,
  custom,
  getAddress,
  http,
  type Address,
  type EIP1193Provider,
} from "viem";
import { ARC_CHAIN_ID, ARC_EXPLORER_URL, ARC_RPC_URL, arcTestnet } from "./config";

export const publicClient = createPublicClient({
  chain: arcTestnet,
  transport: http(ARC_RPC_URL),
});

export type WalletState = {
  address: Address | null;
  chainId: number | null;
  connecting: boolean;
  hasProvider: boolean;
  error: string | null;
};

let activeProvider: EIP1193Provider | null = null;
const subs = new Set<() => void>();

function detectProvider(): EIP1193Provider | null {
  if (activeProvider) return activeProvider;
  const w = window as unknown as { ethereum?: EIP1193Provider };
  return w.ethereum ?? null;
}

let state: WalletState = {
  address: null,
  chainId: null,
  connecting: false,
  hasProvider: typeof window !== "undefined" && Boolean(detectProvider()),
  error: null,
};

function emit(patch: Partial<WalletState>) {
  state = { ...state, ...patch };
  subs.forEach((fn) => fn());
}

function attachProviderListeners(provider: EIP1193Provider) {
  const p = provider as EIP1193Provider & {
    on?: (event: string, listener: (...args: unknown[]) => void) => void;
  };
  p.on?.("accountsChanged", (accounts: unknown) => {
    const list = Array.isArray(accounts) ? (accounts as string[]) : [];
    emit({ address: list[0] ? getAddress(list[0]) : null });
  });
  p.on?.("chainChanged", (hexId: unknown) => {
    const id = typeof hexId === "string" ? parseInt(hexId, 16) : Number(hexId);
    emit({ chainId: Number.isFinite(id) ? id : null });
  });
}

// EIP-6963 discovery + silent session restore (no popups)
if (typeof window !== "undefined") {
  window.addEventListener("eip6963:announceProvider", ((e: CustomEvent<{ provider: EIP1193Provider }>) => {
    if (!activeProvider && e.detail?.provider) {
      activeProvider = e.detail.provider;
      attachProviderListeners(activeProvider);
      emit({ hasProvider: true });
    }
  }) as EventListener);
  window.dispatchEvent(new Event("eip6963:requestProvider"));

  const initial = detectProvider();
  if (initial) {
    activeProvider = initial;
    attachProviderListeners(initial);
    Promise.all([
      initial.request({ method: "eth_accounts" }) as Promise<string[]>,
      initial.request({ method: "eth_chainId" }) as Promise<string>,
    ])
      .then(([accounts, hexChain]) => {
        emit({
          hasProvider: true,
          address: accounts?.[0] ? getAddress(accounts[0]) : null,
          chainId: hexChain ? parseInt(hexChain, 16) : null,
        });
      })
      .catch(() => {});
  }
}

export async function switchToArc(): Promise<boolean> {
  const provider = detectProvider();
  if (!provider) return false;
  const hexChainId = "0x" + ARC_CHAIN_ID.toString(16);
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: hexChainId }],
    });
    emit({ chainId: ARC_CHAIN_ID, error: null });
    return true;
  } catch (err: unknown) {
    const code = (err as { code?: number })?.code;
    if (code === 4902) {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: hexChainId,
            chainName: "Arc Testnet",
            nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
            rpcUrls: [ARC_RPC_URL],
            blockExplorerUrls: [ARC_EXPLORER_URL],
          },
        ],
      });
      emit({ chainId: ARC_CHAIN_ID, error: null });
      return true;
    }
    emit({ error: (err as Error)?.message ?? "Failed to switch to Arc Testnet" });
    return false;
  }
}

export async function connectWallet(): Promise<Address | null> {
  const provider = detectProvider();
  if (!provider) {
    emit({ error: "No wallet detected. Open in MetaMask or install an EVM wallet." });
    return null;
  }
  emit({ connecting: true, error: null });
  try {
    const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
    const hexChain = (await provider.request({ method: "eth_chainId" })) as string;
    const address = accounts?.[0] ? getAddress(accounts[0]) : null;
    const chainId = hexChain ? parseInt(hexChain, 16) : null;
    emit({ address, chainId, connecting: false, hasProvider: true });
    if (address && chainId !== ARC_CHAIN_ID) {
      await switchToArc();
    }
    return address;
  } catch (err: unknown) {
    emit({ connecting: false, error: (err as Error)?.message ?? "Wallet connection cancelled" });
    return null;
  }
}

export function disconnectWallet() {
  emit({ address: null, error: null });
}

export function getWalletClient() {
  const provider = detectProvider();
  if (!provider || !state.address) throw new Error("Wallet not connected");
  return createWalletClient({
    account: state.address,
    chain: arcTestnet,
    transport: custom(provider),
  });
}

export function useWallet() {
  const s = useSyncExternalStore(
    (fn) => (subs.add(fn), () => subs.delete(fn)),
    () => state,
  );
  return {
    ...s,
    isArc: s.chainId === ARC_CHAIN_ID,
    connect: connectWallet,
    disconnect: disconnectWallet,
    switchToArc,
  };
}
