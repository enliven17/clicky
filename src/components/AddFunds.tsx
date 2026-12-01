import { useState } from "react";
import { useAction } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../convex/_generated/api";
import { play } from "../audio";
import { explorerAddress, explorerTx, shortAddr } from "../chain/config";
import { depositUsdc, enableOneClickSession, revokeOneClickSession, withdrawUsdc } from "../chain/session";
import { useWallet } from "../chain/wallet";
import { fmtUsd } from "../data";
import { useVaultState } from "../store";
import { Close, WalletIcon } from "./icons";

type Tab = "Deposit" | "Withdraw" | "1-Click";
type Msg = { kind: "ok" | "err"; text: string; sig?: string };
const QUICK = [5, 10, 25, 50];
const LOW_USDC = 5;
const LOW_SOL = 0.005; // a few wallet-signed txs (deposit, 1-Click setup, withdraw)

const errText = (e: unknown, fallback: string) =>
  (e instanceof ConvexError ? String(e.data) : (e as Error)?.message)?.slice(0, 140) || fallback;

export default function AddFunds({ onClose, initialTab = "Deposit" }: { onClose: () => void; initialTab?: Tab }) {
  const wallet = useWallet();
  const vault = useVaultState();
  const drip = useAction(api.faucet.drip);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [amount, setAmount] = useState("10");
  const [maxStake, setMaxStake] = useState("50");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);

  const lowFunds = vault.walletUsdc < LOW_USDC || vault.walletSol < LOW_SOL;

  /** Runs one wallet action: busy label, refresh balances, sound and a result message with an explorer link. */
  const run = async (label: string, action: () => Promise<[sig: string, text: string]>, fallback: string) => {
    setBusy(label);
    setMsg(null);
    try {
      const [sig, text] = await action();
      await vault.refresh();
      play("win");
      setMsg({ kind: "ok", text, sig });
    } catch (e) {
      play("decline");
      setMsg({ kind: "err", text: errText(e, fallback) });
    } finally {
      setBusy(null);
    }
  };

  const needsSol = () => {
    if (vault.walletSol > 0) return false;
    setMsg({ kind: "err", text: "You need a little devnet SOL for fees. Tap “Get test USDC” to get some." });
    return true;
  };

  const runFaucet = () => {
    if (!wallet.address) return;
    const owner = wallet.address;
    void run(
      "Sending test funds…",
      async () => {
        const r = await drip({ owner });
        return [r.signature, `Received ${r.usdc.toLocaleString()} test USDC${r.sol ? ` + ${r.sol} SOL` : ""}. Now deposit it below.`];
      },
      "Faucet failed",
    );
  };

  const runTransfer = () => {
    const owner = wallet.publicKey;
    if (!owner) return;
    const val = Number(amount);
    if (tab === "Deposit") {
      if (!Number.isFinite(val) || val < 0.1) return setMsg({ kind: "err", text: "Minimum deposit is $0.10 USDC." });
      if (val > vault.walletUsdc) return setMsg({ kind: "err", text: "Not enough USDC in your wallet. Get test USDC first." });
      if (needsSol()) return;
      void run(
        "Approve deposit in wallet…",
        async () => [await depositUsdc(wallet.send, owner, val), `Deposited ${fmtUsd(val)} USDC into your clicky balance.`],
        "Deposit failed",
      );
    } else {
      if (!Number.isFinite(val) || val <= 0 || val > vault.vaultBalance) {
        return setMsg({ kind: "err", text: "Enter an amount within your clicky balance." });
      }
      if (needsSol()) return;
      void run(
        "Withdrawing USDC…",
        async () => [await withdrawUsdc(wallet.send, owner, val), `Withdrew ${fmtUsd(val)} USDC to your wallet.`],
        "Withdraw failed",
      );
    }
  };

  const runEnableSession = () => {
    const owner = wallet.publicKey;
    if (!owner || needsSol()) return;
    const cap = Math.max(1, Number(maxStake) || 50);
    void run(
      "Authorizing 1-Click session (24h)…",
      async () => [
        await enableOneClickSession(wallet.send, owner, cap, 24),
        `1-Click Play active for 24h (max $${cap}/bet). No more popups per tap!`,
      ],
      "Session authorization failed",
    );
  };

  const runRevokeSession = () => {
    const owner = wallet.publicKey;
    if (!owner) return;
    void run(
      "Revoking session…",
      async () => [await revokeOneClickSession(wallet.send, owner), "Session key revoked."],
      "Revoke failed",
    );
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-label="Solana devnet wallet" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" aria-label="Close" onClick={onClose}>
          <Close />
        </button>
        <h2 className="modal-title">Solana Wallet</h2>

        {!wallet.address ? (
          <div className="stack" style={{ gap: 12 }}>
            <p className="muted small" style={{ textAlign: "center", margin: 0 }}>
              Connect a Solana wallet (Phantom, Solflare, Backpack) set to <b>devnet</b>. Once connected, grab free test
              USDC and SOL right here.
            </p>
            <button
              className="btn-ink"
              style={{ width: "100%", height: 44 }}
              disabled={wallet.connecting}
              onClick={() => {
                onClose();
                wallet.openWalletModal();
              }}
            >
              <WalletIcon size={16} />
              {wallet.connecting ? "Connecting…" : "Connect Wallet"}
            </button>
          </div>
        ) : (
          <>
            <div className="set-box" style={{ padding: "10px 14px" }}>
              <div className="list-bar" style={{ fontSize: 12 }}>
                <a className="muted mono" href={explorerAddress(wallet.address)} target="_blank" rel="noreferrer">
                  {shortAddr(wallet.address)} ↗
                </a>
                <button className="label rose" onClick={wallet.disconnect}>Disconnect</button>
              </div>
              <div className="list-bar" style={{ marginTop: 8 }}>
                <span className="label muted">clicky balance</span>
                <b className="mono">{fmtUsd(vault.vaultBalance)}</b>
              </div>
              <div className="list-bar" style={{ marginTop: 4 }}>
                <span className="label muted">Wallet USDC</span>
                <span className="mono">{fmtUsd(vault.walletUsdc)}</span>
              </div>
              <div className="list-bar" style={{ marginTop: 4 }}>
                <span className="label muted">Wallet SOL (fees)</span>
                <span className="mono">{vault.walletSol.toFixed(3)}</span>
              </div>
              <div className="list-bar" style={{ marginTop: 4 }}>
                <span className="label muted">1-Click Play</span>
                <span className="mono" style={{ color: vault.session.active ? "var(--up)" : "var(--red)" }}>
                  {vault.session.active ? `Active (max $${vault.session.maxStakeUsdc})` : "Not enabled"}
                </span>
              </div>
            </div>

            {lowFunds && (
              <button className="btn-ink" style={{ width: "100%", height: 44 }} disabled={Boolean(busy)} onClick={runFaucet}>
                {busy === "Sending test funds…" ? busy : "Get test USDC (1,000 USDC + SOL for fees)"}
              </button>
            )}

            <div className="tabs full">
              {(["Deposit", "Withdraw", "1-Click"] as Tab[]).map((t) => (
                <button key={t} className={`tab${tab === t ? " active" : ""}`} onClick={() => (setTab(t), setMsg(null))}>
                  {t}
                </button>
              ))}
            </div>

            {tab !== "1-Click" ? (
              <div className="stack" style={{ gap: 10, alignItems: "stretch" }}>
                <div className="quick-row">
                  {QUICK.map((q) => (
                    <button key={q} className="btn-line" style={{ flex: 1, height: 32, padding: 0 }} onClick={() => setAmount(String(q))}>
                      ${q}
                    </button>
                  ))}
                </div>
                <input
                  className="field"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Amount in USDC"
                  aria-label="Amount in USDC"
                />
                <button className="btn-ink" style={{ height: 42 }} disabled={Boolean(busy)} onClick={runTransfer}>
                  {busy ?? (tab === "Deposit" ? `Deposit $${amount || 0} USDC` : `Withdraw $${amount || 0} USDC`)}
                </button>
                {tab === "Deposit" && !lowFunds && (
                  <button className="label muted" style={{ textAlign: "center", marginTop: 4 }} disabled={Boolean(busy)} onClick={runFaucet}>
                    Need more test USDC? Use the devnet faucet
                  </button>
                )}
              </div>
            ) : (
              <div className="stack" style={{ gap: 10, alignItems: "stretch" }}>
                <p className="muted small" style={{ margin: 0 }}>
                  Authorize a browser session key for 24 hours so every grid tap lands on Solana instantly with{" "}
                  <b>zero wallet popups</b>. The session key can only place bets, never withdraw, and needs no SOL: clicky
                  pays the bet fees.
                </p>
                <label className="label muted" htmlFor="max-stake">
                  Max stake per bet (USDC)
                </label>
                <input
                  id="max-stake"
                  className="field"
                  type="number"
                  min="1"
                  max="500"
                  value={maxStake}
                  onChange={(e) => setMaxStake(e.target.value)}
                />
                {vault.session.active && (
                  <span className="muted small mono">Expires {new Date(vault.session.expiry * 1000).toLocaleString()}</span>
                )}
                <button className="btn-ink" style={{ height: 42 }} disabled={Boolean(busy)} onClick={runEnableSession}>
                  {busy ?? (vault.session.active ? "Refresh 1-Click Session (24h)" : "Enable 1-Click Play")}
                </button>
                {vault.session.active && (
                  <button className="btn-line" disabled={Boolean(busy)} onClick={runRevokeSession}>
                    Revoke Session
                  </button>
                )}
              </div>
            )}

            {msg && (
              <p
                className="small"
                role={msg.kind === "err" ? "alert" : "status"}
                style={{ margin: 0, color: msg.kind === "ok" ? "var(--up)" : "var(--red)" }}
              >
                {msg.text}
                {msg.sig && (
                  <>
                    {" "}
                    <a className="mono" href={explorerTx(msg.sig)} target="_blank" rel="noreferrer">
                      View tx ↗
                    </a>
                  </>
                )}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
