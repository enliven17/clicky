import { StrictMode, useEffect, useState } from "react";
import { unlockAudio } from "./audio";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import "./index.css";
import "./base.css";
import Sidebar from "./components/Sidebar";
import Trade from "./pages/Trade";
import Battles from "./pages/Battles";
import Leaderboard from "./pages/Leaderboard";
import Profile from "./pages/Profile";

function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  // browsers block audio until the first user gesture
  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    return () => window.removeEventListener("pointerdown", unlockAudio);
  }, []);
  return (
    <div className="app" style={{ "--nav-w": collapsed ? "76px" : "244px" } as React.CSSProperties}>
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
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
  </StrictMode>,
);
