import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useWallet } from "../chain/wallet";
import { fmtSigned, fmtUsd, userFromAddress } from "../data";
import { Avatar } from "../components/Avatar";
import { play } from "../audio";
import "./pages.css";

const PERIODS = ["Day", "Week", "Month", "All"] as const;

export default function Leaderboard() {
  const wallet = useWallet();
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>("Week");
  const rowsRaw = useQuery(api.bets.getLeaderboard, { period });
  const marketsRaw = useQuery(api.bets.getMarketActivity);
  const rowsLoading = rowsRaw === undefined;
  const rows = rowsRaw ?? [];
  const markets = marketsRaw ?? [];

  const top = rows.slice(0, 3);
  const totalPnl = rows.reduce((a, u) => a + Math.max(0, u.pnl), 0);
  const myIndex = wallet.address ? rows.findIndex((r) => r.player === wallet.address) : -1;
  const myRow = myIndex >= 0 ? rows[myIndex] : null;
  const meUser = wallet.address ? userFromAddress(wallet.address) : null;

  return (
    <div className="page-bg">
      <div className="page">
        <section className="panel head-panel">
          <div>
            <div className="chip-head">
              <span className="chip-no">03</span> On-chain Rankings
            </div>
          </div>
          <div className="head-side">
            <dl className="kv-list">
              <dt>Period</dt>
              <dd>{period}</dd>
              <dt>Traders ranked</dt>
              <dd>{rows.length}</dd>
              <dt>Winning PnL</dt>
              <dd>{fmtSigned(totalPnl)}</dd>
              <dt>Your rank</dt>
              <dd>{myIndex >= 0 ? `#${myIndex + 1}` : "—"}</dd>
            </dl>
          </div>
          <h1 className="page-title">Leaderboard</h1>
          <div className="head-side" style={{ justifyContent: "flex-end" }}>
            <div className="tabs">
              {PERIODS.map((p) => (
                <button key={p} className={`tab${period === p ? " active" : ""}`} onClick={() => (setPeriod(p), play("tap"))}>
                  {p}
                </button>
              ))}
            </div>
          </div>
        </section>

        {rowsLoading ? (
          <>
            <div className="row podium" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <section key={i} className={`panel${i === 0 ? " red" : ""}`}>
                  <div className="list-bar">
                    <span className={`skel${i === 0 ? " on-red" : ""}`} style={{ width: 112, height: 14 }} />
                    <span className={`skel${i === 0 ? " on-red" : ""}`} style={{ width: 32, height: 32, borderRadius: 4 }} />
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <span className={`skel${i === 0 ? " on-red" : ""}`} style={{ width: "65%", height: 48 }} />
                    <span className={`skel${i === 0 ? " on-red" : ""}`} style={{ width: 136, height: 13 }} />
                  </div>
                </section>
              ))}
            </div>
            <section className="panel" aria-busy="true">
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Trader</th>
                      <th className="num">Trades</th>
                      <th className="num">PnL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[0, 1, 2, 3, 4].map((i) => (
                      <tr key={i}>
                        <td className="rank"><span className="skel" style={{ width: 22, height: 14 }} /></td>
                        <td>
                          <span className="who">
                            <span className="skel" style={{ width: 28, height: 28, borderRadius: 4 }} />
                            <span className="skel" style={{ width: 120, height: 14 }} />
                          </span>
                        </td>
                        <td className="num"><span className="skel skel-inline" style={{ width: 32, height: 14 }} /></td>
                        <td className="num"><span className="skel skel-inline" style={{ width: 64, height: 14 }} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : rows.length === 0 ? (
          <section className="panel">
            <p className="empty-note">No settled on-chain bets for this {period.toLowerCase()} yet.</p>
          </section>
        ) : (
          <>
            <div className="row podium">
              {top.map((r, i) => {
                const u = userFromAddress(r.player);
                return (
                  <section key={r.player} className={`panel${i === 0 ? " red" : ""}`}>
                    <div className="list-bar">
                      <span className="label">
                        0{i + 1} · {i === 0 ? "Top trader" : `Rank ${i + 1}`}
                      </span>
                      <Avatar user={u} size={32} />
                    </div>
                    <div>
                      <div className="big-num">{fmtSigned(r.pnl)}</div>
                      <div className="label" style={{ marginTop: 10 }}>
                        {u.name} · {r.trades} trades
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>

            <section className="panel">
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Trader</th>
                      <th className="num">Trades</th>
                      <th className="num">PnL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const u = userFromAddress(r.player);
                      return (
                        <tr key={r.player}>
                          <td className="rank">{String(i + 1).padStart(2, "0")}</td>
                          <td>
                            <span className="who">
                              <Avatar user={u} size={28} />
                              <span className="who-text">
                                {u.name}
                                <small>{r.wins}/{r.trades} wins</small>
                              </span>
                            </span>
                          </td>
                          <td className="num">{r.trades}</td>
                          <td className="num">{fmtSigned(r.pnl)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {meUser && (
                    <tfoot>
                      <tr>
                        <td className="rank">{myIndex >= 0 ? String(myIndex + 1).padStart(2, "0") : "—"}</td>
                        <td>
                          <span className="who">
                            <Avatar user={meUser} size={28} />
                            <span className="who-text">
                              {meUser.name}
                              <small>You</small>
                            </span>
                          </span>
                        </td>
                        <td className="num">{myRow?.trades ?? 0}</td>
                        <td className="num">{fmtSigned(myRow?.pnl ?? 0)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          </>
        )}

        {markets.length > 0 && (
          <section className="panel">
            <div className="chip-head" style={{ marginBottom: 12 }}>
              <span className="chip-no">{String(Math.min(markets.length, 10)).padStart(2, "0")}</span> Top markets (24h)
            </div>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Market</th>
                    <th className="num">Bets</th>
                    <th className="num">Volume</th>
                  </tr>
                </thead>
                <tbody>
                  {markets.slice(0, 10).map((m, i) => (
                    <tr key={m.pool}>
                      <td className="rank">{String(i + 1).padStart(2, "0")}</td>
                      <td className="mono">{m.symbol}</td>
                      <td className="num">{m.bets}</td>
                      <td className="num">{fmtUsd(m.volume)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
