import { useState } from "react";
import { createPortal } from "react-dom";
import { NavLink } from "react-router-dom";
import { play, toggleMusic, useSound } from "../audio";
import Settings from "./Settings";
import { BattleIcon, Chevron, GearIcon, LeaderboardIcon, MusicIcon, ProfileIcon, TradeIcon } from "./icons";

const LINKS = [
  { to: "/trade", label: "Trade", Icon: TradeIcon },
  { to: "/battles", label: "Battle", Icon: BattleIcon },
  { to: "/leaderboard", label: "Leaderboard", Icon: LeaderboardIcon },
  { to: "/profile", label: "Profile", Icon: ProfileIcon },
];

type Props = { collapsed: boolean; onToggle: () => void };

export default function Sidebar({ collapsed, onToggle }: Props) {
  const [settings, setSettings] = useState(false);
  const sound = useSound();
  return (
    <nav aria-label="Main navigation" className={`sidebar${collapsed ? " collapsed" : ""}`}>
      <div className="sidebar-logo">
        <img src="/brand/logo-mark.png" alt="" width={28} height={28} />
        <span className="logo-text">one more tap</span>
      </div>
      <div className="sidebar-nav">
        {LINKS.map(({ to, label, Icon }, i) => {
          const key = `0${i + 1}`;
          return (
          <NavLink key={to} to={to} onClick={() => play("tap")} aria-label={`Navigate to ${label}`} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            <Icon />
            <span className="nav-label">{label}</span>
            <span className="nav-key">{key}</span>
          </NavLink>
          );
        })}
      </div>
      <div className="sidebar-foot">
        <button aria-label="Settings" onClick={() => (setSettings(true), play("slideOn"))}>
          <GearIcon />
        </button>
        <button aria-label={sound.playing ? "Pause music" : "Play music"} className={sound.playing ? "on" : undefined} onClick={toggleMusic}>
          <MusicIcon />
        </button>
      </div>
      <button className="collapse-btn" aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} onClick={onToggle}>
        <Chevron size={12} style={{ transform: `rotate(${collapsed ? -90 : 90}deg)` }} />
      </button>
      {settings && createPortal(<Settings onClose={() => (setSettings(false), play("slideOff"))} />, document.body)}
    </nav>
  );
}
