import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { PublicKey } from "@solana/web3.js";
import { api } from "../../convex/_generated/api";
import { play } from "../audio";
import { connection, explorerTx, shortAddr } from "../chain/config";
import { BetStatus, decodeBet } from "../chain/program";
import { reclaimBet } from "../chain/session";
import { useWallet } from "../chain/wallet";
import { fmtUsd, userFromAddress } from "../data";
import { useVaultState } from "../store";
import { Avatar } from "../components/Avatar";
import AddFunds from "../components/AddFunds";
import { Copy, Eye } from "../components/icons";
import "./pages.css";

const DEFAULT_SETTLE_TIMEOUT = 3600; // exact value is read from the bet account on reclaim

const errText = (e: unknown, fallback: string) =>
  (e instanceof ConvexError ? String(e.data) : (e as Error)?.message)?.slice(0, 140) || fallback;

export default function Profile() {
  const wallet = useWallet();
  const vault = useVaultState();
  const markBetRefunded = useAction(api.settle.markBetRefunded);
  const bets = useQuery(
    api.bets.getPlayerBets,
    wallet.address ? { player: wallet.address } : "skip",
  );

  const [fundsTab, setFundsTab] = useState<"Deposit" | "Withdraw" | "1-Click" | null>(null);
  const [showAddr, setShowAddr] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reclaimingId, setReclaimingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const user = wallet.address
    ? userFromAddress(wallet.address)
    : { name: "Not Connected", handle: "connect-wallet", color: "#9b9b95" };
  const addrDisplay = wallet.address
    ? showAddr
      ? wallet.address
      : shortAddr(wallet.address)
    : "Connect wallet";
  const link = `${location.origin}/trade${wallet.address ? `?ref=${wallet.address}` : ""}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      play("select");
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard blocked */
    }
  };

  const handleReclaim = async (bet: string) => {
    const owner = wallet.publicKey;
    if (!owner) return;
    setReclaimingId(bet);
    setNotice(null);
    try {
      const info = await connection.getAccountInfo(new PublicKey(bet));
      if (!info) throw new Error("This bet is already settled on-chain. It will update shortly.");
      const acct = decodeBet(info.data);
      if (acct.status !== BetStatus.Open) throw new Error("This bet is already settled on-chain.");
      const unlockAt = Number(acct.windowEnd + acct.settleTimeout);
      if (Date.now() / 1000 < unlockAt) {
        throw new Error(`Reclaim opens at ${new Date(unlockAt * 1000).toLocaleTimeString()}.`);
      }
      const signature = await reclaimBet(wallet.send, owner, new PublicKey(bet), acct.rentPayer);
      await markBetRefunded({ bet, signature });
      await vault.refresh();
      play("win");
      setNotice("Stake returned to your clicky balance.");
    } catch (e) {
      play("decline");
      setNotice(errText(e, "Reclaim failed"));
    } finally {
      setReclaimingId(null);
    }
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const totalTrades = bets?.length ?? 0;
  const totalWins = bets?.filter((b) => b.status === "won").length ?? 0;

  return (
    <div className="page-bg">
      <div className="page">
        <section className="panel head-panel">
          <div className="chip-head">
            <span className="chip-no">04</span> Account
          </div>
          <div className="head-side">
            <dl className="kv-list">
              <dt>Network</dt>
              <dd>Solana devnet</dd>
              <dt>Trades</dt>
              <dd>{totalTrades}</dd>
              <dt>Wins</dt>
              <dd>{totalWins}</dd>
              <dt>Wallet</dt>
              <dd>
                {wallet.address ? (
                  <button
                    className="mono"
                    onClick={() => setShowAddr((s) => !s)}
                    style={{ display: "inline-flex", gap: 6, alignItems: "center" }}
                  >
                    {addrDisplay} <Eye size={13} />
                  </button>
                ) : (
                  <button className="mono rose" onClick={() => setFundsTab("Deposit")}>
                    Connect
                  </button>
                )}
              </dd>
            </dl>
          </div>
          <div className="profile-hero-id">
            <Avatar user={user} size={72} />
            <h1 className="page-title">{user.name}</h1>
          </div>
          <div className="head-side" style={{ justifyContent: "flex-end" }}>
            <button className="btn-line" onClick={() => (setFundsTab("1-Click"), play("tap"))}>
              {vault.session.active ? "1-Click Active ✓" : "Enable 1-Click"}
            </button>
          </div>
        </section>

        <div className="row profile-grid">
          <section className="panel red wallet-panel">
            <div className="list-bar">
              <span className="label">clicky balance · Solana devnet</span>
              <span className="label">USDC</span>
            </div>
            <div className="big-num">
              {vault.loading ? <span className="skel on-red" style={{ width: 180, height: 64 }} /> : fmtUsd(vault.vaultBalance)}
            </div>
            <div className="wallet-actions">
              <button className="btn-light" onClick={() => (setFundsTab("Deposit"), play("slideOn"))}>
                {wallet.address ? "Deposit +" : "Connect Wallet"}
              </button>
              <button
                className="btn-line"
                style={{ borderColor: "rgba(255,255,255,.5)", color: "#fff" }}
                onClick={() => (setFundsTab("Withdraw"), play("tap"))}
              >
                Withdraw
              </button>
            </div>
          </section>

          <section className="panel">
            <div className="list-bar" style={{ marginBottom: 16 }}>
              <div className="chip-head">
                <span className="chip-no">01</span> Share &amp; Session
              </div>
              <span className="label muted">{vault.session.active ? "1-Click On" : "1-Click Off"}</span>
            </div>
            <div className="ref-link">
              <span>{link}</span>
              <button aria-label="Copy link" onClick={copy}>
                {copied ? <span className="label" style={{ color: "var(--red)" }}>Copied</span> : <Copy />}
              </button>
            </div>
            <div className="ref-stats">
              <div className="panel grey">
                <span className="label muted">Wallet USDC</span>
                <div className="big-num">
                  {vault.loading ? <span className="skel" style={{ width: 88, height: 34, marginTop: 4 }} /> : fmtUsd(vault.walletUsdc)}
                </div>
              </div>
              <div className="panel grey">
                <span className="label muted">Wallet SOL</span>
                <div className="big-num">
                  {vault.loading ? <span className="skel" style={{ width: 76, height: 34, marginTop: 4 }} /> : vault.walletSol.toFixed(3)}
                </div>
              </div>
            </div>
          </section>
        </div>

        <section className="panel">
          <div className="chip-head" style={{ marginBottom: 12 }}>
            <span className="chip-no">02</span> On-chain bets
          </div>
          {notice && (
            <p className="mono small" role="status" style={{ margin: "0 0 12px" }}>
              {notice}
            </p>
          )}
          {!wallet.address ? (
            <p className="empty-note">Connect your Solana wallet to view your on-chain bet history.</p>
          ) : bets === undefined ? (
            <div className="tbl-wrap" aria-busy="true">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Bet</th>
                    <th>Asset</th>
                    <th>Stake</th>
                    <th>Mult</th>
                    <th>Status</th>
                    <th className="num">Tx</th>
                  </tr>
                </thead>
                <tbody>
                  {[0, 1, 2, 3].map((i) => (
                    <tr key={i}>
                      <td><span className="skel" style={{ width: 88, height: 14 }} /></td>
                      <td><span className="skel" style={{ width: 48, height: 14 }} /></td>
                      <td><span className="skel" style={{ width: 48, height: 14 }} /></td>
                      <td><span className="skel" style={{ width: 42, height: 14 }} /></td>
                      <td><span className="skel" style={{ width: 58, height: 22 }} /></td>
                      <td className="num"><span className="skel skel-inline" style={{ width: 48, height: 14 }} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : bets.length === 0 ? (
            <p className="empty-note">No on-chain trades yet. Tap a cell on the trade grid to place your first one.</p>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Bet</th>
                    <th>Asset</th>
                    <th>Stake</th>
                    <th>Mult</th>
                    <th>Status</th>
                    <th className="num">Tx</th>
                  </tr>
                </thead>
                <tbody>
                  {bets.map((b) => {
                    const canReclaim = b.status === "open" && nowSec >= b.windowEnd + DEFAULT_SETTLE_TIMEOUT;
                    return (
                      <tr key={b._id}>
                        <td className="mono">{shortAddr(b.bet)}</td>
                        <td className="mono">{b.symbol}</td>
                        <td className="mono">{fmtUsd(b.stake)}</td>
                        <td className="mono">{(b.multiplierBps / 10_000).toFixed(2)}x</td>
                        <td>
                          <span className={`status${b.status === "won" ? " live" : ""}`}>{b.status}</span>
                        </td>
                        <td className="num">
                          {canReclaim ? (
                            <button
                              className="btn-line"
                              disabled={reclaimingId === b.bet}
                              onClick={() => void handleReclaim(b.bet)}
                            >
                              {reclaimingId === b.bet ? "Reclaiming…" : "Reclaim"}
                            </button>
                          ) : (
                            <a
                              className="mono muted"
                              href={explorerTx(b.settleSignature ?? b.signature)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              View ↗
                            </a>
                          )}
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
      {fundsTab && <AddFunds initialTab={fundsTab} onClose={() => setFundsTab(null)} />}
    </div>
  );
}
