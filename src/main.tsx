import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { ConvexProvider, ConvexReactClient, useQuery } from "convex/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { ConnectKitProvider } from "connectkit";
import { WagmiProvider } from "wagmi";
import "./index.css";
import { api } from "../convex/_generated/api";
import { unlockAudio } from "./audio";
import { setRuntimeAddresses } from "./chain/config";
import { queryClient, wagmiConfig } from "./chain/wagmi";
import { useWallet } from "./chain/wallet";
import { ASSETS } from "./data";
import { usePriceFeeds } from "./price";
import { refreshVaultState } from "./store";
import Sidebar from "./components/Sidebar";
import SplashScreen from "./components/SplashScreen";
import Trade from "./pages/Trade";
import Battles from "./pages/Battles";
import Leaderboard from "./pages/Leaderboard";
import Profile from "./pages/Profile";

const rawConvexUrl = (import.meta.env.VITE_CONVEX_URL as string | undefined) ?? "";
const convexUrl = rawConvexUrl.replace(/^\uFEFF/, "").trim();
const convex = convexUrl ? new ConvexReactClient(convexUrl) : null;

function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  const { ready, status } = usePriceFeeds(ASSETS);
  const { address } = useWallet();
  const cfg = useQuery(api.config.getPublicConfig);

  useEffect(() => {
    if (cfg && (cfg.tapVaultAddress || cfg.battlePoolAddress)) {
      setRuntimeAddresses({
        tapVault: cfg.tapVaultAddress as `0x${string}` | "",
        battlePool: cfg.battlePoolAddress as `0x${string}` | "",
      });
      if (address) void refreshVaultState(address);
    }
  }, [cfg, address]);

  // browsers block audio until the first user gesture
  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    return () => window.removeEventListener("pointerdown", unlockAudio);
  }, []);

  if (!ready || cfg === undefined) {
    return (
      <SplashScreen
        status={
          !ready
            ? status === "reconnecting"
              ? "Reconnecting live market feeds…"
              : "Connecting live ETH / BTC / SOL prices…"
            : "Loading Arc Testnet configuration…"
        }
      />
    );
  }

  return (
    <div className="app" style={{ "--nav-w": collapsed ? "64px" : "172px" } as React.CSSProperties}>
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}

const tree = (
  <BrowserRouter>
    <Routes>
      <Route element={<Layout />}>
        <Route path="/trade" element={<Trade />} />
        <Route path="/battles" element={<Battles />} />
        <Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/trade" replace />} />
      </Route>
    </Routes>
  </BrowserRouter>
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <ConnectKitProvider
          theme="minimal"
          mode="light"
          customTheme={{
            "--ck-accent-color": "#ff5a1f",
            "--ck-accent-text-color": "#ffffff",
            "--ck-border-radius": "8px",
            "--ck-font-family": '"Inter Tight", "Inter", system-ui, sans-serif',
          }}
        >
          {convex ? <ConvexProvider client={convex}>{tree}</ConvexProvider> : tree}
        </ConnectKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
