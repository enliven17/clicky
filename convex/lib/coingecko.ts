import { to18 } from "./decimal";

const BASE = "https://pro-api.coingecko.com/api/v3";
const NETWORK = "solana";

export type Trade = { t: number; p: number; p18: string; tx: string };

export type PoolMeta = {
  pool: string;
  name: string;
  symbol: string;
  baseToken: string;
  image?: string;
  dex: string;
  price: number;
  liquidityUsd: number;
  volume24h: number;
  change24h: number;
  txns24h: number;
};

async function cg<T>(path: string): Promise<T> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY not configured");
  const res = await fetch(`${BASE}${path}`, {
    headers: { accept: "application/json", "x-cg-pro-api-key": key },
  });
  if (!res.ok) throw new Error(`CoinGecko ${res.status} on ${path.split("?")[0]}`);
  return (await res.json()) as T;
}

type RawPool = {
  attributes: {
    address: string;
    name: string;
    base_token_price_usd: string;
    reserve_in_usd: string;
    volume_usd: { h24: string };
    price_change_percentage: { h24: string };
    transactions: { h24: { buys: number; sells: number } };
  };
  relationships: { base_token: { data: { id: string } }; dex: { data: { id: string } } };
};
type RawToken = { id: string; attributes: { address: string; symbol: string; image_url: string | null } };

function toMeta(p: RawPool, tokens: Map<string, RawToken>): PoolMeta {
  const a = p.attributes;
  const tokenId = p.relationships.base_token.data.id;
  const tok = tokens.get(tokenId);
  const image = tok?.attributes.image_url;
  return {
    pool: a.address,
    name: a.name,
    symbol: tok?.attributes.symbol ?? a.name.split(" / ")[0],
    baseToken: tok?.attributes.address ?? tokenId.replace(`${NETWORK}_`, ""),
    image: image && image !== "missing.png" ? image : undefined,
    dex: p.relationships.dex.data.id,
    price: Number(a.base_token_price_usd),
    liquidityUsd: Number(a.reserve_in_usd),
    volume24h: Number(a.volume_usd.h24),
    change24h: Number(a.price_change_percentage.h24),
    txns24h: a.transactions.h24.buys + a.transactions.h24.sells,
  };
}

function indexTokens(included?: RawToken[]) {
  return new Map((included ?? []).map((t) => [t.id, t]));
}

/** Up to 30 pools in one call (1 credit). */
export async function fetchPools(pools: string[]): Promise<PoolMeta[]> {
  if (pools.length === 0) return [];
  const j = await cg<{ data: RawPool[]; included?: RawToken[] }>(
    `/onchain/networks/${NETWORK}/pools/multi/${pools.slice(0, 30).join(",")}?include=base_token`,
  );
  const tokens = indexTokens(j.included);
  return j.data.map((p) => toMeta(p, tokens));
}

export async function searchPools(query: string): Promise<PoolMeta[]> {
  const j = await cg<{ data: RawPool[]; included?: RawToken[] }>(
    `/onchain/search/pools?query=${encodeURIComponent(query)}&network=${NETWORK}&include=base_token`,
  );
  const tokens = indexTokens(j.included);
  return j.data.map((p) => toMeta(p, tokens));
}

export async function trendingPools(): Promise<PoolMeta[]> {
  const j = await cg<{ data: RawPool[]; included?: RawToken[] }>(
    `/onchain/networks/${NETWORK}/trending_pools?include=base_token&duration=1h`,
  );
  const tokens = indexTokens(j.included);
  return j.data.map((p) => toMeta(p, tokens));
}

type RawTrade = {
  attributes: {
    block_timestamp: string;
    tx_hash: string;
    from_token_address: string;
    price_from_in_usd: string;
    price_to_in_usd: string;
    is_anomalous?: boolean;
  };
};

/** Latest (up to 300) on-chain swaps for a pool, priced in USD for the base token, oldest first. */
export async function fetchTrades(pool: string, baseToken: string): Promise<Trade[]> {
  const j = await cg<{ data: RawTrade[] }>(`/onchain/networks/${NETWORK}/pools/${pool}/trades`);
  const out: Trade[] = [];
  for (const { attributes: a } of j.data) {
    if (a.is_anomalous) continue;
    const priceStr = a.from_token_address === baseToken ? a.price_from_in_usd : a.price_to_in_usd;
    const t = Date.parse(a.block_timestamp) / 1000;
    const p = Number(priceStr);
    if (!Number.isFinite(t) || !(p > 0)) continue;
    out.push({ t, p, p18: to18(priceStr).toString(), tx: a.tx_hash });
  }
  return out.reverse();
}

/** A token's pools, most active first (1 credit). */
export async function fetchTokenPools(mint: string): Promise<PoolMeta[]> {
  const j = await cg<{ data: RawPool[]; included?: RawToken[] }>(
    `/onchain/networks/${NETWORK}/tokens/${mint}/pools?include=base_token&sort=h24_tx_count_desc`,
  );
  const tokens = indexTokens(j.included);
  return j.data.map((p) => toMeta(p, tokens));
}

/**
 * Swaps from all of a market's pools, merged oldest first. `reach[i]` is how far back pool i's 300-swap page
 * goes (0 when it returned fewer, i.e. its whole recent history).
 */
export async function fetchMarketTrades(members: string[], mint: string) {
  const perPool = await Promise.all(members.map((m) => fetchTrades(m, mint)));
  const reach = perPool.map((t) => (t.length >= 300 ? t[0].t : 0));
  return { trades: perPool.flat().sort((a, b) => a.t - b.t), reach };
}
