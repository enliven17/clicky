import { useEffect, useMemo, useState } from "react";
import { useAction } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../convex/_generated/api";
import { CATEGORY_LABEL, colorFor, displaySymbol, fmtPrice, type Asset, type AssetCategory } from "../data";
import { AssetIcon } from "../components/Avatar";
import { play } from "../audio";

type Found = {
  pool: string;
  baseToken: string;
  name: string;
  symbol: string;
  image?: string;
  price: number;
  liquidityUsd: number;
  volume24h: number;
  change24h: number;
};

const ORDER: AssetCategory[] = ["major", "meme", "stock", "long-tail"];

const compactUsd = (n: number) =>
  "$" + (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1e3)}k`);

function Change({ pct }: { pct: number }) {
  if (!Number.isFinite(pct)) return null;
  return (
    <span className="asset-change" style={{ color: pct >= 0 ? "var(--up)" : "var(--down, #d64545)" }}>
      {pct >= 0 ? "+" : ""}
      {pct.toFixed(1)}%
    </span>
  );
}

/**
 * Market picker: the curated board grouped by category, plus search across every Solana pool CoinGecko
 * indexes. Picking a search hit opens a live grid on that pool (liquidity floor enforced server-side).
 */
export default function AssetMenu({
  assets,
  current,
  onSelect,
}: {
  assets: Asset[];
  current: string;
  onSelect: (pool: string) => void;
}) {
  const search = useAction(api.feedActions.search);
  const addPool = useAction(api.feedActions.addPool);
  const refreshBoard = useAction(api.feedActions.refreshBoard);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [trending, setTrending] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    void refreshBoard({}).catch(() => {});
    let live = true;
    search({ query: "trending" })
      .then((r) => live && setTrending(r))
      .catch(() => live && setTrending([]));
    return () => {
      live = false;
    };
  }, [refreshBoard, search]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setFound(null);
      return;
    }
    let live = true;
    const id = setTimeout(() => {
      setBusy("search");
      search({ query: term })
        .then((r) => live && setFound(r))
        .catch(() => live && setFound([]))
        .finally(() => live && setBusy(null));
    }, 350);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [q, search]);

  const groups = useMemo(
    () => ORDER.map((c) => [c, assets.filter((a) => a.category === c)] as const).filter(([, list]) => list.length),
    [assets],
  );

  const extraTrending = useMemo(
    () => (trending ?? []).filter((f) => !assets.some((a) => a.id === f.baseToken)),
    [trending, assets],
  );

  const open = async (f: Found) => {
    setBusy(f.pool);
    setErr(null);
    try {
      const market = await addPool({ pool: f.pool });
      play("select");
      onSelect(market.pool);
    } catch (e) {
      setErr(e instanceof ConvexError ? String(e.data) : "Could not open this market");
      play("decline");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="popover asset-menu" role="dialog" aria-label="Choose a Solana market">
      <div className="asset-search">
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search any Solana token…"
          aria-label="Search Solana tokens"
        />
        <button className={`auto${q === "trending" ? " on" : ""}`} onClick={() => setQ(q === "trending" ? "" : "trending")}>
          🔥 Trending
        </button>
      </div>
      {err && <p className="asset-err small">{err}</p>}

      {found ? (
        <div className="asset-group">
          <span className="label muted">{busy === "search" ? "Searching CoinGecko…" : `${found.length} liquid pools`}</span>
          {found.map((f) => {
            const listed = assets.some((a) => a.id === f.baseToken);
            const sym = displaySymbol(f.symbol);
            return (
              <button key={f.pool} className="asset-row" disabled={busy === f.pool} onClick={() => void open(f)}>
                <AssetIcon asset={{ symbol: sym, image: f.image, color: colorFor(f.pool) }} size={32} />
                <span className="asset-meta">
                  <b>{sym}</b>
                  <span>
                    {fmtPrice(f.price)} <Change pct={f.change24h} />
                  </span>
                </span>
                <span className="label muted asset-side">
                  {busy === f.pool ? "Opening…" : listed ? "Open" : `liq ${compactUsd(f.liquidityUsd)}`}
                </span>
              </button>
            );
          })}
          {!busy && found.length === 0 && (
            <p className="muted small">No pool with enough liquidity. Try the token symbol or mint address.</p>
          )}
        </div>
      ) : (
        <>
          {groups.map(([cat, list]) => (
            <div key={cat} className="asset-group">
              <span className="label muted">{CATEGORY_LABEL[cat]}</span>
              {list.map((a) => (
                <button
                  key={a.id}
                  className={`asset-row${a.id === current ? " active" : ""}`}
                  onClick={() => (onSelect(a.id), play("select"))}
                >
                  <AssetIcon asset={a} size={32} />
                  <span className="asset-meta">
                    <b>{a.symbol}</b>
                    <span>
                      {fmtPrice(a.price)} <Change pct={a.change24h} />
                    </span>
                  </span>
                  <span className="label muted asset-side">vol {compactUsd(a.volume24h)}</span>
                </button>
              ))}
            </div>
          ))}
          {(trending === null || extraTrending.length > 0) && (
            <div className="asset-group">
              <span className="label muted">Trending on Solana</span>
              {trending === null
                ? [0, 1, 2].map((i) => (
                    <div key={i} className="asset-row" aria-hidden>
                      <span className="skel" style={{ width: 32, height: 32, borderRadius: 4, flexShrink: 0 }} />
                      <span className="asset-meta" style={{ gap: 6 }}>
                        <span className="skel" style={{ width: 64, height: 12 }} />
                        <span className="skel" style={{ width: 96, height: 10 }} />
                      </span>
                    </div>
                  ))
                : extraTrending.map((f) => {
                    const sym = displaySymbol(f.symbol);
                    return (
                      <button key={f.pool} className="asset-row" disabled={busy === f.pool} onClick={() => void open(f)}>
                        <AssetIcon asset={{ symbol: sym, image: f.image, color: colorFor(f.pool) }} size={32} />
                        <span className="asset-meta">
                          <b>{sym}</b>
                          <span>
                            {fmtPrice(f.price)} <Change pct={f.change24h} />
                          </span>
                        </span>
                        <span className="label muted asset-side">
                          {busy === f.pool ? "Opening…" : `vol ${compactUsd(f.volume24h)}`}
                        </span>
                      </button>
                    );
                  })}
            </div>
          )}
        </>
      )}
      <p className="asset-credit muted">Prices: live swaps across each token's top Solana pools, via CoinGecko API</p>
    </div>
  );
}
