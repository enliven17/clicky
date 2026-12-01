import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { unlockAudio } from "./audio";
import "./index.css";
import "./base.css";
import { AppDock } from "./components/Dock";
import Landing from "./landing/Landing";
import Trade from "./pages/Trade";
import Battles from "./pages/Battles";
import Leaderboard from "./pages/Leaderboard";
import Profile from "./pages/Profile";

function AppLayout() {
  // browsers block audio until the first user gesture
  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    return () => window.removeEventListener("pointerdown", unlockAudio);
  }, []);
  return (
    <div className="app">
      <main className="main">
        <Outlet />
      </main>
      <AppDock />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route element={<AppLayout />}>
          <Route path="/trade" element={<Trade />} />
          <Route path="/battles" element={<Battles />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/profile" element={<Profile />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
