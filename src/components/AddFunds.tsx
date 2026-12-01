import { useState } from "react";
import { parseUnits } from "viem";
import { play } from "../audio";
import { ERC20_ABI, TAP_VAULT_ABI } from "../chain/abi";
import { ARC_FAUCET_URL, arcTestnet, getAddresses, shortAddr } from "../chain/config";
import { enableOneClickSession, revokeOneClickSession } from "../chain/session";
import { getWalletClient, publicClient, useWallet } from "../chain/wallet";
import { fmtUsd } from "../data";
import { useVaultState } from "../store";
import { Close, WalletIcon } from "./icons";

type Tab = "Deposit" | "Withdraw" | "1-Click";
const QUICK = [5, 10, 25, 50];

export default function AddFunds({ onClose, initialTab = "Deposit" }: { onClose: () => void; initialTab?: Tab }) {
  const wallet = useWallet();
  const vault = useVaultState();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [amount, setAmount] = useState("10");
  const [maxStake, setMaxStake] = useState("50");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const { tapVault, usdc } = getAddresses();

  const runDeposit = async () => {
    if (!wallet.address || !tapVault) return;
    const val = Number(amount);
    if (!Number.isFinite(val) || val < 0.1) return setMsg({ kind: "err", text: "Minimum deposit is $0.10 USDC." });
    setBusy("Checking allowance…");
    setMsg(null);
    try {
      const raw = parseUnits(val.toFixed(6), 6);
      const wc = getWalletClient();
      const allowance = await publicClient.readContract({
        address: usdc,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [wallet.address, tapVault],
      });
      if (allowance < raw) {
        setBusy("Approve USDC in wallet…");
        const appHash = await wc.writeContract({
          account: wallet.address,
          address: usdc,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [tapVault, raw * 10n],
          chain: arcTestnet,
        });
        await publicClient.waitForTransactionReceipt({ hash: appHash });
      }
      setBusy("Depositing to TapVault…");
      const depHash = await wc.writeContract({
        account: wallet.address,
        address: tapVault,
        abi: TAP_VAULT_ABI,
        functionName: "deposit",
        args: [raw],
        chain: arcTestnet,
      });
      await publicClient.waitForTransactionReceipt({ hash: depHash });
      await vault.refresh();
      play("win");
      setMsg({ kind: "ok", text: `Deposited ${fmtUsd(val)} USDC into TapVault.` });
    } catch (e) {
      play("decline");
      setMsg({ kind: "err", text: (e as Error)?.message?.slice(0, 140) || "Deposit failed" });
    } finally {
      setBusy(null);
    }
  };

  const runWithdraw = async () => {
    if (!wallet.address || !tapVault) return;
    const val = Number(amount);
    if (!Number.isFinite(val) || val <= 0 || val > vault.vaultBalance) {
      return setMsg({ kind: "err", text: "Enter an amount within your vault balance." });
    }
    setBusy("Withdrawing USDC…");
    setMsg(null);
    try {
      const raw = parseUnits(val.toFixed(6), 6);
      const wc = getWalletClient();
      const hash = await wc.writeContract({
        account: wallet.address,
        address: tapVault,
        abi: TAP_VAULT_ABI,
        functionName: "withdraw",
        args: [raw, wallet.address],
        chain: arcTestnet,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      await vault.refresh();
      play("select");
      setMsg({ kind: "ok", text: `Withdrew ${fmtUsd(val)} USDC to your wallet.` });
    } catch (e) {
      play("decline");
      setMsg({ kind: "err", text: (e as Error)?.message?.slice(0, 140) || "Withdraw failed" });
    } finally {
      setBusy(null);
    }
  };

  const runEnableSession = async () => {
    if (!wallet.address) return;
    const cap = Math.max(1, Number(maxStake) || 50);
    setBusy("Authorizing 1-Click session (24h)…");
    setMsg(null);
    try {
      await enableOneClickSession(wallet.address, cap, 24);
      await vault.refresh();
      play("win");
      setMsg({ kind: "ok", text: `1-Click Play active for 24h (max $${cap}/bet). No more popups per tap!` });
    } catch (e) {
      play("decline");
      setMsg({ kind: "err", text: (e as Error)?.message?.slice(0, 140) || "Session authorization failed" });
    } finally {
      setBusy(null);
    }
  };

  const runRevokeSession = async () => {
    if (!wallet.address) return;
    setBusy("Revoking session & sweeping gas…");
    setMsg(null);
    try {
      await revokeOneClickSession(wallet.address);
      await vault.refresh();
      play("select");
      setMsg({ kind: "ok", text: "Session key revoked." });
    } catch (e) {
      play("decline");
      setMsg({ kind: "err", text: (e as Error)?.message?.slice(0, 140) || "Revoke failed" });
    } finally {
      setBusy(null);
    }
  };

  const metamaskDeepLink = `https://metamask.app.link/dapp/${location.host}${location.pathname}`;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-label="Arc Testnet Wallet" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" aria-label="Close" onClick={onClose}>
          <Close />
        </button>
        <h2 className="modal-title">Arc Wallet</h2>

        {!wallet.address ? (
          <div className="stack" style={{ gap: 12 }}>
            <p className="muted small" style={{ textAlign: "center", margin: 0 }}>
              Connect your EVM wallet on <b>Circle Arc Testnet (5042002)</b> to trade with real USDC.
            </p>
            {wallet.hasProvider ? (
              <button className="btn-ink" style={{ width: "100%", height: 44 }} disabled={wallet.connecting} onClick={() => void wallet.connect()}>
                <WalletIcon size={16} />
                {wallet.connecting ? "Connecting…" : "Connect Wallet"}
              </button>
            ) : (
              <a className="btn-ink" style={{ width: "100%", height: 44 }} href={metamaskDeepLink} target="_blank" rel="noreferrer">
                <WalletIcon size={16} />
                Open in MetaMask Mobile
              </a>
            )}
            <a className="btn-line" style={{ width: "100%" }} href={ARC_FAUCET_URL} target="_blank" rel="noreferrer">
              Get Free Arc Testnet USDC Faucet ↗
            </a>
            {wallet.error && <p className="small rose" style={{ margin: 0 }}>{wallet.error}</p>}
          </div>
        ) : !wallet.isArc ? (
          <div className="stack" style={{ gap: 12 }}>
            <p className="muted small" style={{ textAlign: "center", margin: 0 }}>
              Connected as <span className="mono">{shortAddr(wallet.address)}</span>. Switch to <b>Arc Testnet</b> to continue.
            </p>
            <button className="btn-ink" style={{ width: "100%", height: 44 }} onClick={() => void wallet.switchToArc()}>
              Switch to Arc Testnet (5042002)
            </button>
          </div>
        ) : (
          <>
            <div className="set-box" style={{ padding: "10px 14px" }}>
              <div className="list-bar" style={{ fontSize: 12 }}>
                <span className="muted mono">{shortAddr(wallet.address)}</span>
                <button className="label rose" onClick={wallet.disconnect}>Disconnect</button>
              </div>
              <div className="list-bar" style={{ marginTop: 8 }}>
                <span className="label muted">Vault</span>
                <b className="mono">{fmtUsd(vault.vaultBalance)}</b>
              </div>
              <div className="list-bar" style={{ marginTop: 4 }}>
                <span className="label muted">Wallet USDC</span>
                <span className="mono">{fmtUsd(vault.walletUsdc)}</span>
              </div>
              <div className="list-bar" style={{ marginTop: 4 }}>
                <span className="label muted">1-Click Play</span>
                <span className="mono" style={{ color: vault.session.active ? "var(--up)" : "var(--red)" }}>
                  {vault.session.active ? `Active (max $${vault.session.maxStakeUsdc})` : "Not enabled"}
                </span>
              </div>
            </div>

            <div className="tabs full">
              {(["Deposit", "Withdraw", "1-Click"] as Tab[]).map((t) => (
                <button key={t} className={`tab${tab === t ? " active" : ""}`} onClick={() => (setTab(t), setMsg(null))}>
                  {t}
                </button>
              ))}
            </div>

            {!tapVault && (
              <p className="small rose" style={{ margin: 0 }}>
                TapVault address is not configured yet. Deploy contracts to Arc Testnet first.
              </p>
            )}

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
                />
                <button
                  className="btn-ink"
                  style={{ height: 42 }}
                  disabled={Boolean(busy) || !tapVault}
                  onClick={() => void (tab === "Deposit" ? runDeposit() : runWithdraw())}
                >
                  {busy ?? (tab === "Deposit" ? `Deposit $${amount || 0} USDC` : `Withdraw $${amount || 0} USDC`)}
                </button>
                <a className="label muted" style={{ textAlign: "center", marginTop: 4 }} href={ARC_FAUCET_URL} target="_blank" rel="noreferrer">
                  Need testnet USDC? Circle Arc Faucet ↗
                </a>
              </div>
            ) : (
              <div className="stack" style={{ gap: 10, alignItems: "stretch" }}>
                <p className="muted small" style={{ margin: 0 }}>
                  Authorize a local 24-hour session key so every grid tap executes on-chain instantly with <b>zero wallet popups</b>. Session keys can never withdraw your funds.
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
                {vault.session.localAddress && (
                  <span className="muted small mono">
                    Session gas: {vault.session.gasUsdc.toFixed(4)} USDC
                  </span>
                )}
                <button className="btn-ink" style={{ height: 42 }} disabled={Boolean(busy) || !tapVault} onClick={() => void runEnableSession()}>
                  {busy ?? (vault.session.active ? "Refresh 1-Click Session (24h)" : "Enable 1-Click Play")}
                </button>
                {vault.session.active && (
                  <button className="btn-line" disabled={Boolean(busy)} onClick={() => void runRevokeSession()}>
                    Revoke Session &amp; Sweep Gas
                  </button>
                )}
              </div>
            )}

            {msg && (
              <p className="small" style={{ margin: 0, color: msg.kind === "ok" ? "var(--up)" : "var(--red)" }}>
                {msg.text}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
