import { useState } from "react";
import { ASSETS, BATTLES } from "../data";
import { AssetIcon } from "../components/Avatar";
import { Calendar, Clock, Pin, Plus, Shuffle, UserSmall } from "../components/icons";
import "./pages.css";

const FILTERS = ["All", "Live", "Upcoming", "Mine"] as const;

export default function Battles() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const list = BATTLES.filter((b) =>
    filter === "All" ? true : filter === "Live" ? b.status === "live" : filter === "Upcoming" ? b.status === "upcoming" : false,
  );

  return (
    <div className="page-bg">
      <div className="page">
        <div className="title-row">
          <h1 className="page-title">Battles</h1>
          <button className="round-btn" aria-label="Create battle">
            <Plus />
          </button>
        </div>
        <div className="tabs" style={{ marginBottom: 36 }}>
          {FILTERS.map((f) => (
            <button key={f} className={`tab wide${filter === f ? " active" : ""}`} onClick={() => setFilter(f)}>
              {f}
              {f === "Mine" && <span className="tab-count">0</span>}
            </button>
          ))}
        </div>

        <div className="stack">
          {list.map((b) => (
            <article key={b.title} className="card battle">
              <header className="battle-head">
                <span className="meta">
                  <UserSmall size={13} />
                  {b.players ? `${b.players} players` : `${b.interested} interested`}
                </span>
                <span className="battle-badges">
                  {b.status === "waiting" && <span className="badge">Waiting</span>}
                  {b.startsIn && <span className="badge">Starts in {b.startsIn}</span>}
                  {b.host && <span className="badge outline">Host</span>}
                  <Pin className="pin" />
                </span>
              </header>
              <div className="battle-title">
                <span className="battle-thumb" />
                {b.title}
              </div>
              <footer className="meta battle-foot">
                <span className="meta">
                  <Clock /> 3 min battles
                </span>
                {b.date && (
                  <span className="meta">
                    <Calendar /> {b.date}
                  </span>
                )}
                <Shuffle className="rose" />
                {b.assets.map((id) => (
                  <span key={id} className="asset-tag">
                    <AssetIcon asset={ASSETS.find((a) => a.id === id)!} size={16} />
                    {id}
                  </span>
                ))}
              </footer>
            </article>
          ))}
          {list.length === 0 && <p className="muted empty">No battles here yet.</p>}
        </div>
      </div>
    </div>
  );
}
