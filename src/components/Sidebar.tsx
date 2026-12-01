import { NavLink } from "react-router-dom";
import { BattleIcon, Chevron, GearIcon, LeaderboardIcon, Logo, MusicIcon, ProfileIcon, TradeIcon } from "./icons";

const LINKS = [
  { to: "/trade", label: "Trade", Icon: TradeIcon },
  { to: "/battles", label: "Battle", Icon: BattleIcon },
  { to: "/leaderboard", label: "Leaderboard", Icon: LeaderboardIcon },
  { to: "/profile", label: "Profile", Icon: ProfileIcon },
];

type Props = { collapsed: boolean; onToggle: () => void };

export default function Sidebar({ collapsed, onToggle }: Props) {
  return (
    <nav aria-label="Main navigation" className={`sidebar${collapsed ? " collapsed" : ""}`}>
      <div className="sidebar-logo">
        <Logo />
        <span className="logo-text">binary</span>
      </div>
      <div className="sidebar-nav">
        {LINKS.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} aria-label={`Navigate to ${label}`} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            <Icon />
            <span className="nav-label">{label}</span>
          </NavLink>
        ))}
      </div>
      <div className="sidebar-foot">
        <button aria-label="Settings">
          <GearIcon />
        </button>
        <button aria-label="Music">
          <MusicIcon />
        </button>
      </div>
      <button className="collapse-btn" aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} onClick={onToggle}>
        <Chevron size={12} style={{ transform: `rotate(${collapsed ? -90 : 90}deg)` }} />
      </button>
    </nav>
  );
}
