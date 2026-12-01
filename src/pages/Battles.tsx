import { useEffect, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../convex/_generated/api";
import { play } from "../audio";
import { shortAddr } from "../chain/config";
import { joinBattle, refundBattle } from "../chain/session";
import { useWallet } from "../chain/wallet";
import { fmtUsd } from "../data";
import { useVaultState } from "../store";
import AddFunds from "../components/AddFunds";
import "./pages.css";

const FILTERS = ["All", "Live", "Upcoming", "Mine"] as const;

const errText = (e: unknown, fallback: string) =>
  (e instanceof ConvexError ? String(e.data) : (e as Error)?.message)?.slice(0, 120) || fallback;

function formatCountdown(targetSec: number, nowSec: number) {
  const left = Math.max(0, targetSec - nowSec);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(left / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
}

export default function Battles() {
  const wallet = useWallet();
  const vault = useVaultState();
  const battlesRaw = useQuery(api.battles.listBattles);
  const battlesLoading = battlesRaw === undefined;
  const battles = battlesRaw ?? [];
  const registerBattleJoined = useAction(api.battleActions.registerBattleJoined);
  const registerBattleRefunded = useAction(api.battleActions.registerBattleRefunded);

  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [fundsOpen, setFundsOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  const enriched = battles.map((b) => {
    const uiStatus =
      b.status === "settled"
        ? "settled"
        : b.status === "cancelled"
          ? "cancelled"
          : nowSec >= b.startTime && nowSec < b.endTime
            ? "live"
            : nowSec < b.startTime
              ? "upcoming"
              : "ended";
    return { ...b, uiStatus };
  });

  const list = enriched.filter((b) => {
    if (filter === "All") return true;
    if (filter === "Live") return b.uiStatus === "live";
    if (filter === "Upcoming") return b.uiStatus === "upcoming";
    return Boolean(wallet.address && b.entrants.includes(wallet.address));
  });

  // listBattles is newest-first; feature the live round, else the soonest upcoming one
  const featured =
    enriched.find((b) => b.uiStatus === "live") ??
    enriched.filter((b) => b.uiStatus === "upcoming").at(-1) ??
    enriched[0];
  const featuredJoined = Boolean(featured && wallet.address && featured.entrants.includes(wallet.address));

  const handleJoin = async (battleId: number, entryFee: number) => {
    const owner = wallet.publicKey;
    if (!owner || !wallet.address) return wallet.openWalletModal();
    if (vault.vaultBalance < entryFee) {
      setNotice(`Entry is ${fmtUsd(entryFee)} from your clicky balance. Deposit USDC first.`);
      return setFundsOpen(true);
    }
    setBusyId(`join-${battleId}`);
    setNotice(null);
    try {
      await joinBattle(wallet.send, owner, battleId);
      await registerBattleJoined({ battleId, owner: wallet.address });
      await vault.refresh();
      play("win");
      setNotice(`Joined Battle #${battleId}! Prize is paid into your clicky balance.`);
    } catch (e) {
      play("decline");
      setNotice(errText(e, "Join failed"));
    } finally {
      setBusyId(null);
    }
  };

  const handleRefund = async (battleId: number) => {
    const owner = wallet.publicKey;
    if (!owner) return;
    setBusyId(`refund-${battleId}`);
    try {
      await refundBattle(wallet.send, owner, battleId);
      await registerBattleRefunded({ battleId, owner: owner.toBase58() }).catch(() => {});
      await vault.refresh();
      play("select");
      setNotice(`Battle #${battleId} entry fee returned to your clicky balance.`);
    } catch (e) {
      play("decline");
      setNotice(errText(e, "Refund failed"));
    } finally {
      setBusyId(null);
    }
  };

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
              <dt>Battles</dt>
              <dd>{battles.length}</dd>
              <dt>Markets</dt>
              <dd>Majors · memes · xStocks</dd>
            </dl>
          </div>
          <h1 className="page-title">Battles</h1>
          <div className="head-side" style={{ justifyContent: "flex-end" }}>
            {wallet.address ? (
              <button className="btn-line" onClick={() => setFundsOpen(true)}>
                Balance {fmtUsd(vault.vaultBalance)}
              </button>
            ) : (
              <button className="btn-line" onClick={wallet.openWalletModal}>
                Connect Wallet
              </button>
            )}
          </div>
        </section>

        {notice && (
          <section className="panel" style={{ padding: "12px 16px" }}>
            <span className="mono small">{notice}</span>
          </section>
        )}

        {battlesLoading ? (
          <section className="panel red event" aria-busy="true">
            <div className="event-left">
              <span className="skel on-red" style={{ width: 168, height: 14 }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <span className="skel on-red" style={{ width: "min(280px, 75%)", height: 64 }} />
                <span className="skel on-red" style={{ width: "min(240px, 65%)", height: 14 }} />
              </div>
              <span className="skel on-red" style={{ width: 132, height: 38 }} />
            </div>
            <div className="event-right" aria-hidden>
              <span className="skel on-red" style={{ width: 108, height: 14 }} />
              <span className="skel on-red" style={{ width: 220, height: 14, alignSelf: "flex-end" }} />
            </div>
          </section>
        ) : (
          featured && (
            <section className="panel red event">
              <div className="event-left">
                <span className="label">Main event · {featured.title}</span>
                <div>
                  <div className="big-num">
                    {featured.uiStatus === "upcoming"
                      ? formatCountdown(featured.startTime, nowSec)
                      : featured.uiStatus === "live"
                        ? formatCountdown(featured.endTime, nowSec)
                        : "ENDED"}
                  </div>
                  <div className="event-meta" style={{ marginTop: 14 }}>
                    <span>Entry {fmtUsd(featured.entryFee)}</span>
                    <span>
                      {featured.playerCount}/{featured.maxPlayers} players
                    </span>
                    <span>Pot {fmtUsd(featured.pot)}</span>
                  </div>
                </div>
                <div className="event-actions">
                  {featured.uiStatus === "upcoming" && featuredJoined && <span className="label">You're in</span>}
                  {featured.uiStatus === "upcoming" && !featuredJoined && (
                    <button
                      className="btn-light"
                      disabled={busyId === `join-${featured.battleId}`}
                      onClick={() => void handleJoin(featured.battleId, featured.entryFee)}
                    >
                      {busyId === `join-${featured.battleId}` ? "Joining…" : `Join (${fmtUsd(featured.entryFee)})`}
                    </button>
                  )}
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
                  Highest PnL wins · prize paid to your clicky balance
                </span>
              </div>
            </section>
          )
        )}

        <section className="panel">
          <div className="list-bar" style={{ marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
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
          {battlesLoading ? (
            <div className="tbl-wrap" aria-busy="true">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Battle</th>
                    <th>Status</th>
                    <th>Players</th>
                    <th>Entry</th>
                    <th>Pot</th>
                    <th className="num" />
                  </tr>
                </thead>
                <tbody>
                  {[0, 1, 2, 3].map((i) => (
                    <tr key={i}>
                      <td><span className="skel" style={{ width: 132, height: 14 }} /></td>
                      <td><span className="skel" style={{ width: 64, height: 22 }} /></td>
                      <td><span className="skel" style={{ width: 38, height: 14 }} /></td>
                      <td><span className="skel" style={{ width: 46, height: 14 }} /></td>
                      <td><span className="skel" style={{ width: 52, height: 14 }} /></td>
                      <td className="num"><span className="skel skel-inline" style={{ width: 64, height: 30 }} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : list.length === 0 ? (
            <p className="empty-note">No battles here yet. New rounds are scheduled automatically every few minutes.</p>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Battle</th>
                    <th>Status</th>
                    <th>Players</th>
                    <th>Entry</th>
                    <th>Pot</th>
                    <th className="num" />
                  </tr>
                </thead>
                <tbody>
                  {list.map((b) => {
                    const joined = Boolean(wallet.address && b.entrants.includes(wallet.address));
                    const canRefund =
                      joined && (b.status === "cancelled" || (b.status === "open" && nowSec >= b.startTime && b.playerCount < 2));
                    return (
                      <tr key={b._id}>
                        <td>
                          <span className="who-text">
                            {b.title}
                            <small>
                              #{b.battleId}
                              {b.winner ? ` · Winner ${b.winner === wallet.address ? "You" : shortAddr(b.winner)}` : ""}
                            </small>
                          </span>
                        </td>
                        <td>
                          <span className={`status${b.uiStatus === "live" ? " live" : ""}`}>{b.uiStatus}</span>
                        </td>
                        <td className="mono">
                          {b.playerCount}/{b.maxPlayers}
                        </td>
                        <td className="mono">{fmtUsd(b.entryFee)}</td>
                        <td className="mono">{fmtUsd(b.pot)}</td>
                        <td className="num">
                          {b.uiStatus === "upcoming" && !joined && (
                            <button
                              className="btn-line"
                              disabled={busyId === `join-${b.battleId}`}
                              onClick={() => void handleJoin(b.battleId, b.entryFee)}
                            >
                              {busyId === `join-${b.battleId}` ? "Joining…" : "Join"}
                            </button>
                          )}
                          {canRefund && (
                            <button
                              className="btn-line"
                              disabled={busyId === `refund-${b.battleId}`}
                              onClick={() => void handleRefund(b.battleId)}
                            >
                              Refund
                            </button>
                          )}
                          {joined && !canRefund && <span className="label muted">Joined</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {fundsOpen && <AddFunds onClose={() => setFundsOpen(false)} />}
    </div>
  );
}
