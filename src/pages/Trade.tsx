import { useEffect, useRef, useState } from "react";
import { ASSETS, ME, STAKES, TRADERS, fmtUsd, type AssetId } from "../data";
import { COL_SEC, multiplier, touched, type Tick } from "../grid";
import { usePriceFeeds } from "../price";
import { addBalance, getBalance, useBalance } from "../store";
import { CELL, cellAt, draw, firstBettableCol, type Bet, type View } from "../trade/renderGrid";
import { AssetIcon, Avatar } from "../components/Avatar";
import AddFunds from "../components/AddFunds";
import { ChipsIcon, Chevron, WalletIcon } from "../components/icons";
import "../trade/trade.css";

type Menu = "asset" | "stake" | "online" | null;

export default function Trade() {
  const { feeds, prices } = usePriceFeeds(ASSETS);
  const balance = useBalance();
  const [assetId, setAssetId] = useState<AssetId>("???");
  const [stake, setStake] = useState(50);
  const [menu, setMenu] = useState<Menu>(null);
  const [funds, setFunds] = useState(false);
  const [crowd, setCrowd] = useState(true);

  const canvas = useRef<HTMLCanvasElement>(null);
  const bets = useRef<Bet[]>([]);
  const hover = useRef<{ col: number; row: number } | null>(null);
  const view = useRef<View | null>(null);
  const live = useRef({ assetId, stake, crowd });
  live.current = { assetId, stake, crowd };

  const asset = ASSETS.find((a) => a.id === assetId)!;

  // render loop
  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    let raf = 0;
    let center = 0;
    let lastAsset = "";

    const frame = () => {
      const { assetId, stake, crowd } = live.current;
      const a = ASSETS.find((x) => x.id === assetId)!;
      const history = feeds[a.id];
      const price = history.at(-1)!.p;
      const now = Date.now() / 1000;
      const dpr = window.devicePixelRatio || 1;
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (el.width !== W * dpr || el.height !== H * dpr) {
        el.width = W * dpr;
        el.height = H * dpr;
      }
      if (lastAsset !== assetId) {
        center = price;
        lastAsset = assetId;
      }
      center += (price - center) * 0.04;

      resolveBets(bets.current, feeds, now);

      const v: View = { W, H, now, center, nowX: Math.round(W * 0.39), asset: a };
      view.current = v;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw({ ctx, v, history, bets: bets.current, hover: hover.current, stake, crowd, me: ME });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [feeds]);

  // Alt+1..7 stake shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
      const i = Number(e.code.replace("Digit", "")) - 1;
      if (e.altKey && i >= 0 && i < STAKES.length) {
        e.preventDefault();
        setStake(STAKES[i]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pointCell = (e: React.PointerEvent) => {
    const v = view.current;
    if (!v) return null;
    const r = e.currentTarget.getBoundingClientRect();
    return cellAt(v, e.clientX - r.left, e.clientY - r.top);
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = pointCell(e);
    const ok = cell && view.current && cell.col >= firstBettableCol(view.current.now);
    hover.current = ok ? cell : null;
    e.currentTarget.style.cursor = ok ? "pointer" : "default";
  };

  const onTap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = pointCell(e);
    const v = view.current;
    if (!cell || !v || cell.col < firstBettableCol(v.now)) return;
    if (bets.current.some((b) => b.asset === assetId && b.col === cell.col && b.row === cell.row && b.status === "open")) return;
    if (getBalance() < stake) return setFunds(true);
    const price = feeds[assetId].at(-1)!.p;
    const lo = cell.row * asset.step;
    addBalance(-stake);
    bets.current.push({
      id: Date.now() + Math.random(),
      asset: assetId,
      col: cell.col,
      row: cell.row,
      amount: stake,
      mult: multiplier(price, lo, lo + asset.step, cell.col * COL_SEC - v.now, asset.vol),
      status: "open",
    });
  };

  return (
    <div className="trade">
      <canvas
        ref={canvas}
        className="trade-canvas"
        onPointerMove={onMove}
        onPointerLeave={() => (hover.current = null)}
        onPointerDown={onTap}
        style={{ "--cell": `${CELL}px` } as React.CSSProperties}
      />

      {menu && <div className="backdrop" onClick={() => setMenu(null)} />}

      {/* asset picker */}
      <div className="trade-tl">
        <button className="pill" aria-label={`Select asset, current asset ${assetId}`} onClick={() => setMenu(menu === "asset" ? null : "asset")}>
          <AssetIcon asset={asset} size={22} />
          {fmtUsd(prices[assetId])}
          <Chevron size={10} up={menu === "asset"} />
        </button>
        {menu === "asset" && (
          <div className="popover asset-menu" role="dialog">
            {ASSETS.map((a) => (
              <button
                key={a.id}
                className={`asset-row${a.id === assetId ? " active" : ""}`}
                disabled={a.soon}
                onClick={() => (setAssetId(a.id), setMenu(null))}
              >
                <AssetIcon asset={a} size={32} />
                <span className="asset-meta">
                  <b>
                    {a.id} {a.soon && <span className="soon">SOON</span>}
                  </b>
                  <span>{fmtUsd(prices[a.id])}</span>
                </span>
                {a.id === "???" && (
                  <span className="asset-crowd">
                    <span className="avatar-stack">
                      {[TRADERS[1], TRADERS[0], ME].map((u) => (
                        <Avatar key={u.handle} user={u} size={24} />
                      ))}
                    </span>
                    {TRADERS.length + 1}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* active traders */}
      <div className="trade-tr">
        <button className="pill" aria-label={`${TRADERS.length + 2} active traders`} onClick={() => setMenu(menu === "online" ? null : "online")}>
          <span className="avatar-stack">
            {TRADERS.slice(0, 3).map((u) => (
              <Avatar key={u.handle} user={u} size={22} />
            ))}
          </span>
          <span className="dot" />
          Online <span className="muted">{TRADERS.length + 2}</span>
        </button>
        {menu === "online" && (
          <div className="popover traders" role="dialog">
            <header>
              <span className="rose-title">Active traders</span>
              <button className={`auto${crowd ? " on" : ""}`} onClick={() => setCrowd((c) => !c)}>
                ☀ Auto
              </button>
            </header>
            {[...TRADERS, { ...ME, you: true }].map((u) => (
              <div key={u.handle} className="trader">
                <Avatar user={u} size={32} />
                <span className="trader-id">
                  <b>
                    {u.name} {"you" in u && <span className="you">You</span>}
                  </b>
                  <span className="muted">@{u.handle}</span>
                  <span className="trader-vol">
                    <b>{u.trades}</b> <span className="muted">({u.volume})</span>
                  </span>
                </span>
                <span className="trader-pnl">
                  <b>{(u.pnl! < 0 ? "-$" : u.pnl! > 0 ? "+$" : "$") + compact(Math.abs(u.pnl!))}</b>
                  <span className="muted">
                    {u.pnl! > 0 ? "+" : ""}
                    {u.pnlPct}%
                  </span>
                </span>
                <span className={`check${"you" in u ? " me" : ""}`} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* wallet */}
      <div className="trade-bl">
        <button className="pill" aria-label="Wallet balance" onClick={() => setFunds(true)}>
          <WalletIcon className="rose-ico" />
          {fmtUsd(balance)}
        </button>
      </div>

      {/* stake */}
      <div className="trade-br">
        {menu === "stake" && (
          <div className="popover stake-menu" role="dialog">
            {STAKES.map((s, i) => (
              <button key={s} className={`stake-row${s === stake ? " active" : ""}`} onClick={() => (setStake(s), setMenu(null))}>
                ${s}
                <kbd>Alt+{i + 1}</kbd>
              </button>
            ))}
          </div>
        )}
        <button className="pill" aria-label="Stake amount" onClick={() => setMenu(menu === "stake" ? null : "stake")}>
          <ChipsIcon className="rose-ico" />${stake}
        </button>
      </div>

      {funds && <AddFunds onClose={() => setFunds(false)} />}
    </div>
  );
}

const compact = (n: number) =>
  n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : n >= 100 ? n.toFixed(0) : n === 0 ? "0" : n.toFixed(n < 1 ? 2 : 1);

function resolveBets(list: Bet[], feeds: Record<string, Tick[]>, now: number) {
  for (const b of list) {
    if (b.status !== "open") continue;
    const t0 = b.col * COL_SEC;
    if (now < t0) continue;
    const a = ASSETS.find((x) => x.id === b.asset)!;
    const lo = b.row * a.step;
    if (touched(feeds[b.asset], t0, Math.min(now, t0 + COL_SEC) + 0.001, lo, lo + a.step)) {
      b.status = "won";
      addBalance(Math.round(b.amount * b.mult * 100) / 100);
    } else if (now >= t0 + COL_SEC) {
      b.status = "lost";
    }
  }
  // ponytail: drop bets that scrolled far off-screen so the list stays small
  if (list.length > 200) list.splice(0, list.length - 200);
}
