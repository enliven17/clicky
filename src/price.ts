import { useEffect, useState } from "react";
import type { Asset } from "./data";
import type { Tick } from "./grid";

const TICK_MS = 100;
const KEEP_SEC = 180;

// ponytail: simulated feed, smooth momentum walk (velocity is an AR(1)) with rare spikes;
// replace with the oracle/websocket feed. Long-run std-dev per sqrt(second) ~= asset.vol.
const DAMP = 0.86;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

type State = { p: number; v: number };

function step(asset: Asset, s: State): State {
  const k = (asset.vol * (1 - DAMP)) / Math.sqrt(1000 / TICK_MS);
  const spike = Math.random() < 0.002 ? (Math.random() - 0.5) * asset.step * 0.08 : 0;
  const v = s.v * DAMP + gauss() * k + spike;
  return { p: Math.max(asset.step, s.p + v), v };
}

function seed(asset: Asset, vel: Record<string, number>): Tick[] {
  const now = Date.now() / 1000;
  const out: Tick[] = [];
  let st: State = { p: asset.start, v: 0 };
  for (let t = now - 60; t <= now; t += TICK_MS / 1000) {
    st = step(asset, st);
    out.push({ t, p: st.p });
  }
  vel[asset.id] = st.v;
  return out;
}

const last = (feeds: Record<string, Tick[]>, id: string) => feeds[id][feeds[id].length - 1].p;

/** Live price history per asset. `feeds` is mutated in place for the canvas loop; `prices` is a throttled copy for the DOM. */
export function usePriceFeeds(assets: Asset[]) {
  const [state] = useState(() => {
    const vel: Record<string, number> = {};
    const feeds = Object.fromEntries(assets.map((a) => [a.id, seed(a, vel)]));
    return { feeds, vel };
  });
  const { feeds, vel } = state;
  const [prices, setPrices] = useState(() => Object.fromEntries(assets.map((a) => [a.id, last(feeds, a.id)])));

  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      const now = Date.now() / 1000;
      for (const a of assets) {
        const h = feeds[a.id];
        const st = step(a, { p: last(feeds, a.id), v: vel[a.id] });
        vel[a.id] = st.v;
        h.push({ t: now, p: st.p });
        while (h[0].t < now - KEEP_SEC) h.shift();
      }
      if (++n % 3 === 0) setPrices(Object.fromEntries(assets.map((a) => [a.id, last(feeds, a.id)])));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [assets, feeds, vel]);

  return { feeds, prices };
}
