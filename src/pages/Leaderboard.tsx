import { useState } from "react";
import { LEADERBOARD, ME, fmtSigned } from "../data";
import { Avatar } from "../components/Avatar";
import { play } from "../audio";
import "./pages.css";

const PERIODS = ["Day", "Week", "Month", "All"] as const;

export default function Leaderboard() {
  const [tab, setTab] = useState<"Rankings" | "Highlights">("Rankings");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>("Week");
  const top = LEADERBOARD.slice(0, 3);
  const volume = LEADERBOARD.reduce((a, u) => a + Math.max(0, u.pnl ?? 0), 0);

  return (
    <div className="page-bg">
      <div className="page">
        <section className="panel head-panel">
          <div>
            <div className="chip-head">
              <span className="chip-no">03</span> Rankings
            </div>
          </div>
          <div className="head-side">
            <dl className="kv-list">
              <dt>Period</dt>
              <dd>{period}</dd>
              <dt>Traders ranked</dt>
              <dd>{LEADERBOARD.length}</dd>
              <dt>Total PnL</dt>
              <dd>{fmtSigned(volume)}</dd>
              <dt>Your rank</dt>
              <dd>#1000+</dd>
            </dl>
          </div>
          <h1 className="page-title">Leaderboard</h1>
          <div className="head-side" style={{ justifyContent: "flex-end" }}>
            <div className="tabs">
              {(["Rankings", "Highlights"] as const).map((t) => (
                <button key={t} className={`tab${tab === t ? " active" : ""}`} onClick={() => (setTab(t), play("tap"))}>
                  {t}
                </button>
              ))}
            </div>
            <div className="tabs">
              {PERIODS.map((p) => (
                <button key={p} className={`tab${period === p ? " active" : ""}`} onClick={() => (setPeriod(p), play("tap"))}>
                  {p}
                </button>
              ))}
            </div>
          </div>
        </section>

        {tab === "Highlights" ? (
          <section className="panel">
            <p className="empty-note">No highlights this {period.toLowerCase()} yet.</p>
          </section>
        ) : (
          <>
            <div className="row podium">
              {top.map((u, i) => (
                <section key={u.handle} className={`panel${i === 0 ? " red" : ""}`}>
                  <div className="list-bar">
                    <span className="label">0{i + 1} · {i === 0 ? "Top trader" : `Rank ${i + 1}`}</span>
                    <Avatar user={u} size={32} />
                  </div>
                  <div>
                    <div className="big-num">{fmtSigned(u.pnl!)}</div>
                    <div className="label" style={{ marginTop: 10 }}>
                      {u.name} · @{u.handle}
                    </div>
                  </div>
                </section>
              ))}
            </div>

            <section className="panel">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Trader</th>
                    <th className="num">PnL</th>
                  </tr>
                </thead>
                <tbody>
                  {LEADERBOARD.map((u, i) => (
                    <tr key={u.handle}>
                      <td className="rank">{String(i + 1).padStart(2, "0")}</td>
                      <td>
                        <span className="who">
                          <Avatar user={u} size={28} />
                          <span className="who-text">
                            {u.name}
                            <small>@{u.handle}</small>
                          </span>
                        </span>
                      </td>
                      <td className="num">{fmtSigned(u.pnl!)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="rank">1000+</td>
                    <td>
                      <span className="who">
                        <Avatar user={ME} size={28} />
                        <span className="who-text">
                          {ME.name}
                          <small>You</small>
                        </span>
                      </span>
                    </td>
                    <td className="num">$0.00</td>
                  </tr>
                </tfoot>
              </table>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
