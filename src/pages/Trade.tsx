import { useEffect, useMemo, useRef, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../convex/_generated/api";
import { STAKES, fmtPrice, fmtUsd, userFromAddress } from "../data";
import { COL_SEC, multiplier } from "../grid";
import { useAssets, useLiveFeed } from "../market";
import { getOrCreateSessionKey, placeBetWithSession } from "../chain/session";
import { useWallet } from "../chain/wallet";
import { optimisticBalanceDelta, useVaultState } from "../store";
import { CELL, MAX_CELL, MIN_CELL, cellAt, draw, firstBettableCol, type Bet, type Fx, type View } from "../trade/renderGrid";
import { play, setIntensity, unlockAudio } from "../audio";
import { AssetIcon, Avatar } from "../components/Avatar";
import AddFunds from "../components/AddFunds";
import { ChipsIcon, Chevron } from "../components/icons";
import AssetMenu from "../trade/AssetMenu";
import "../trade/trade.css";

const LAST_MARKET = "clicky.market";
const errText = (err: unknown) =>
  err instanceof ConvexError ? String(err.data) : (err as Error)?.message?.split("\n")[0]?.slice(0, 140) || "Bet failed";

function savedMarket() {
  try {
    return localStorage.getItem(LAST_MARKET);
  } catch {
    return null;
  }
}

type Menu = "asset" | "stake" | "online" | null;

export default function Trade() {
  const assets = useAssets() ?? [];
  const wallet = useWallet();
  const vault = useVaultState();
  const requestQuote = useAction(api.quote.requestQuote);
  const registerBet = useAction(api.settle.registerBet);

  const playerBets = useQuery(
    api.bets.getPlayerBets,
    wallet.address ? { player: wallet.address } : "skip",
  );
  const recentBets = useQuery(api.bets.getRecentBets);

  const [assetId, setAssetId] = useState<string>(() => savedMarket() ?? "");
  const [stake, setStake] = useState(5);
  const [menu, setMenu] = useState<Menu>(null);
  const [fundsTab, setFundsTab] = useState<"Deposit" | "Withdraw" | "1-Click" | null>(null);
  const [crowd, setCrowd] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const localPending = useRef<Bet[]>([]);
  const betsRef = useRef<Bet[]>([]);
  const settledSeen = useRef(new Set<string>());
  const fx = useRef<Fx[]>([]);
  const crowdHits = useRef(new Set<string>());
  const hover = useRef<{ col: number; row: number } | null>(null);
  const view = useRef<View | null>(null);
  const cell = useRef(CELL);
  const live = useRef({ assetId, stake, crowd });
  live.current = { assetId, stake, crowd };

  // Touch pinch-to-zoom pointer tracking
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchDist = useRef<number | null>(null);
  const didPinch = useRef(false);

  const asset = assets.find((a) => a.id === assetId) ?? assets[0];
  const feed = useLiveFeed(asset);
  const liveRef = useRef({ asset, feed });
  liveRef.current = { asset, feed };

  const selectMarket = (pool: string) => {
    setAssetId(pool);
    setMenu(null);
    try {
      localStorage.setItem(LAST_MARKET, pool);
    } catch {
      /* storage blocked: the pick lasts this session only */
    }
  };

  // Sync Convex on-chain bets into canvas bet list + trigger win FX & balance refresh on settlement
  useEffect(() => {
    if (!playerBets) return;
    const mapped: Bet[] = [];
    let anyNewSettlement = false;

    for (const b of playerBets) {
      const status: Bet["status"] = b.status === "won" ? "won" : b.status === "lost" || b.status === "refunded" ? "lost" : "open";
      const mult = b.multiplierBps / 10_000;
      mapped.push({
        id: b.bet,
        asset: b.pool,
        col: b.col,
        row: b.row,
        amount: b.stake,
        mult,
        status,
        resolvedAt: b.settledAt ? performance.now() - Math.max(0, Date.now() - b.settledAt) : undefined,
      });

      if (status !== "open" && !settledSeen.current.has(b.bet)) {
        settledSeen.current.add(b.bet);
        // Only trigger audio/FX for freshly settled bets (within last 15s)
        if (b.settledAt && Date.now() - b.settledAt < 15_000) {
          anyNewSettlement = true;
          if (status === "won") {
            const a2 = liveRef.current.asset;
            const big = mult >= 5;
            if (a2 && b.pool === a2.id) {
              fx.current.push({
                t: (b.col + 0.5) * COL_SEC,
                p: (b.row + 0.5) * a2.step,
                born: performance.now(),
                amount: b.payout,
                mine: true,
                big,
                seed: Math.random() * 6,
              });
            }
            play(big ? "bigWin" : "win");
          }
        }
      }
    }

    // Drop optimistic pending entries that are now confirmed in Convex
    const confirmedKeys = new Set(mapped.map((m) => `${m.asset}:${m.col}:${m.row}`));
    localPending.current = localPending.current.filter((p) => !confirmedKeys.has(`${p.asset}:${p.col}:${p.row}`));
    betsRef.current = [...mapped, ...localPending.current];

    if (anyNewSettlement) {
      void vault.refresh();
    }
  }, [playerBets, vault]);

  // Real active traders aggregated from Convex recent on-chain bets
  const activeTraders = useMemo(() => {
    const map = new Map<string, { trades: number; volume: number; pnl: number }>();
    for (const b of recentBets ?? []) {
      const cur = map.get(b.player) ?? { trades: 0, volume: 0, pnl: 0 };
      cur.trades += 1;
      cur.volume += b.stake;
      if (b.status === "won") cur.pnl += b.payout - b.stake;
      else if (b.status === "lost") cur.pnl -= b.stake;
      map.set(b.player, cur);
    }
    return [...map.entries()].map(([addr, s]) =>
      userFromAddress(addr, {
        trades: s.trades,
        volume: `$${compact(s.volume)}`,
        pnl: Math.round(s.pnl * 100) / 100,
        pnlPct: s.volume > 0 ? Math.round((s.pnl / s.volume) * 1000) / 10 : 0,
      }),
    );
  }, [recentBets]);

  const openCount = (playerBets ?? []).filter((b) => b.status === "open").length + localPending.current.length;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Canvas render loop
  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    let raf = 0;
    let center = 0;
    let lastAsset = "";

    const frame = () => {
      const { stake, crowd } = live.current;
      const { asset: a, feed: f } = liveRef.current;
      const history = f.history;
      const latest = history[history.length - 1];
      if (!a || !latest) {
        raf = requestAnimationFrame(frame);
        return;
      }
      const price = latest.p;
      const now = Date.now() / 1000;
      const dpr = window.devicePixelRatio || 1;
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (el.width !== W * dpr || el.height !== H * dpr) {
        el.width = W * dpr;
        el.height = H * dpr;
      }
      if (lastAsset !== a.id || center === 0) {
        center = price;
        lastAsset = a.id;
      }
      center += (price - center) * 0.04;

      const openNow = betsRef.current.filter((b) => b.status === "open").length;
      setIntensity(openNow >= 4 ? 2 : openNow > 0 ? 1 : 0);

      const dynAsset = { ...a, vol: f.vol || a.vol };
      const v: View = { W, H, now, center, nowX: Math.round(W * (W < 640 ? 0.28 : 0.39)), asset: dynAsset, cell: cell.current };
      view.current = v;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw({
        ctx,
        v,
        history,
        bets: betsRef.current,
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
  }, []);

  // Desktop wheel / trackpad pinch zoom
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

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchDist.current = Math.hypot(a.x - b.x, a.y - b.y);
      didPinch.current = true;
      return;
    }
    if (e.pointerType === "mouse") {
      void handleTap(e);
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pointers.current.size === 2 && pinchDist.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const factor = dist / pinchDist.current;
      pinchDist.current = dist;
      cell.current = Math.min(MAX_CELL, Math.max(MIN_CELL, cell.current * factor));
      return;
    }
    const c = pointCell(e);
    const ok = c && view.current && c.col >= firstBettableCol(view.current.now);
    hover.current = ok ? c : null;
    e.currentTarget.style.cursor = ok ? "pointer" : "default";
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasSingleTouch = e.pointerType !== "mouse" && pointers.current.size === 1 && !didPinch.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) {
      pinchDist.current = null;
      didPinch.current = false;
    }
    if (wasSingleTouch) {
      void handleTap(e);
    }
  };

  const handleTap = async (e: React.PointerEvent<HTMLCanvasElement>) => {
    unlockAudio();
    const c = pointCell(e);
    const v = view.current;
    if (!c || !v || c.col < firstBettableCol(v.now)) return;

    if (!asset || feed.status !== "live") {
      play("decline");
      return setToast("Waiting for live swaps…");
    }
    if (!wallet.address) {
      play("slideOn");
      return void wallet.openWalletModal();
    }
    if (vault.vaultBalance < stake) {
      play("decline");
      return setFundsTab("Deposit");
    }
    if (!vault.session.active || stake > vault.session.maxStakeUsdc) {
      play("decline");
      return setFundsTab("1-Click");
    }

    const lo = c.row * asset.step;
    const estMult = multiplier(feed.price, lo, lo + asset.step, c.col * COL_SEC - v.now, feed.vol || asset.vol);

    // optimistic cell so the tap feels instant while the quote and transaction land
    const tempId = `pending-${Date.now()}-${Math.random()}`;
    const pendingBet: Bet = {
      id: tempId,
      asset: asset.id,
      col: c.col,
      row: c.row,
      amount: stake,
      mult: estMult,
      status: "open",
    };
    localPending.current = [...localPending.current, pendingBet];
    betsRef.current = [...betsRef.current, pendingBet];
    optimisticBalanceDelta(-stake);
    play("bet");

    try {
      const owner = wallet.address;
      const quote = await requestQuote({
        owner,
        authority: getOrCreateSessionKey(owner).publicKey.toBase58(),
        pool: asset.id,
        col: c.col,
        row: c.row,
        stakeUsdc: stake,
      });
      pendingBet.mult = quote.multiplier;
      const signature = await placeBetWithSession(owner, quote.tx);
      await registerBet({ bet: quote.bet, signature });
      void vault.refresh();
    } catch (err) {
      localPending.current = localPending.current.filter((b) => b.id !== tempId);
      betsRef.current = betsRef.current.filter((b) => b.id !== tempId);
      optimisticBalanceDelta(stake);
      play("decline");
      setToast(errText(err));
    }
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
        onPointerMove={onPointerMove}
        onPointerLeave={() => (hover.current = null)}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />

      {(!asset || feed.history.length === 0) && (
        <div className="trade-skel" role="status" aria-live="polite">
          <div className="skel-stage" aria-hidden>
            <div className="skel-hairlines" />
            <svg className="skel-wave" viewBox="0 0 800 320" preserveAspectRatio="none">
              <rect className="skel-hit-cell" x="488" y="88" width="96" height="72" rx="6" />
              <line className="skel-now-line" x1="360" y1="0" x2="360" y2="320" />
              <path
                className="skel-price-path"
                d="M 0 218 C 60 214, 96 176, 152 184 C 208 192, 240 132, 296 140 C 324 144, 344 128, 360 124"
              />
              <circle className="skel-price-ring" cx="360" cy="124" r="12" />
              <circle className="skel-price-dot" cx="360" cy="124" r="4.5" />
            </svg>
          </div>
          <div className="app-skel-status">
            <span className="skel-mark-loader" aria-hidden>
              <i /><i /><i />
              <i /><i className="c" /><i />
              <i /><i /><i />
            </span>
            <span className="label">Loading {asset?.symbol ?? "market"} swaps…</span>
          </div>
        </div>
      )}

      {menu && <div className="backdrop" onClick={() => toggleMenu(menu)} />}

      {toast && (
        <div className="trade-toast" role="alert">
          {toast}
        </div>
      )}

      {/* asset picker */}
      <div className="trade-tl">
        {asset && (
          <button className="pill" aria-label={`Select market, current ${asset.symbol}`} onClick={() => toggleMenu("asset")}>
            <AssetIcon asset={asset} size={22} />
            <span>{asset.symbol}</span>
            <span>{fmtPrice(feed.price)}</span>
            <Chevron size={10} up={menu === "asset"} />
          </button>
        )}
        {menu === "asset" && <AssetMenu assets={assets} current={asset?.id ?? ""} onSelect={selectMarket} />}
      </div>

      {/* active traders */}
      <div className="trade-bl">
        <button className="pill" aria-label={`${activeTraders.length} active traders`} onClick={() => toggleMenu("online")}>
          {activeTraders.length > 0 && (
            <span className="avatar-stack">
              {activeTraders.slice(0, 3).map((u) => (
                <Avatar key={u.handle} user={u} size={22} />
              ))}
            </span>
          )}
          <span className="dot" />
          <span className="hide-xs">On-chain</span> <span className="muted">{activeTraders.length}</span>
        </button>
        {menu === "online" && (
          <div className="popover traders" role="dialog">
            <header>
              <span className="rose-title">On-chain traders</span>
              <button className={`auto${crowd ? " on" : ""}`} onClick={() => (setCrowd((c) => !c), play("tap"))}>
                ☀ Crowd
              </button>
            </header>
            {activeTraders.length === 0 ? (
              <p className="muted small" style={{ margin: "10px 0" }}>
                No on-chain bets yet. Tap a cell to be first!
              </p>
            ) : (
              activeTraders.map((u) => {
                const isMe = wallet.address && u.address === wallet.address;
                return (
                  <div key={u.handle} className="trader">
                    <Avatar user={u} size={32} />
                    <span className="trader-id">
                      <b>
                        {u.name} {isMe && <span className="you">You</span>}
                      </b>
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
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* readout + wallet tile */}
      <div className="trade-tr">
        <dl className="stats" aria-label="Market status">
          <dt>Feed</dt>
          <dd>
            <b className="live">{feed.status === "live" ? "CoinGecko" : "Connecting"}</b>
          </dd>
          <dt>Window</dt>
          <dd>
            <b>5s</b>
          </dd>
          <dt>Open bets</dt>
          <dd>
            <b>{openCount}</b>
          </dd>
          <dt>1-Click</dt>
          <dd>
            <b style={{ color: vault.session.active ? "var(--up)" : "var(--ink-2)" }}>
              {vault.session.active ? "Ready" : "Off"}
            </b>
          </dd>
        </dl>
        <button
          className="wallet-tile"
          aria-label="Solana wallet"
          onClick={() => {
            play("slideOn");
            if (!wallet.address) {
              wallet.openWalletModal();
            } else {
              setFundsTab(!vault.session.active && vault.vaultBalance >= stake ? "1-Click" : "Deposit");
            }
          }}
        >
          <span className="label">{wallet.address ? (vault.session.active ? "1-Click Ready" : "Enable 1-Click") : "Solana devnet"}</span>
          <b>{wallet.address ? fmtUsd(vault.vaultBalance) : "Connect"}</b>
          <span className="label">{wallet.address ? "Deposit / Session +" : "Wallet +"}</span>
        </button>
      </div>

      {/* stake */}
      <div className="trade-br">
        {menu === "stake" && (
          <div className="popover stake-menu" role="dialog">
            {STAKES.map((s, i) => (
              <button key={s} className={`stake-row${s === stake ? " active" : ""}`} onClick={() => (setStake(s), setMenu(null), play("tap"))}>
                ${s}
                <kbd className="hide-xs">Alt+{i + 1}</kbd>
              </button>
            ))}
          </div>
        )}
        <button className="pill" aria-label="Stake amount" onClick={() => toggleMenu("stake")}>
          <ChipsIcon className="rose-ico" />${stake}
        </button>
      </div>

      {fundsTab && <AddFunds initialTab={fundsTab} onClose={() => setFundsTab(null)} />}
    </div>
  );
}

const compact = (n: number) =>
  n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : n >= 100 ? n.toFixed(0) : n === 0 ? "0" : n.toFixed(n < 1 ? 2 : 1);
