import { useSyncExternalStore } from "react";

// ponytail: demo balance in localStorage; swap for the on-chain balance when a chain is wired in.
const KEY = "binary.balance";
const DEMO_START = 1000;

const read = () => {
  try {
    const v = Number(localStorage.getItem(KEY));
    return Number.isFinite(v) && localStorage.getItem(KEY) !== null ? v : DEMO_START;
  } catch {
    return DEMO_START;
  }
};

let balance = read();
const subs = new Set<() => void>();

export const getBalance = () => balance;

export const addBalance = (delta: number) => {
  balance = Math.round((balance + delta) * 100) / 100;
  try {
    localStorage.setItem(KEY, String(balance));
  } catch {
    /* storage blocked: keep in memory */
  }
  subs.forEach((f) => f());
};

export const useBalance = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    getBalance,
  );
