import { useEffect, useState } from "react";
import { BATTLES, LEADERBOARD, TRADERS, type Battle } from "../data";
import { Avatar } from "../components/Avatar";
import { AsciiHead, Empty } from "../components/Ascii";
import { Plus } from "../components/icons";
import { play } from "../audio";
import "./leaderboard.css";
import "./battles.css";

const FILTERS = ["All", "Live", "Upcoming", "Mine"] as const;
const PEOPLE = [...LEADERBOARD, ...TRADERS];
const person = (handle: string) => PEOPLE.find((p) => p.handle === handle) ?? { name: handle, handle };

function useCountdown(sec = 0) {
  const [left, setLeft] = useState(sec);
  useEffect(() => {
    const id = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, []);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(left / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
}

function Status({ s }: { s: Battle["status"] }) {
  if (s === "live")
    return (
      <span className="badge live">
        <span className="dot-live" /> live
      </span>
    );
  return <span className="badge">{s}</span>;
}

function Featured({ b }: { b: Battle }) {
  const left = useCountdown(b.startsInSec);
  const [a, c] = [person(b.roster[0]), person(b.roster[1])];
  return (
    <section className="card featured">
      <div className="featured-main">
        <span className="ascii-rule">// main event</span>
        <h2>{b.title}</h2>
        <dl className="kv">
          <div>
            <dt>Starts in</dt>
            <dd className="mono">{left}</dd>
          </div>
          <div>
            <dt>Prize pool</dt>
            <dd className="mono">${b.prize}</dd>
          </div>
          <div>
            <dt>Interested</dt>
            <dd className="mono">{b.players}</dd>
          </div>
          <div>
            <dt>Markets</dt>
            <dd className="mono">{b.assets.join(" / ")}</dd>
          </div>
        </dl>
        <div className="featured-actions">
          <button className="btn-primary" onClick={() => play("bet")}>
            Remind me
          </button>
          <span className="faint small">{b.date} · 3 min rounds</span>
        </div>
      </div>
      <div className="versus" aria-hidden>
        <div className="vs-side">
          <Avatar user={a} size={72} />
          <span className="small">{a.name}</span>
        </div>
        <pre className="ascii-art vs">{"──┐   ┌──\n  [ vs ]\n──┘   └──"}</pre>
        <div className="vs-side">
          <Avatar user={c} size={72} />
          <span className="small">{c.name}</span>
        </div>
      </div>
    </section>
  );
}

export default function Battles() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [featured, ...others] = BATTLES;
  const list = others.filter((b) =>
    filter === "All" ? true : filter === "Live" ? b.status === "live" : filter === "Upcoming" ? b.status !== "live" : !!b.mine,
  );

  return (
    <div className="page-bg">
      <div className="page">
        <AsciiHead title="Battles" tag="head-to-head / 3 min rounds">
          <button className="btn-primary" onClick={() => play("slideOn")}>
            <Plus size={14} /> New battle
          </button>
        </AsciiHead>

        <Featured b={featured} />

        <div className="list-bar">
          <div className="tabs">
            {FILTERS.map((f) => (
              <button key={f} className={`tab${filter === f ? " active" : ""}`} onClick={() => (setFilter(f), play("tap"))}>
                {f}
              </button>
            ))}
          </div>
          <span className="faint small mono">{list.length} battles</span>
        </div>

        <div className="card table-card">
          {list.length === 0 ? (
            <Empty title="Nothing here yet" hint="Battles you join will show up under Mine." />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Battle</th>
                  <th>Status</th>
                  <th>Players</th>
                  <th>Markets</th>
                  <th className="num">Prize</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <span className="battle-name">
                        <b>{b.title}</b>
                        <span className="faint small">{b.date ?? "Starts when full"}</span>
                      </span>
                    </td>
                    <td>
                      <Status s={b.status} />
                    </td>
                    <td>
                      <span className="players">
                        <span className="avatar-stack">
                          {b.roster.slice(0, 3).map((h) => (
                            <Avatar key={h} user={person(h)} size={22} />
                          ))}
                        </span>
                        <span className="mono small muted">
                          {b.players}/{b.maxPlayers}
                        </span>
                      </span>
                    </td>
                    <td className="mono small muted">{b.assets.join(" / ")}</td>
                    <td className="mono num">{b.prize ? `$${b.prize}` : "—"}</td>
                    <td className="num">
                      <button className="btn" onClick={() => play("bet")}>
                        {b.status === "live" ? "Watch" : b.status === "waiting" ? "Join" : "Remind"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
