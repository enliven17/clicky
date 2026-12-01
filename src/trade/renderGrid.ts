import { COL_SEC, cellHash, multiplier, touched, type Tick } from "../grid";
import type { Asset } from "../data";

export const CELL = 97;

export type Bet = {
  id: number;
  asset: string;
  col: number;
  row: number;
  amount: number;
  mult: number;
  status: "open" | "won" | "lost";
};

export type View = {
  W: number;
  H: number;
  now: number;
  center: number;
  nowX: number;
  asset: Asset;
};

export const xOfT = (v: View, t: number) => v.nowX + ((t - v.now) / COL_SEC) * CELL;
export const yOfP = (v: View, p: number) => v.H / 2 - ((p - v.center) / v.asset.step) * CELL;
export const tOfX = (v: View, x: number) => v.now + ((x - v.nowX) / CELL) * COL_SEC;
export const pOfY = (v: View, y: number) => v.center + ((v.H / 2 - y) / CELL) * v.asset.step;

export const firstBettableCol = (now: number) => Math.floor(now / COL_SEC) + 2;

export function cellAt(v: View, x: number, y: number) {
  return { col: Math.floor(tOfX(v, x) / COL_SEC), row: Math.floor(pOfY(v, y) / v.asset.step) };
}

const rose = (a: number) => `rgba(215,98,160,${a})`;
const wine = (a: number) => `rgba(153,109,125,${a})`;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function cellRect(v: View, col: number, row: number) {
  const x = xOfT(v, col * COL_SEC);
  const y = yOfP(v, (row + 1) * v.asset.step);
  return { x: x + 3, y: y + 3, w: CELL - 6, h: CELL - 6 };
}

function userGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, n: number, alpha: number) {
  ctx.fillStyle = rose(alpha);
  ctx.beginPath();
  ctx.arc(x, y - 2.5, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y + 3.5, 4.4, 2.8, 0, Math.PI, 0);
  ctx.fill();
  ctx.font = "600 11px DM Sans";
  ctx.textAlign = "left";
  ctx.fillText(String(n), x + 7, y + 4);
}

const fmtMult = (m: number) => (m >= 10 ? m.toFixed(1) : m.toFixed(2));

const timeLabel = (t: number) =>
  new Date(t * 1000).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });

export type DrawInput = {
  ctx: CanvasRenderingContext2D;
  v: View;
  history: Tick[];
  bets: Bet[];
  hover: { col: number; row: number } | null;
  stake: number;
  crowd: boolean;
  me: { name: string; color: string };
};

export function draw({ ctx, v, history, bets, hover, stake, crowd, me }: DrawInput) {
  const { W, H, now, asset, nowX } = v;
  const step = asset.step;
  const price = history.at(-1)!.p;
  const c0 = Math.floor(tOfX(v, 0) / COL_SEC) - 1;
  const c1 = Math.ceil(tOfX(v, W) / COL_SEC) + 1;
  const r0 = Math.floor(pOfY(v, H) / step) - 1;
  const r1 = Math.ceil(pOfY(v, 0) / step) + 1;
  const priceRow = Math.floor(price / step);
  const firstCol = firstBettableCol(now);

  ctx.clearRect(0, 0, W, H);

  // grid lines
  ctx.lineWidth = 1;
  for (let c = c0; c <= c1; c++) {
    const x = Math.round(xOfT(v, c * COL_SEC)) + 0.5;
    ctx.strokeStyle = x > nowX ? rose(0.16) : wine(0.1);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let r = r0; r <= r1; r++) {
    const y = Math.round(yOfP(v, r * step)) + 0.5;
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, wine(0.1));
    g.addColorStop(nowX / W, wine(0.12));
    g.addColorStop(Math.min(1, (nowX + 40) / W), rose(0.16));
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  for (let c = c0; c <= c1; c++) {
    const x = xOfT(v, c * COL_SEC);
    ctx.fillStyle = x > nowX ? rose(0.5) : wine(0.45);
    for (let r = r0; r <= r1; r++) ctx.fillRect(x - 1.5, yOfP(v, r * step) - 1.5, 3, 3);
  }

  // simulated crowd: other traders' cells
  if (crowd) {
    for (let c = c0; c <= c1; c++) {
      for (let r = priceRow - 5; r <= priceRow + 5; r++) {
        const h = cellHash(c, r + Math.round(asset.start));
        if (h > 0.09) continue;
        const { x, y, w, h: hh } = cellRect(v, c, r);
        const t0 = c * COL_SEC;
        if (t0 + COL_SEC < now) {
          if (t0 > history[0].t && touched(history, t0, t0 + COL_SEC, r * step, (r + 1) * step)) {
            ctx.fillStyle = rose(0.35);
            ctx.font = "500 17px DM Sans";
            ctx.textAlign = "center";
            ctx.fillText(`+$${(5 + h * 60).toFixed(2)}`, x + w / 2, y + hh / 2 + 6);
          }
          continue;
        }
        roundRect(ctx, x, y, w, hh, 10);
        ctx.fillStyle = wine(0.07);
        ctx.fill();
        ctx.strokeStyle = rose(0.22);
        ctx.stroke();
        userGlyph(ctx, x + w - 24, y + 14, 1 + Math.floor(h * 100) % 3, 0.55);
      }
    }
  }

  // multipliers
  ctx.textAlign = "right";
  for (let c = Math.max(c0, Math.floor(now / COL_SEC)); c <= c1; c++) {
    const t0 = c * COL_SEC;
    const alpha = c >= firstCol ? 0.8 : 0.3;
    for (let r = r0; r <= r1; r++) {
      const m = multiplier(price, r * step, (r + 1) * step, t0 - now, asset.vol);
      const { x, y, w, h } = cellRect(v, c, r);
      ctx.fillStyle = wine(alpha);
      ctx.font = "500 14px DM Sans";
      ctx.fillText(fmtMult(m), x + w - 13, y + h - 6);
      ctx.font = "500 11px DM Sans";
      ctx.fillText("x", x + w - 4, y + h - 6);
    }
  }

  // hover
  if (hover && hover.col >= firstCol) {
    const { x, y, w, h } = cellRect(v, hover.col, hover.row);
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = rose(0.14);
    ctx.fill();
    ctx.strokeStyle = rose(0.8);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = "700 16px DM Sans";
    ctx.textAlign = "center";
    ctx.fillText(`$${stake}`, x + w / 2, y + h / 2 + 5);
  }

  // my bets
  for (const b of bets) {
    if (b.asset !== asset.id) continue;
    const { x, y, w, h } = cellRect(v, b.col, b.row);
    if (x > W || x + w < 0) continue;
    roundRect(ctx, x, y, w, h, 10);
    if (b.status === "lost") {
      ctx.fillStyle = wine(0.08);
      ctx.fill();
      ctx.strokeStyle = wine(0.35);
      ctx.lineWidth = 1;
      ctx.stroke();
      continue;
    }
    const g = ctx.createRadialGradient(x + w * 0.25, y + h * 0.3, 4, x + w / 2, y + h / 2, w);
    g.addColorStop(0, b.status === "won" ? "#f6c5db" : "#e384b3");
    g.addColorStop(1, b.status === "won" ? "#d762a0" : "#6a2a4c");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rose(0.9);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.font = "700 15px DM Sans";
    const label = b.status === "won" ? `+$${(b.amount * b.mult).toFixed(2)}` : `$${b.amount}`;
    ctx.fillText(label, x + w / 2, y + h / 2 + 2);
    ctx.font = "500 12px DM Sans";
    ctx.fillStyle = "rgba(255,255,255,.75)";
    ctx.fillText(`${fmtMult(b.mult)}x`, x + w / 2, y + h / 2 + 20);
    // avatar badge
    ctx.beginPath();
    ctx.arc(x + w - 4, y + 4, 16, 0, Math.PI * 2);
    ctx.fillStyle = me.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#f3e6f1";
    ctx.stroke();
    ctx.fillStyle = "#2c1520";
    ctx.font = "700 14px DM Sans";
    ctx.fillText(me.name[0], x + w - 4, y + 9);
  }

  // price line
  ctx.save();
  const lg = ctx.createLinearGradient(0, 0, nowX, 0);
  lg.addColorStop(0, "#d762a0");
  lg.addColorStop(Math.max(0, 1 - 120 / nowX), "#e384b3");
  lg.addColorStop(1, "#ffffff");
  ctx.strokeStyle = lg;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = "round";
  ctx.shadowColor = rose(0.6);
  ctx.shadowBlur = 10;
  ctx.beginPath();
  let started = false;
  for (const k of history) {
    const x = xOfT(v, k.t);
    if (x < -20) continue;
    const y = yOfP(v, k.p);
    if (started) ctx.lineTo(x, y);
    else {
      ctx.moveTo(x, y);
      started = true;
    }
  }
  ctx.stroke();
  const hy = yOfP(v, price);
  const hx = xOfT(v, history.at(-1)!.t);
  ctx.shadowColor = "#fff";
  ctx.shadowBlur = 14;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(hx, hy, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // price axis
  ctx.textAlign = "right";
  ctx.font = "600 15px DM Sans";
  const digits = step < 1 ? 2 : 0;
  for (let r = r0; r <= r1; r++) {
    const y = yOfP(v, r * step);
    if (Math.abs(y - hy) < 18) continue;
    ctx.fillStyle = rose(0.95);
    ctx.fillText("$" + (r * step).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }), W - 20, y + 5);
  }
  const label = "$" + price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const lw = ctx.measureText(label).width + 26;
  roundRect(ctx, W - 8 - lw, hy - 17, lw, 34, 17);
  ctx.fillStyle = "#e384b3";
  ctx.shadowColor = rose(0.7);
  ctx.shadowBlur = 16;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#2c1520";
  ctx.fillText(label, W - 21, hy + 5);

  // time axis
  ctx.textAlign = "center";
  ctx.font = "500 14px DM Sans";
  for (let c = c0; c <= c1; c++) {
    if (c % 2) continue;
    const x = xOfT(v, c * COL_SEC);
    ctx.fillStyle = "rgba(38,17,27,.85)";
    ctx.fillRect(x - 46, H - 47, 92, 22);
    ctx.fillStyle = rose(0.9);
    ctx.fillText(timeLabel(c * COL_SEC), x, H - 31);
  }
}
