import { useState } from "react";
import "./modal.css";
import { BankIcon, Chevron, ChipsIcon, Close, ScanIcon, WalletIcon } from "./icons";

const OPTIONS = {
  Crypto: [
    { Icon: ScanIcon, title: "Transfer crypto", sub: "Send crypto from any chain into your balance" },
    { Icon: WalletIcon, title: "Connect wallet", sub: "Connect your wallet and swap crypto into your balance" },
    { Icon: BankIcon, title: "Connect exchange", sub: "Transfer from exchange account (Coinbase)" },
  ],
  Cash: [
    { Icon: BankIcon, title: "Debit or credit card", sub: "Buy instantly with your card" },
    { Icon: WalletIcon, title: "Apple Pay / Google Pay", sub: "Pay with your mobile wallet" },
  ],
};

export default function AddFunds({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<keyof typeof OPTIONS>("Crypto");
  const [adv, setAdv] = useState(false);

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-label="Add funds" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" aria-label="Close" onClick={onClose}>
          <Close />
        </button>
        <h2 className="modal-title">Add Funds</h2>
        <div className="tabs" style={{ alignSelf: "center" }}>
          {(Object.keys(OPTIONS) as (keyof typeof OPTIONS)[]).map((t) => (
            <button key={t} className={`tab${tab === t ? " active" : ""}`} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
        {OPTIONS[tab].map(({ Icon, title, sub }) => (
          // ponytail: funding methods are inert until a chain/onramp is connected
          <button key={title} className="fund-option" title="Not connected yet">
            <span className="fund-icon">
              <Icon />
            </span>
            <span>
              <b>{title}</b>
              <span className="muted">{sub}</span>
            </span>
          </button>
        ))}
        {tab === "Crypto" && (
          <button className="advanced" onClick={() => setAdv((a) => !a)}>
            <ChipsIcon size={14} /> Advanced <Chevron size={12} up={adv} style={{ marginLeft: "auto" }} />
          </button>
        )}
        {tab === "Crypto" && adv && <p className="muted advanced-body">Manual deposit addresses will appear here once a network is connected.</p>}
      </div>
    </div>
  );
}
