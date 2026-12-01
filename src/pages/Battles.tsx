import { useEffect, useState } from "react";
import { BATTLES, type Battle } from "../data";
import { play } from "../audio";
import "./pages.css";

const FILTERS = ["All", "Live", "Upcoming", "Mine"] as const;

/** Counts down from `hours` (demo start time). */
function useCountdown(hours: number) {
  const [left, setLeft] = useState(hours * 3600);
  useEffect(() => {
    const id = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, []);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(left / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
}

function Status({ b }: { b: Battle }) {
  return <span className={`status${b.status === "live" ? " live" : ""}`}>{b.status}</span>;
}

export default function Battles() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const featured = BATTLES.find((b) => b.status === "upcoming") ?? BATTLES[0];
  const countdown = useCountdown(parseInt(featured.startsIn ?? "0", 10) || 23);
  const list = BATTLES.filter((b) =>
    filter === "All" ? true : filter === "Live" ? b.status === "live" : filter === "Upcoming" ? b.status !== "live" : false,
  );

  return (
    <div className="page-bg">
      <div className="page">
        <section className="panel head-panel">
          <div className="chip-head">
            <span className="chip-no">02</span> Head-to-head
          </div>
          <div className="head-side">
            <dl className="kv-list">
              <dt>Round length</dt>
              <dd>3 min</dd>
              <dt>Open battles</dt>
              <dd>{BATTLES.length}</dd>
              <dt>Markets</dt>
              <dd>BTC / ETH / ???</dd>
            </dl>
          </div>
          <h1 className="page-title">Battles</h1>
          <div className="head-side" style={{ justifyContent: "flex-end" }}>
            <button className="red-tile" onClick={() => play("slideOn")}>
              <span>+</span>
              <span>New battle</span>
            </button>
          </div>
        </section>

        <section className="panel red event">
          <div className="event-left">
            <span className="label">Main event · {featured.title}</span>
            <div>
              <div className="big-num">{countdown}</div>
              <div className="event-meta" style={{ marginTop: 14 }}>
                <span>Starts {featured.date ?? "soon"}</span>
                <span>{featured.interested ?? 0} interested</span>
                <span>{featured.assets.join(" / ")}</span>
              </div>
            </div>
            <div className="event-actions">
              <button className="btn-light" onClick={() => play("bet")}>
                Remind me
              </button>
              {featured.host && <span className="label">You are hosting</span>}
            </div>
          </div>
          <div className="event-right" aria-hidden>
            <div className="event-rings">
              {[90, 190, 300, 420, 560].map((d) => (
                <i key={d} style={{ width: d, height: d }} />
              ))}
            </div>
            <span className="label">3 min rounds</span>
            <span className="label" style={{ alignSelf: "flex-end" }}>
              Winner takes the pot
            </span>
          </div>
        </section>

        <section className="panel">
          <div className="list-bar" style={{ marginBottom: 12 }}>
            <div className="chip-head">
              <span className="chip-no">{String(list.length).padStart(2, "0")}</span> All battles
            </div>
            <div className="tabs">
              {FILTERS.map((f) => (
                <button key={f} className={`tab${filter === f ? " active" : ""}`} onClick={() => (setFilter(f), play("tap"))}>
                  {f}
                </button>
              ))}
            </div>
          </div>
          {list.length === 0 ? (
            <p className="empty-note">Battles you join will show up here.</p>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Battle</th>
                  <th>Status</th>
                  <th>Players</th>
                  <th>Markets</th>
                  <th>Starts</th>
                  <th className="num" />
                </tr>
              </thead>
              <tbody>
                {list.map((b) => (
                  <tr key={b.title}>
                    <td>
                      <span className="who-text">
                        {b.title}
                        <small>{b.host ? "Hosted by you" : "Open to everyone"}</small>
                      </span>
                    </td>
                    <td>
                      <Status b={b} />
                    </td>
                    <td className="mono">{b.players ?? `${b.interested ?? 0} interested`}</td>
                    <td className="mono">{b.assets.join(" / ")}</td>
                    <td className="mono">{b.startsIn ? `in ${b.startsIn}` : "when full"}</td>
                    <td className="num">
                      <button className="btn-line" onClick={() => play("bet")}>
                        {b.status === "waiting" ? "Join" : b.status === "live" ? "Watch" : "Remind"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
