import { Connection, PublicKey } from "@solana/web3.js";

const cleanEnv = (v: unknown) => (typeof v === "string" ? v.replace(/^\uFEFF/, "").trim() : "");

export const CLUSTER = "devnet";
export const RPC_URL = cleanEnv(import.meta.env.VITE_SOLANA_RPC_URL) || "https://api.devnet.solana.com";
export const USDC_MINT = new PublicKey(
  cleanEnv(import.meta.env.VITE_USDC_MINT) || "GeSEHda7XL4HoRyjrr7vK7NhizPTfLi7SHykkKREei4K",
);

export const connection = new Connection(RPC_URL, "confirmed");

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=${CLUSTER}`;
export const explorerAddress = (addr: string) => `https://explorer.solana.com/address/${addr}?cluster=${CLUSTER}`;

export const shortAddr = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
