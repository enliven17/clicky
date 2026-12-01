import { useEffect, useRef, useState } from "react";
import { ASSETS, ME, STAKES, TRADERS, fmtUsd, type AssetId } from "../data";
import { COL_SEC, multiplier, touched, type Tick } from "../grid";
import { usePriceFeeds } from "../price";
import { addBalance, getBalance, useBalance } from "../store";
import { CELL, MAX_CELL, MIN_CELL, cellAt, draw, firstBettableCol, type Bet, type Fx, type View } from "../trade/renderGrid";
import { play, setIntensity, unlockAudio } from "../audio";
import { AssetIcon, Avatar } from "../components/Avatar";
import AddFunds from "../components/AddFunds";
import { ChipsIcon, Chevron } from "../components/icons";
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
  const fx = useRef<Fx[]>([]);
  const crowdHits = useRef(new Set<string>());
  const hover = useRef<{ col: number; row: number } | null>(null);
  const view = useRef<View | null>(null);
  const cell = useRef(CELL);
  const live = useRef({ assetId, stake, crowd });
  live.current = { assetId, stake, crowd };

  const asset = ASSETS.find((a) => a.id === assetId)!;

  const [openCount, setOpenCount] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setOpenCount(bets.current.filter((b) => b.status === "open").length), 300);
    return () => clearInterval(id);
  }, []);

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

      for (const b of resolveBets(bets.current, feeds, now)) {
        const a2 = ASSETS.find((x) => x.id === b.asset)!;
        const big = b.mult >= 5;
        if (b.asset === assetId)
          fx.current.push({ t: (b.col + 0.5) * COL_SEC, p: (b.row + 0.5) * a2.step, born: performance.now(), amount: b.amount * b.mult, mine: true, big, seed: Math.random() * 6 });
        play(big ? "bigWin" : "win");
      }
      setIntensity(bets.current.filter((b) => b.status === "open").length >= 4 ? 2 : bets.current.some((b) => b.status === "open") ? 1 : 0);

      const v: View = { W, H, now, center, nowX: Math.round(W * 0.39), asset: a, cell: cell.current };
      view.current = v;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw({
        ctx,
        v,
        history,
        bets: bets.current,
        hover: hover.current,
        stake,
        crowd,
        fx: fx.current,
        onCrowdHit: (key, t, p, amount) => {
          if (crowdHits.current.has(key)) return;
          crowdHits.current.add(key);
          if (crowdHits.current.size > 500) crowdHits.current.clear();
          fx.current.push({ t, p, born: performance.now(), amount, mine: false, big: false, seed: Math.random() * 6 });
          play("otherWin");
        },
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [feeds]);

  // wheel / trackpad pinch zooms the grid on both axes
  useEffect(() => {
    const el = canvas.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      cell.current = Math.min(MAX_CELL, Math.max(MIN_CELL, cell.current * factor));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Alt+1..7 stake shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
      const i = Number(e.code.replace("Digit", "")) - 1;
      if (e.altKey && i >= 0 && i < STAKES.length) {
        e.preventDefault();
        setStake(STAKES[i]);
        play("tap");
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
    unlockAudio();
    const cell = pointCell(e);
    const v = view.current;
    if (!cell || !v || cell.col < firstBettableCol(v.now)) return;
    if (getBalance() < stake) {
      play("decline");
      return setFunds(true);
    }
    // tapping an open bet again stacks the stake onto it
    const open = bets.current.find((b) => b.asset === assetId && b.col === cell.col && b.row === cell.row && b.status === "open");
    if (open) {
      addBalance(-stake);
      open.amount = Math.round((open.amount + stake) * 100) / 100;
      return play("bet");
    }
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
    play("bet");
  };

  const toggleMenu = (m: Menu) => {
    play(menu === m ? "slideOff" : "slideOn");
    setMenu(menu === m ? null : m);
  };

  return (
    <div className="trade">
      <canvas
        ref={canvas}
        className="trade-canvas"
        onPointerMove={onMove}
        onPointerLeave={() => (hover.current = null)}
        onPointerDown={onTap}
      />

      {menu && <div className="backdrop" onClick={() => toggleMenu(menu)} />}

      {/* asset picker */}
      <div className="trade-tl">
        <button className="pill" aria-label={`Select asset, current asset ${assetId}`} onClick={() => toggleMenu("asset")}>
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
                onClick={() => (setAssetId(a.id), setMenu(null), play("select"))}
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
      <div className="trade-bl">
        <button className="pill" aria-label={`${TRADERS.length + 2} active traders`} onClick={() => toggleMenu("online")}>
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
              <button className={`auto${crowd ? " on" : ""}`} onClick={() => (setCrowd((c) => !c), play("tap"))}>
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

      {/* readout + wallet tile */}
      <div className="trade-tr">
        <dl className="stats" aria-label="Market status">
          <dt>Price</dt>
          <dd>
            <b>{fmtUsd(prices[assetId])}</b>
          </dd>
          <dt>Window</dt>
          <dd>
            <b>5s</b>
          </dd>
          <dt>Open bets</dt>
          <dd>
            <b>{openCount}</b>
          </dd>
          <dt>Status</dt>
          <dd>
            <b className="live">Live</b>
          </dd>
        </dl>
        <button className="wallet-tile" aria-label="Wallet balance" onClick={() => (setFunds(true), play("slideOn"))}>
          <span className="label">Wallet</span>
          <b>{fmtUsd(balance)}</b>
          <span className="label">Add funds +</span>
        </button>
      </div>

      {/* stake */}
      <div className="trade-br">
        {menu === "stake" && (
          <div className="popover stake-menu" role="dialog">
            {STAKES.map((s, i) => (
              <button key={s} className={`stake-row${s === stake ? " active" : ""}`} onClick={() => (setStake(s), setMenu(null), play("tap"))}>
                ${s}
                <kbd>Alt+{i + 1}</kbd>
              </button>
            ))}
          </div>
        )}
        <button className="pill" aria-label="Stake amount" onClick={() => toggleMenu("stake")}>
          <ChipsIcon className="rose-ico" />${stake}
        </button>
      </div>

      {funds && <AddFunds onClose={() => setFunds(false)} />}
    </div>
  );
}

const compact = (n: number) =>
  n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : n >= 100 ? n.toFixed(0) : n === 0 ? "0" : n.toFixed(n < 1 ? 2 : 1);

/** Settles open bets against the feed; returns the bets that just won. */
function resolveBets(list: Bet[], feeds: Record<string, Tick[]>, now: number) {
  const won: Bet[] = [];
  for (const b of list) {
    if (b.status !== "open") continue;
    const t0 = b.col * COL_SEC;
    if (now < t0) continue;
    const a = ASSETS.find((x) => x.id === b.asset)!;
    const lo = b.row * a.step;
    if (touched(feeds[b.asset], t0, Math.min(now, t0 + COL_SEC) + 0.001, lo, lo + a.step)) {
      b.status = "won";
      b.resolvedAt = performance.now();
      addBalance(Math.round(b.amount * b.mult * 100) / 100);
      won.push(b);
    } else if (now >= t0 + COL_SEC) {
      b.status = "lost";
      b.resolvedAt = performance.now();
    }
  }
  // ponytail: drop old bets so the list stays small
  if (list.length > 200) list.splice(0, list.length - 200);
  return won;
}
