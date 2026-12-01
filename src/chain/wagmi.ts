import { QueryClient } from "@tanstack/react-query";
import { getDefaultConfig } from "connectkit";
import { createConfig, http } from "wagmi";
import { ARC_RPC_URL, arcTestnet } from "./config";

const cleanEnv = (v: unknown) => (typeof v === "string" ? v.replace(/^\uFEFF/, "").trim() : "");

export const wagmiConfig = createConfig(
  getDefaultConfig({
    appName: "clicky",
    appDescription: "Tap the grid. Ride the line. Five-second windows, paid in USDC, built on Arc.",
    appUrl: "https://clicky-beta.vercel.app",
    appIcon: "https://clicky-beta.vercel.app/apple-touch-icon.png",
    walletConnectProjectId: cleanEnv(import.meta.env.VITE_WALLETCONNECT_PROJECT_ID),
    chains: [arcTestnet],
    transports: {
      [arcTestnet.id]: http(ARC_RPC_URL),
    },
  }),
);

export const queryClient = new QueryClient();
