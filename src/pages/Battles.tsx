import { useEffect, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { parseUnits } from "viem";
import { api } from "../../convex/_generated/api";
import { play } from "../audio";
import { BATTLE_POOL_ABI, ERC20_ABI } from "../chain/abi";
import { arcTestnet, getAddresses, shortAddr } from "../chain/config";
import { getWalletClient, publicClient, useWallet } from "../chain/wallet";
import { fmtUsd } from "../data";
import AddFunds from "../components/AddFunds";
import { Close } from "../components/icons";
import "./pages.css";

const FILTERS = ["All", "Live", "Upcoming", "Mine"] as const;

function formatCountdown(targetSec: number, nowSec: number) {
  const left = Math.max(0, targetSec - nowSec);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(left / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
}

export default function Battles() {
  const wallet = useWallet();
  const battles = useQuery(api.battles.listBattles) ?? [];
  const registerBattleCreated = useAction(api.battleActions.registerBattleCreated);
  const registerBattleJoined = useAction(api.battleActions.registerBattleJoined);

  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [isOperator, setIsOperator] = useState(false);
  const [claimableUsdc, setClaimableUsdc] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [fundsOpen, setFundsOpen] = useState(false);
  const [title, setTitle] = useState("Arc Sprint Battle");
  const [entryFee, setEntryFee] = useState("5");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const { battlePool, usdc } = getAddresses();

  useEffect(() => {
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!wallet.address || !battlePool) {
      setIsOperator(false);
      setClaimableUsdc(0);
      return;
    }
    Promise.all([
      publicClient.readContract({ address: battlePool, abi: BATTLE_POOL_ABI, functionName: "OPERATOR_ROLE" }),
      publicClient.readContract({
        address: battlePool,
        abi: BATTLE_POOL_ABI,
        functionName: "claimable",
        args: [wallet.address],
      }),
    ])
      .then(async ([role, claimable]) => {
        setClaimableUsdc(Number(claimable) / 1e6);
        const has = await publicClient.readContract({
          address: battlePool,
          abi: BATTLE_POOL_ABI,
          functionName: "hasRole",
          args: [role, wallet.address!],
        });
        setIsOperator(Boolean(has));
      })
      .catch(() => {});
  }, [wallet.address, battlePool]);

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
    return Boolean(wallet.address && b.entrants.includes(wallet.address.toLowerCase()));
  });

  const featured = enriched.find((b) => b.uiStatus === "live" || b.uiStatus === "upcoming") ?? enriched[0];

  const handleJoin = async (battleId: number, feeRaw: string) => {
    if (!wallet.address || !wallet.isArc) return setFundsOpen(true);
    if (!battlePool) return;
    setBusyId(`join-${battleId}`);
    setNotice(null);
    try {
      const fee = BigInt(feeRaw);
      const wc = await getWalletClient();
      const allowance = await publicClient.readContract({
        address: usdc,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [wallet.address, battlePool],
      });
      if (allowance < fee) {
        const appHash = await wc.writeContract({
          account: wallet.address,
          address: usdc,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [battlePool, fee * 5n],
          chain: arcTestnet,
        });
        await publicClient.waitForTransactionReceipt({ hash: appHash });
      }
      const hash = await wc.writeContract({
        account: wallet.address,
        address: battlePool,
        abi: BATTLE_POOL_ABI,
        functionName: "join",
        args: [BigInt(battleId)],
        chain: arcTestnet,
      });
      await registerBattleJoined({ battleId, txHash: hash });
      play("win");
      setNotice(`Joined Battle #${battleId}!`);
    } catch (e) {
      play("decline");
      setNotice((e as Error)?.message?.slice(0, 120) || "Join failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleRefund = async (battleId: number) => {
    if (!wallet.address || !battlePool) return;
    setBusyId(`refund-${battleId}`);
    try {
      const wc = await getWalletClient();
      const hash = await wc.writeContract({
        account: wallet.address,
        address: battlePool,
        abi: BATTLE_POOL_ABI,
        functionName: "refund",
        args: [BigInt(battleId)],
        chain: arcTestnet,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      play("select");
      setNotice(`Refunded Battle #${battleId} entry fee.`);
    } catch (e) {
      play("decline");
      setNotice((e as Error)?.message?.slice(0, 120) || "Refund failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleClaim = async () => {
    if (!wallet.address || !battlePool) return;
    setBusyId("claim");
    try {
      const wc = await getWalletClient();
      const hash = await wc.writeContract({
        account: wallet.address,
        address: battlePool,
        abi: BATTLE_POOL_ABI,
        functionName: "claim",
        args: [wallet.address],
        chain: arcTestnet,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setClaimableUsdc(0);
      play("bigWin");
      setNotice("Claimed battle prize to your wallet!");
    } catch (e) {
      play("decline");
      setNotice((e as Error)?.message?.slice(0, 120) || "Claim failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async () => {
    if (!wallet.address || !battlePool) return;
    setBusyId("create");
    try {
      const wc = await getWalletClient();
      const start = BigInt(Math.floor(Date.now() / 1000) + 120);
      const end = start + 180n; // 3 min round
      const fee = parseUnits((Number(entryFee) || 5).toFixed(6), 6);
      const hash = await wc.writeContract({
        account: wallet.address,
        address: battlePool,
        abi: BATTLE_POOL_ABI,
        functionName: "createBattle",
        args: [fee, start, end, 16, 500], // 5% rake
        chain: arcTestnet,
      });
      await registerBattleCreated({ txHash: hash, title });
      setCreateOpen(false);
      play("win");
      setNotice("Battle created on Arc Testnet!");
    } catch (e) {
      play("decline");
      setNotice((e as Error)?.message?.slice(0, 120) || "Create battle failed");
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
              <dd>ETH / BTC / SOL</dd>
            </dl>
          </div>
          <h1 className="page-title">Battles</h1>
          <div className="head-side" style={{ justifyContent: "flex-end" }}>
            {claimableUsdc > 0 ? (
              <button className="red-tile" disabled={busyId === "claim"} onClick={() => void handleClaim()}>
                <span>Claim prize</span>
                <span>{fmtUsd(claimableUsdc)}</span>
              </button>
            ) : isOperator ? (
              <button className="red-tile" onClick={() => (setCreateOpen(true), play("slideOn"))}>
                <span>+</span>
                <span>New battle</span>
              </button>
            ) : (
              <button className="btn-line" onClick={() => setFundsOpen(true)}>
                {wallet.address ? shortAddr(wallet.address) : "Connect Wallet"}
              </button>
            )}
          </div>
        </section>

        {notice && (
          <section className="panel" style={{ padding: "12px 16px" }}>
            <span className="mono small">{notice}</span>
          </section>
        )}

        {featured && (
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
                {featured.uiStatus === "upcoming" && (
                  <button
                    className="btn-light"
                    disabled={busyId === `join-${featured.battleId}`}
                    onClick={() => void handleJoin(featured.battleId, featured.entryFeeRaw)}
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
                Highest on-chain PnL wins
              </span>
            </div>
          </section>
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
          {list.length === 0 ? (
            <p className="empty-note">No on-chain battles yet.</p>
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
                    const joined = Boolean(wallet.address && b.entrants.includes(wallet.address.toLowerCase()));
                    const canRefund = joined && b.status === "open" && nowSec >= b.startTime && b.playerCount < 2;
                    return (
                      <tr key={b._id}>
                        <td>
                          <span className="who-text">
                            {b.title}
                            <small>
                              #{b.battleId}
                              {b.winner ? ` · Winner ${shortAddr(b.winner)}` : ""}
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
                              onClick={() => void handleJoin(b.battleId, b.entryFeeRaw)}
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

      {createOpen && (
        <div className="overlay" onClick={() => setCreateOpen(false)}>
          <div className="modal" role="dialog" aria-label="Create battle" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" aria-label="Close" onClick={() => setCreateOpen(false)}>
              <Close />
            </button>
            <h2 className="modal-title">New Battle</h2>
            <label className="label muted">Title</label>
            <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} />
            <label className="label muted">Entry Fee (USDC)</label>
            <input className="field" type="number" min="1" value={entryFee} onChange={(e) => setEntryFee(e.target.value)} />
            <p className="muted small" style={{ margin: 0 }}>
              Starts in 2 minutes · 3 minute round · 16 max players · 5% rake.
            </p>
            <button className="btn-ink" style={{ height: 42 }} disabled={busyId === "create"} onClick={() => void handleCreate()}>
              {busyId === "create" ? "Creating on Arc…" : "Create On-Chain Battle"}
            </button>
          </div>
        </div>
      )}

      {fundsOpen && <AddFunds onClose={() => setFundsOpen(false)} />}
    </div>
  );
}
