import { useModal } from "connectkit";
import { createPublicClient, http } from "viem";
import { useAccount, useChainId, useDisconnect, useSwitchChain } from "wagmi";
import { getWalletClient as wagmiGetWalletClient } from "wagmi/actions";
import { ARC_CHAIN_ID, ARC_RPC_URL, arcTestnet } from "./config";
import { wagmiConfig } from "./wagmi";

export const publicClient = createPublicClient({
  chain: arcTestnet,
  transport: http(ARC_RPC_URL),
});

export async function getWalletClient() {
  return await wagmiGetWalletClient(wagmiConfig, { chainId: ARC_CHAIN_ID });
}

export function useWallet() {
  const { address, isConnecting, isConnected } = useAccount();
  const chainId = useChainId();
  const { disconnect } = useDisconnect();
  const { switchChainAsync, error: switchError } = useSwitchChain();
  const { setOpen } = useModal();

  const connect = async () => {
    setOpen(true);
    return address ?? null;
  };

  const switchToArc = async () => {
    try {
      await switchChainAsync({ chainId: ARC_CHAIN_ID });
      return true;
    } catch {
      return false;
    }
  };

  return {
    address: isConnected && address ? address : null,
    chainId: isConnected ? chainId : null,
    connecting: isConnecting,
    hasProvider: true,
    error: switchError?.message ?? null,
    isArc: isConnected && chainId === ARC_CHAIN_ID,
    connect,
    disconnect: () => disconnect(),
    switchToArc,
    openWalletModal: () => setOpen(true),
  };
}
