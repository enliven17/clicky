"use node";

import { randomUUID } from "node:crypto";
import WebSocket from "ws";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { to18 } from "./lib/decimal";

const URL = "wss://stream.coingecko.com/v1";
const CHANNEL = JSON.stringify({ channel: "OnchainTrade" });
const FLUSH_MS = 400;
const RUN_MS = 8.5 * 60_000; // node actions cap at 10 minutes; the next run picks up from here
const IDLE_MS = 30_000;
const HANDOFF_LEAD_MS = 45_000; // successor starts this long before the run ends, so coverage never breaks
const HANDOFF_WAIT_MS = 20_000;
/** Seconds after subscribing before swaps count for settlement (backlog replay finishes well within this). */
export const WARMUP_SEC = 90;

type Trade = { pool: string; t: number; p: number; p18: string; tx: string };

/** CoinGecko OnchainTrade (G2) frame: pa = pool address, pu = base token USD price, t = block time ms. */
type G2 = { c: "G2"; n: string; pa: string; pu: number; t: number; tx: string };

/**
 * Single long-lived CoinGecko WebSocket shared by every viewer. Holds a lease so only one run streams,
 * subscribes to whatever pools are being watched, and flushes swaps into Convex every few hundred ms.
 * Node actions are capped at 10 minutes, so each run hands over to a successor that is already
 * subscribed before it stops: live coverage (and fast settlement) survives the rotation.
 */
export const run = internalAction({
  args: { predecessor: v.optional(v.string()) },
  handler: async (ctx, { predecessor }): Promise<void> => {
    const key = process.env.COINGECKO_API_KEY;
    if (!key) throw new Error("COINGECKO_API_KEY not configured");
    const runId = randomUUID();
    const standby = predecessor ? await ctx.runMutation(internal.feed.claimSuccession, { runId, predecessor }) : false;
    if (!standby && !(await ctx.runMutation(internal.feed.claimLease, { runId }))) return;

    const ws = new WebSocket(`${URL}?x_cg_pro_api_key=${encodeURIComponent(key)}`);
    const buffer: Trade[] = [];
    const subscribed = new Set<string>();
    const pending = new Set<string>();
    const covered: Array<{ pool: string; from: number }> = [];
    const dropped: string[] = [];
    let ready = false;
    let closed = false;

    const send = (pools: string[], action: "set_pools" | "unset_pools") =>
      ws.send(
        JSON.stringify({
          command: "message",
          identifier: CHANNEL,
          data: JSON.stringify({ "network_id:pool_addresses": pools.map((p) => `solana:${p}`), action }),
        }),
      );

    ws.on("open", () => ws.send(JSON.stringify({ command: "subscribe", identifier: CHANNEL })));
    ws.on("close", () => (closed = true));
    ws.on("error", (err) => {
      console.error("coingecko stream error:", err.message);
      closed = true;
    });
    ws.on("message", (raw) => {
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (m.type === "confirm_subscription") {
        ready = true;
      } else if (m.c === "G2") {
        const g = m as unknown as G2;
        if (g.n !== "solana" || !(g.pu > 0) || !subscribed.has(g.pa)) return;
        buffer.push({ pool: g.pa, t: g.t / 1000, p: g.pu, p18: to18(g.pu).toString(), tx: g.tx });
      } else if (m.code === 2000 && typeof m.message === "string") {
        const pool = /Subscription is successful for solana:(\w+)/.exec(m.message)?.[1];
        if (pool && pending.delete(pool)) {
          subscribed.add(pool);
          // a new subscription replays ~1 min of backlog first; trust it for settlement only after warm-up
          covered.push({ pool, from: Math.ceil(Date.now() / 1000) + WARMUP_SEC });
        }
      }
    });

    const deadline = Date.now() + RUN_MS;
    let lastBusy = Date.now();
    let successorScheduled = false;
    try {
      if (standby) {
        // subscribe to everything the current run streams, then take over the lease
        const { targets } = await ctx.runQuery(internal.feed.streamTargets, {});
        const waitUntil = Date.now() + HANDOFF_WAIT_MS;
        while (!ready && !closed && Date.now() < waitUntil) await new Promise((r) => setTimeout(r, 100));
        if (targets.length) {
          targets.forEach((p) => pending.add(p));
          send(targets, "set_pools");
        }
        while (pending.size > 0 && !closed && Date.now() < waitUntil) await new Promise((r) => setTimeout(r, 100));
        if (closed || !(await ctx.runMutation(internal.feed.completeHandoff, { runId }))) return;
      }
      while (!closed && Date.now() < deadline) {
        if (!successorScheduled && Date.now() > deadline - HANDOFF_LEAD_MS) {
          successorScheduled = true;
          await ctx.scheduler.runAfter(0, internal.streamer.run, { predecessor: runId });
        }
        await new Promise((r) => setTimeout(r, FLUSH_MS));
        const res = await ctx.runMutation(internal.feed.ingestStream, {
          runId,
          trades: buffer.splice(0),
          alive: [...subscribed],
          covered: covered.splice(0),
          dropped: dropped.splice(0),
        });
        if (res.stop) break;
        if (!ready) continue;

        const want = new Set(res.targets);
        if (want.size > 0) lastBusy = Date.now();
        else if (Date.now() - lastBusy > IDLE_MS) break;

        const add = [...want].filter((p) => !subscribed.has(p) && !pending.has(p));
        const remove = [...subscribed].filter((p) => !want.has(p));
        if (add.length) {
          add.forEach((p) => pending.add(p));
          send(add, "set_pools");
        }
        if (remove.length) {
          remove.forEach((p) => subscribed.delete(p));
          dropped.push(...remove);
          send(remove, "unset_pools");
        }
      }
    } finally {
      ws.close();
      const { resume } = await ctx.runMutation(internal.feed.releaseLease, { runId });
      if (resume) await ctx.scheduler.runAfter(closed ? 2_000 : 0, internal.streamer.run, {});
    }
  },
});
