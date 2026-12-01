import { useState } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink } from "react-router-dom";
import { play, toggleMusic, useSound } from "../audio";
import { fmtUsd } from "../data";
import { useBalance } from "../store";
import { Logo } from "./Logo";
import Settings from "./Settings";
import { GearIcon, MusicIcon } from "./icons";
import "./dock.css";

const APP_LINKS = [
  { to: "/trade", label: "Trade" },
  { to: "/battles", label: "Battles" },
  { to: "/leaderboard", label: "Leaderboard" },
  { to: "/profile", label: "Profile" },
];

/** Floating bottom navigation used inside the app. */
export function AppDock() {
  const [settings, setSettings] = useState(false);
  const sound = useSound();
  const balance = useBalance();

  return (
    <nav className="dock" aria-label="Main navigation">
      <Link to="/" className="dock-brand" aria-label="One More Tap home">
        <Logo size={24} />
      </Link>
      <div className="dock-links">
        {APP_LINKS.map(({ to, label }) => (
          <NavLink key={to} to={to} onClick={() => play("tap")} className={({ isActive }) => `dock-link${isActive ? " active" : ""}`}>
            {label}
          </NavLink>
        ))}
      </div>
      <div className="dock-tools">
        <button className={`dock-icon${sound.playing ? " on" : ""}`} aria-label={sound.playing ? "Pause music" : "Play music"} onClick={toggleMusic}>
          <MusicIcon size={16} />
        </button>
        <button className="dock-icon" aria-label="Settings" onClick={() => (setSettings(true), play("slideOn"))}>
          <GearIcon size={16} />
        </button>
        <span className="dock-balance mono">{fmtUsd(balance)}</span>
      </div>
      {settings && createPortal(<Settings onClose={() => (setSettings(false), play("slideOff"))} />, document.body)}
    </nav>
  );
}

/** Same dock shape on the landing page: section links + launch button. */
export function SiteDock() {
  return (
    <nav className="dock" aria-label="Site navigation">
      <Link to="/" className="dock-brand" aria-label="One More Tap home">
        <Logo size={24} />
      </Link>
      <div className="dock-links">
        <a className="dock-link" href="#how">
          How it works
        </a>
        <a className="dock-link" href="#battles">
          Battles
        </a>
        <a className="dock-link" href="#numbers">
          Numbers
        </a>
        <a className="dock-link" href="#arc">
          Built on Arc
        </a>
      </div>
      <Link to="/trade" className="plus-btn" onClick={() => play("tap")}>
        <span className="plus-sq" aria-hidden>
          +
        </span>
        <span className="plus-label">Launch app</span>
      </Link>
    </nav>
  );
}
