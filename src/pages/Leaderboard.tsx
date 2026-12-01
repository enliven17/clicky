import { useState } from "react";
import { LEADERBOARD, ME, fmtSigned } from "../data";
import { Avatar } from "../components/Avatar";
import { AsciiHead, Empty } from "../components/Ascii";
import { play } from "../audio";
import "./leaderboard.css";

const PERIODS = ["Day", "Week", "Month", "All"] as const;

export default function Leaderboard() {
  const [tab, setTab] = useState<"Rankings" | "Highlights">("Rankings");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>("Week");
  const top = LEADERBOARD.slice(0, 3);

  return (
    <div className="page-bg">
      <div className="page">
        <AsciiHead title="Leaderboard" tag={`rankings / ${period.toLowerCase()}`}>
          <div className="lb-controls">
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
        </AsciiHead>

        {tab === "Highlights" ? (
          <div className="card">
            <Empty title={`No highlights this ${period.toLowerCase()}`} hint="Big wins and streaks will be listed here." />
          </div>
        ) : (
          <>
            <div className="top3">
              {top.map((u, i) => (
                <div key={u.handle} className="card top-card">
                  <span className="mono faint">#{i + 1}</span>
                  <Avatar user={u} size={44} />
                  <div className="who">
                    <b>{u.name}</b>
                    <span className="muted small">@{u.handle}</span>
                  </div>
                  <span className="mono up top-pnl">{fmtSigned(u.pnl!)}</span>
                </div>
              ))}
            </div>

            <div className="card table-card">
              <table className="table">
                <thead>
                  <tr>
                    <th className="col-rank">Rank</th>
                    <th>Trader</th>
                    <th className="num">PnL</th>
                  </tr>
                </thead>
                <tbody>
                  {LEADERBOARD.map((u, i) => (
                    <tr key={u.handle}>
                      <td className="mono faint col-rank">{String(i + 1).padStart(2, "0")}</td>
                      <td>
                        <span className="cell-user">
                          <Avatar user={u} size={28} />
                          <span>{u.name}</span>
                          <span className="faint small">@{u.handle}</span>
                        </span>
                      </td>
                      <td className="mono num up">{fmtSigned(u.pnl!)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="me-row">
                    <td className="mono col-rank">1000+</td>
                    <td>
                      <span className="cell-user">
                        <Avatar user={ME} size={28} />
                        <span>{ME.name}</span>
                        <span className="badge">you</span>
                      </span>
                    </td>
                    <td className="mono num">$0.00</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
