import { useState } from "react";
import { ME } from "../data";
import { useBalance } from "../store";
import { Avatar } from "../components/Avatar";
import AddFunds from "../components/AddFunds";
import { Copy, Eye, Help, Pencil } from "../components/icons";
import "./pages.css";

const ADDRESS = "0xd2265b0000000000000000000000000000dA701";

export default function Profile() {
  const balance = useBalance();
  const [funds, setFunds] = useState(false);
  const [showAddr, setShowAddr] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/@${ME.handle}`;
  const [whole, cents] = balance.toFixed(2).split(".");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <div className="page-bg">
      <div className="page profile">
        <div className="profile-top">
          <button className="icon-btn" aria-label="Edit profile">
            <Pencil />
          </button>
          <div className="profile-id">
            <Avatar user={ME} size={60} />
            <b className="profile-name">{ME.name}</b>
            <span className="muted">@{ME.handle}</span>
          </div>
          <button className="icon-btn" aria-label="Customize">
            <Pencil />
          </button>
        </div>

        <div className="follow">
          <div>
            <b className="rose">0</b>
            <span>Following</span>
          </div>
          <div>
            <b className="rose">0</b>
            <span>Followers</span>
          </div>
        </div>

        <section className="card section">
          <header className="section-head">
            <h2 className="section-title">My Referral Link</h2>
            <span className="muted small">@ Username</span>
          </header>
          <div className="ref-link">
            <span>{link}</span>
            <button aria-label="Copy referral link" onClick={copy}>
              {copied ? <span className="small rose">Copied</span> : <Copy />}
            </button>
          </div>
          <footer className="section-foot">
            <span className="avatar-stack">
              {["#f6b8d8", "#e384b3", "#f9a58b"].map((c) => (
                <span key={c} className="avatar" style={{ width: 18, height: 18, background: c, border: "1.5px solid #2a1220" }} />
              ))}
            </span>
            My Referrals
          </footer>
        </section>

        <section className="card section">
          <header className="section-head">
            <h2 className="section-title">Wallet</h2>
            <button className="muted small addr" onClick={() => setShowAddr((s) => !s)}>
              {showAddr ? ADDRESS : `${ADDRESS.slice(0, 8)}...${ADDRESS.slice(-5)}`} <Eye />
            </button>
          </header>
          <div className="wallet-amount">
            ${Number(whole).toLocaleString("en-US")}
            <small>.{cents}</small>
          </div>
          <div className="wallet-actions">
            <button className="btn-outline">Withdraw</button>
            <button className="btn-solid" onClick={() => setFunds(true)}>
              Add Funds
            </button>
          </div>
          <footer className="section-foot">Wallet History</footer>
        </section>

        <p className="help">
          <Help /> Need help? Chat with us here
        </p>
      </div>
      {funds && <AddFunds onClose={() => setFunds(false)} />}
    </div>
  );
}
