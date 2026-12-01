import { useState } from "react";
import { createPortal } from "react-dom";
import { NavLink } from "react-router-dom";
import { play, toggleMusic, useSound } from "../audio";
import Settings from "./Settings";
import { ArclawMark, ArclawWordmark } from "./Brand";
import { Chevron, GearIcon, MusicIcon } from "./icons";

/** Dot-matrix icon: each "#" in the 7x7 pattern is one dot. */
export function DotIcon({ rows, size = 26 }: { rows: string[]; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 7 7" aria-hidden>
      {rows.flatMap((r, y) => [...r].map((c, x) => (c === "#" ? <circle key={`${x}-${y}`} cx={x + 0.5} cy={y + 0.5} r={0.28} fill="currentColor" /> : null)))}
    </svg>
  );
}

const ICONS = {
  trade: [".......", "......#", ".....#.", "#...#..", ".#.#...", "..#....", "......."],
  battle: ["#.....#", ".#...#.", "..#.#..", "...#...", "..#.#..", ".#...#.", "#.....#"],
  leaderboard: ["...#...", "...#...", "...#.#.", ".#.#.#.", ".#.#.#.", ".#.#.#.", "#######"],
  profile: ["..###..", ".#...#.", ".#...#.", "..###..", ".......", ".#####.", "#.....#"],
};

const LINKS = [
  { to: "/trade", label: "Trade", icon: ICONS.trade },
  { to: "/battles", label: "Battle", icon: ICONS.battle },
  { to: "/leaderboard", label: "Leaderboard", icon: ICONS.leaderboard },
  { to: "/profile", label: "Profile", icon: ICONS.profile },
];

type Props = { collapsed: boolean; onToggle: () => void };

export default function Sidebar({ collapsed, onToggle }: Props) {
  const [settings, setSettings] = useState(false);
  const sound = useSound();
  return (
    <nav aria-label="Main navigation" className={`sidebar${collapsed ? " collapsed" : ""}`}>
      <div className="sidebar-logo">
        <ArclawMark size={30} />
        <span className="logo-text">
          <ArclawWordmark size={26} />
        </span>
      </div>
      <div className="sidebar-nav">
        {LINKS.map(({ to, label, icon }) => (
          <NavLink key={to} to={to} onClick={() => play("tap")} aria-label={`Navigate to ${label}`} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            <DotIcon rows={icon} />
            <span className="nav-label">{label}</span>
          </NavLink>
        ))}
      </div>
      <div className="sidebar-foot">
        <button aria-label="Settings" onClick={() => (setSettings(true), play("slideOn"))}>
          <GearIcon />
        </button>
        <button aria-label={sound.playing ? "Pause music" : "Play music"} className={sound.playing ? "rose" : undefined} onClick={toggleMusic}>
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
