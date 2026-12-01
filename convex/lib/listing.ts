import type { PoolMeta } from "./coingecko";

/** Listing floor: thin pools are cheap to push around, which would let a player paint their own winning cell. */
export const MIN_LIQUIDITY_USD = 100_000;
export const MIN_TXNS_24H = 1_000;
export const HOUSE_MAX_PAYOUT = 10_000;
/** Total potential payout on a pool around one window is capped at a sliver of its depth. */
export const LIQUIDITY_PAYOUT_RATIO = 0.002;

export function listable(m: Pick<PoolMeta, "liquidityUsd" | "txns24h" | "price">) {
  return m.liquidityUsd >= MIN_LIQUIDITY_USD && m.txns24h >= MIN_TXNS_24H && m.price > 0;
}

export function payoutCap(liquidityUsd: number) {
  return Math.min(HOUSE_MAX_PAYOUT, liquidityUsd * LIQUIDITY_PAYOUT_RATIO);
}
