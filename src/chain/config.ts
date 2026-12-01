import { defineChain, type Address } from "viem";

const cleanEnv = (v: unknown) => (typeof v === "string" ? v.replace(/^\uFEFF/, "").trim() : "");

export const ARC_CHAIN_ID = 5042002;
export const ARC_RPC_URL = cleanEnv(import.meta.env.VITE_ARC_RPC_URL) || "https://rpc.testnet.arc.io";
export const ARC_EXPLORER_URL = "https://explorer.testnet.arc.io";
export const ARC_FAUCET_URL = "https://faucet.circle.com";
export const ARC_USDC_ADDRESS = "0x3600000000000000000000000000000000000000" as const;

export const arcTestnet = defineChain({
  id: ARC_CHAIN_ID,
  name: "Arc Testnet",
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: {
    default: { http: [ARC_RPC_URL] },
  },
  blockExplorers: {
    default: { name: "Arc Explorer", url: ARC_EXPLORER_URL },
  },
  testnet: true,
});

export type ChainAddresses = {
  tapVault: Address | "";
  battlePool: Address | "";
  usdc: Address;
};

let runtimeAddresses: ChainAddresses = {
  tapVault: cleanEnv(import.meta.env.VITE_TAP_VAULT_ADDRESS) as Address | "",
  battlePool: cleanEnv(import.meta.env.VITE_BATTLE_POOL_ADDRESS) as Address | "",
  usdc: ARC_USDC_ADDRESS,
};

export function setRuntimeAddresses(next: Partial<ChainAddresses>) {
  runtimeAddresses = {
    tapVault: next.tapVault || runtimeAddresses.tapVault,
    battlePool: next.battlePool || runtimeAddresses.battlePool,
    usdc: next.usdc || runtimeAddresses.usdc,
  };
}

export function getAddresses(): ChainAddresses {
  return runtimeAddresses;
}

export const shortAddr = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
