import { useState } from "react";
import { LEADERBOARD, ME, fmtSigned } from "../data";
import { Avatar } from "../components/Avatar";
import { Chevron, Medal, Share } from "../components/icons";
import "./pages.css";

const PERIODS = ["Day", "Week", "Month", "All time"];

export default function Leaderboard() {
  const [tab, setTab] = useState<"Rankings" | "Highlights">("Rankings");
  const [period, setPeriod] = useState("Week");
  const [open, setOpen] = useState(false);

  return (
    <div className="page-bg">
      <div className="page">
        <h1 className="page-title">Leaderboard</h1>
        <div className="lb-controls">
          <div className="tabs">
            {(["Rankings", "Highlights"] as const).map((t) => (
              <button key={t} className={`tab${tab === t ? " active" : ""}`} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>
          <div style={{ position: "relative" }}>
            <button className="tabs period" onClick={() => setOpen((o) => !o)}>
              {period} <Chevron size={10} up={open} />
            </button>
            {open && (
              <div className="popover period-menu">
                {PERIODS.map((p) => (
                  <button key={p} className={`menu-item${p === period ? " active" : ""}`} onClick={() => (setPeriod(p), setOpen(false))}>
                    {p}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {tab === "Rankings" ? (
          <ol className="lb-list">
            {LEADERBOARD.map((u, i) => (
              <li key={u.handle} className={`lb-row${i < 3 ? " card top" : ""}`}>
                <span className="lb-rank">{i < 3 ? <Medal rank={i + 1} /> : i + 1}</span>
                <Avatar user={u} size={44} />
                <span className="lb-user">
                  <b>{u.name}</b>
                  <span className="muted">@{u.handle}</span>
                </span>
                <b className="lb-pnl">{fmtSigned(u.pnl!)}</b>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted empty">No highlights this {period.toLowerCase()} yet.</p>
        )}

        <div className="my-rank">
          <Avatar user={ME} size={40} />
          <span className="lb-user">
            <span className="muted">Your rank</span>
            <b>#1000+</b>
          </span>
          <b>$0</b>
          <button className="share-btn" aria-label="Share rank">
            <Share />
          </button>
        </div>
      </div>
    </div>
  );
}
