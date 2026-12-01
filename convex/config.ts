import { query } from "./_generated/server";

export const getPublicConfig = query({
  args: {},
  handler: async () => ({
    cluster: "devnet" as const,
    rpcUrl: process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com",
    programId: process.env.CLICKY_PROGRAM_ID ?? "",
    usdcMint: process.env.USDC_MINT ?? "",
  }),
});
