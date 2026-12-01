import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import "./index.css";
import Sidebar from "./components/Sidebar";
import Trade from "./pages/Trade";
import Battles from "./pages/Battles";
import Leaderboard from "./pages/Leaderboard";
import Profile from "./pages/Profile";

function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className="app" style={{ "--nav-w": collapsed ? "88px" : "256px" } as React.CSSProperties}>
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
