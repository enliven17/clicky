import { query } from "./_generated/server";
import { ARC_TESTNET_CHAIN_ID, ARC_TESTNET_RPC, ARC_TESTNET_USDC } from "./lib/abi";

export const getPublicConfig = query({
  args: {},
  handler: async () => {
    return {
      chainId: ARC_TESTNET_CHAIN_ID,
      rpcUrl: process.env.ARC_TESTNET_RPC_URL ?? ARC_TESTNET_RPC,
      usdcAddress: ARC_TESTNET_USDC,
      tapVaultAddress: process.env.TAP_VAULT_ADDRESS ?? "",
      battlePoolAddress: process.env.BATTLE_POOL_ADDRESS ?? "",
    };
  },
});
