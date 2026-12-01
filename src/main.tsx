import { Buffer } from "buffer";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import "./index.css";
import { unlockAudio } from "./audio";
import { SolanaProvider } from "./chain/wallet";
import { useAssets } from "./market";
import Sidebar from "./components/Sidebar";
import SplashScreen from "./components/SplashScreen";
import Trade from "./pages/Trade";
import Battles from "./pages/Battles";
import Leaderboard from "./pages/Leaderboard";
import Profile from "./pages/Profile";

// some Solana libraries still reach for the Node global
globalThis.Buffer ??= Buffer;

const rawConvexUrl = (import.meta.env.VITE_CONVEX_URL as string | undefined) ?? "";
const convexUrl = rawConvexUrl.replace(/^\uFEFF/, "").trim();
const convex = convexUrl ? new ConvexReactClient(convexUrl) : null;

function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  const assets = useAssets();

  // browsers block audio until the first user gesture
  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    return () => window.removeEventListener("pointerdown", unlockAudio);
  }, []);

  if (!assets) return <SplashScreen status="Loading Solana markets from CoinGecko…" />;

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
    <SolanaProvider>{convex ? <ConvexProvider client={convex}>{tree}</ConvexProvider> : tree}</SolanaProvider>
  </StrictMode>,
);
