import { useState } from "react";
import { ME } from "../data";
import { useBalance } from "../store";
import { Avatar } from "../components/Avatar";
import { AsciiHead, Empty } from "../components/Ascii";
import AddFunds from "../components/AddFunds";
import { Copy, Eye } from "../components/icons";
import { play } from "../audio";
import "./profile.css";

const ADDRESS = "0xd2265b0000000000000000000000000000dA701";

const STATS = [
  { label: "Trades", value: "0" },
  { label: "Win rate", value: "—" },
  { label: "Volume", value: "$0.00" },
  { label: "All-time PnL", value: "$0.00" },
];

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
        <AsciiHead title="Profile" tag="account">
          <button className="btn" onClick={() => play("tap")}>
            Edit profile
          </button>
        </AsciiHead>

        <section className="card identity">
          <Avatar user={ME} size={64} />
          <div className="identity-text">
            <b className="identity-name">{ME.name}</b>
            <span className="muted">@{ME.handle}</span>
          </div>
          <dl className="follow">
            <div>
              <dd className="mono">0</dd>
              <dt>Following</dt>
            </div>
            <div>
              <dd className="mono">0</dd>
              <dt>Followers</dt>
            </div>
          </dl>
        </section>

        <div className="card stats">
          {STATS.map((s) => (
            <div key={s.label} className="stat">
              <span className="faint small">{s.label}</span>
              <span className="mono stat-value">{s.value}</span>
            </div>
          ))}
        </div>

        <div className="profile-grid">
          <section className="card panel">
            <header className="panel-head">
              <span className="ascii-rule">// wallet</span>
              <button className="faint small mono addr" onClick={() => setShowAddr((s) => !s)}>
                {showAddr ? ADDRESS : `${ADDRESS.slice(0, 8)}…${ADDRESS.slice(-5)}`} <Eye size={14} />
              </button>
            </header>
            <div className="balance mono">{"$" + balance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <span className="faint small">Available balance (demo)</span>
            <div className="panel-actions">
              <button className="btn" onClick={() => play("tap")}>
                Withdraw
              </button>
              <button className="btn-primary" onClick={() => (setFunds(true), play("slideOn"))}>
                Add funds
              </button>
              <button className="link small" onClick={() => play("tap")}>
                History →
              </button>
            </div>
          </section>

          <section className="card panel">
            <header className="panel-head">
              <span className="ascii-rule">// referrals</span>
              <span className="badge">10% of fees</span>
            </header>
            <div className="ref-link mono">
              <span>{link}</span>
              <button aria-label="Copy referral link" onClick={copy}>
                {copied ? <span className="small up">copied</span> : <Copy />}
              </button>
            </div>
            <dl className="ref-stats">
              <div>
                <dt>Referrals</dt>
                <dd className="mono">0</dd>
              </div>
              <div>
                <dt>Earned</dt>
                <dd className="mono">$0.00</dd>
              </div>
            </dl>
          </section>
        </div>

        <section className="card">
          <header className="panel-head pad">
            <span className="ascii-rule">// recent activity</span>
          </header>
          <Empty title="No trades yet" hint="Tap a cell on the Trade grid to place your first one." />
        </section>

        <p className="faint small help">Need help? Chat with us here.</p>
      </div>
      {funds && <AddFunds onClose={() => setFunds(false)} />}
    </div>
  );
}
