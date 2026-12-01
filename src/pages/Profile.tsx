import { useState } from "react";
import { ME } from "../data";
import { useBalance } from "../store";
import { Avatar } from "../components/Avatar";
import AddFunds from "../components/AddFunds";
import { Copy, Eye } from "../components/icons";
import { play } from "../audio";
import "./pages.css";

const ADDRESS = "0xd2265b0000000000000000000000000000dA701";

export default function Profile() {
  const balance = useBalance();
  const [funds, setFunds] = useState(false);
  const [showAddr, setShowAddr] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/@${ME.handle}`;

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

  return (
    <div className="page-bg">
      <div className="page">
        <section className="panel head-panel">
          <div className="chip-head">
            <span className="chip-no">04</span> Account
          </div>
          <div className="head-side">
            <dl className="kv-list">
              <dt>Handle</dt>
              <dd>@{ME.handle}</dd>
              <dt>Following</dt>
              <dd>0</dd>
              <dt>Followers</dt>
              <dd>0</dd>
              <dt>Wallet</dt>
              <dd>
                <button className="mono" onClick={() => setShowAddr((s) => !s)} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                  {showAddr ? ADDRESS : `${ADDRESS.slice(0, 8)}…${ADDRESS.slice(-5)}`} <Eye size={13} />
                </button>
              </dd>
            </dl>
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 20 }}>
            <Avatar user={ME} size={72} />
            <h1 className="page-title">{ME.name}</h1>
          </div>
          <div className="head-side" style={{ justifyContent: "flex-end" }}>
            <button className="btn-line" onClick={() => play("tap")}>
              Edit profile
            </button>
          </div>
        </section>

        <div className="row profile-grid">
          <section className="panel red wallet-panel">
            <div className="list-bar">
              <span className="label">Wallet · demo balance</span>
              <span className="label">USDC</span>
            </div>
            <div className="big-num">${balance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div className="wallet-actions">
              <button className="btn-light" onClick={() => (setFunds(true), play("slideOn"))}>
                Add funds +
              </button>
              <button className="btn-line" style={{ borderColor: "rgba(255,255,255,.5)", color: "#fff" }} onClick={() => play("tap")}>
                Withdraw
              </button>
            </div>
          </section>

          <section className="panel">
            <div className="list-bar" style={{ marginBottom: 16 }}>
              <div className="chip-head">
                <span className="chip-no">01</span> Referral link
              </div>
              <span className="label muted">10% of fees</span>
            </div>
            <div className="ref-link">
              <span>{link}</span>
              <button aria-label="Copy referral link" onClick={copy}>
                {copied ? <span className="label" style={{ color: "var(--red)" }}>Copied</span> : <Copy />}
              </button>
            </div>
            <div className="ref-stats">
              <div className="panel grey">
                <span className="label muted">Referrals</span>
                <div className="big-num">0</div>
              </div>
              <div className="panel grey">
                <span className="label muted">Earned</span>
                <div className="big-num">$0.00</div>
              </div>
            </div>
          </section>
        </div>

        <section className="panel">
          <div className="chip-head">
            <span className="chip-no">02</span> Recent activity
          </div>
          <p className="empty-note">No trades yet. Tap a cell on the trade grid to place your first one.</p>
        </section>
      </div>
      {funds && <AddFunds onClose={() => setFunds(false)} />}
    </div>
  );
}
