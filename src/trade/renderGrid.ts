import { COL_SEC, cellHash, multiplier, touched, type Tick } from "../grid";
import { fmtPrice, stepDigits, type Asset } from "../data";

export const CELL = 97; // default cell size in px; the view zooms it
export const MIN_CELL = 44;
export const MAX_CELL = 180;

export type Bet = {
  id: string;
  asset: string;
  col: number;
  row: number;
  amount: number;
  mult: number;
  status: "open" | "won" | "lost";
  resolvedAt?: number;
};

/** A win burst anchored to chart time/price so it scrolls with the grid. */
export type Fx = { t: number; p: number; born: number; amount: number; mine: boolean; big: boolean; seed: number };

export type View = {
  W: number;
  H: number;
  now: number;
  center: number;
  nowX: number;
  asset: Asset;
  cell: number; // px per grid cell, changed by zoom
};

export const xOfT = (v: View, t: number) => v.nowX + ((t - v.now) / COL_SEC) * v.cell;
export const yOfP = (v: View, p: number) => v.H / 2 - ((p - v.center) / v.asset.step) * v.cell;
export const tOfX = (v: View, x: number) => v.now + ((x - v.nowX) / v.cell) * COL_SEC;
export const pOfY = (v: View, y: number) => v.center + ((v.H / 2 - y) / v.cell) * v.asset.step;

// the swap stream runs ~5s behind the chain, so the first bettable column sits a full window past that
export const firstBettableCol = (now: number) => Math.floor(now / COL_SEC) + 3;

export function cellAt(v: View, x: number, y: number) {
  return { col: Math.floor(tOfX(v, x) / COL_SEC), row: Math.floor(pOfY(v, y) / v.asset.step) };
}

const rose = (a: number) => `rgba(255,90,31,${a})`; // accent red
const wine = (a: number) => `rgba(17,17,17,${a})`; // ink

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function cellRect(v: View, col: number, row: number) {
  const x = xOfT(v, col * COL_SEC);
  const y = yOfP(v, (row + 1) * v.asset.step);
  const pad = Math.max(2, v.cell * 0.03);
  return { x: x + pad, y: y + pad, w: v.cell - pad * 2, h: v.cell - pad * 2 };
}

function userGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, n: number, alpha: number) {
  ctx.fillStyle = wine(alpha * 0.7);
  ctx.beginPath();
  ctx.arc(x, y - 2.5, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y + 3.5, 4.4, 2.8, 0, Math.PI, 0);
  ctx.fill();
  ctx.font = "600 11px Inter Tight";
  ctx.textAlign = "left";
  ctx.fillText(String(n), x + 7, y + 4);
}

/** Font size that follows the zoom level, never unreadably small. */
const fs = (v: View, base: number) => Math.max(8, Math.round(base * Math.min(1.3, v.cell / CELL)));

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
  fx: Fx[];
  onCrowdHit: (key: string, t: number, p: number, amount: number) => void;
};

export function draw({ ctx, v, history, bets, hover, stake, crowd, fx, onCrowdHit }: DrawInput) {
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
    ctx.strokeStyle = wine(x > nowX ? 0.08 : 0.05);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let r = r0; r <= r1; r++) {
    const y = Math.round(yOfP(v, r * step)) + 0.5;
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, wine(0.05));
    g.addColorStop(nowX / W, wine(0.06));
    g.addColorStop(Math.min(1, (nowX + 40) / W), wine(0.08));
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  for (let c = c0; c <= c1; c++) {
    const x = xOfT(v, c * COL_SEC);
    ctx.fillStyle = wine(x > nowX ? 0.28 : 0.16);
    for (let r = r0; r <= r1; r++) ctx.fillRect(x - 1.5, yOfP(v, r * step) - 1.5, 3, 3);
  }

  // simulated crowd: other traders' cells
  if (crowd) {
    for (let c = c0; c <= c1; c++) {
      for (let r = priceRow - 5; r <= priceRow + 5; r++) {
        const h = cellHash(c, r);
        if (h > 0.09) continue;
        const { x, y, w, h: hh } = cellRect(v, c, r);
        const t0 = c * COL_SEC;
        const hitNow = t0 <= now && t0 + COL_SEC > now && touched(history, t0, now + 0.001, r * step, (r + 1) * step);
        if (hitNow) onCrowdHit(`${asset.id}:${c}:${r}`, t0 + COL_SEC / 2, (r + 0.5) * step, 5 + h * 60);
        if (hitNow) continue;
        if (t0 + COL_SEC < now) {
          if (t0 > history[0].t && touched(history, t0, t0 + COL_SEC, r * step, (r + 1) * step)) {
            ctx.fillStyle = wine(0.3);
            ctx.font = "500 17px Inter Tight";
            ctx.textAlign = "center";
            ctx.fillText(`+$${(5 + h * 60).toFixed(2)}`, x + w / 2, y + hh / 2 + 6);
          }
          continue;
        }
        roundRect(ctx, x, y, w, hh, 10);
        ctx.fillStyle = wine(0.025);
        ctx.fill();
        ctx.strokeStyle = wine(0.12);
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
      ctx.font = `500 ${fs(v, 14)}px Geist Mono`;
      ctx.fillText(fmtMult(m), x + w - 13, y + h - 6);
      ctx.font = `500 ${fs(v, 11)}px Geist Mono`;
      ctx.fillText("x", x + w - 4, y + h - 6);
    }
  }

  // hover
  if (hover && hover.col >= firstCol) {
    const { x, y, w, h } = cellRect(v, hover.col, hover.row);
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = rose(0.08);
    ctx.fill();
    ctx.strokeStyle = rose(0.8);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = rose(1);
    ctx.font = `500 ${fs(v, 16)}px Geist Mono`;
    ctx.textAlign = "center";
    ctx.fillText(`$${stake}`, x + w / 2, y + h / 2 + 5);
  }

  // my bets: glowing lime tiles
  for (const b of bets) {
    if (b.asset !== asset.id) continue;
    const { x, y, w, h } = cellRect(v, b.col, b.row);
    if (x > W || x + w < 0) continue;
    const age = b.resolvedAt ? (performance.now() - b.resolvedAt) / 1000 : 0;
    if (b.status === "won" && age > 0.35) continue; // replaced by the burst
    const winStart = b.col * COL_SEC;
    const winEnd = (b.col + 1) * COL_SEC;
    const pastWindow = b.status === "open" && v.now > winEnd + 0.5;
    const localHit = pastWindow && touched(history, winStart, winEnd, b.row * asset.step, (b.row + 1) * asset.step);
    const localMiss = pastWindow && !localHit;
    ctx.save();
    if (b.status === "lost") ctx.globalAlpha = Math.max(0.12, 1 - age * 1.5);
    else if (localMiss) ctx.globalAlpha = 0.22;
    else if (localHit) ctx.globalAlpha = 0.9;
    const pop = b.status === "won" ? 1 + age * 0.5 : 1;
    const cx = x + w / 2;
    const cy = y + h / 2;
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    roundRect(ctx, -w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 8);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 22;
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    const fill = b.status === "lost" || localMiss ? "#ecece8" : b.status === "won" || localHit ? "#111111" : "#ff5a1f";
    g.addColorStop(0, fill);
    g.addColorStop(1, fill);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = b.status === "lost" || localMiss ? "#9b9b95" : "#ffffff";
    ctx.textAlign = "center";
    ctx.font = `700 ${fs(v, 17)}px Inter Tight`;
    ctx.fillText(`$${b.amount}`, 0, 2);
    ctx.font = `600 ${fs(v, 10)}px Inter Tight`;
    ctx.globalAlpha *= 0.7;
    ctx.fillText(`${fmtMult(b.mult)}x`, 0, 17);
    ctx.restore();
  }

  // price line
  ctx.save();
  const lg = ctx.createLinearGradient(0, 0, nowX, 0);
  lg.addColorStop(0, "#d8d8d3");
  lg.addColorStop(Math.max(0, 1 - 160 / nowX), "#5c5c57");
  lg.addColorStop(1, "#111111");
  ctx.strokeStyle = lg;
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 10;
  ctx.beginPath();
  const pts: Array<{ x: number; y: number }> = [];
  let prevOff: { x: number; y: number } | null = null;
  for (const k of history) {
    const x = xOfT(v, k.t);
    const y = yOfP(v, k.p);
    if (x < -40) {
      prevOff = { x, y };
      continue;
    }
    if (pts.length === 0) {
      if (prevOff) {
        pts.push(prevOff);
      } else if (x > -20) {
        // Carry the earliest known price cleanly to the left edge so the line never floats in mid-air.
        pts.push({ x: -20, y });
      }
    }
    pts.push({ x, y });
  }
  if (pts.length === 0 && prevOff) {
    pts.push(prevOff, { x: nowX, y: prevOff.y });
  }
  if (pts.length > 0) {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5;
      const my = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const lastPt = pts[pts.length - 1];
    ctx.lineTo(lastPt.x, lastPt.y);
  }
  ctx.stroke();
  const hy = yOfP(v, price);
  const hx = xOfT(v, history.at(-1)!.t);
  // comet tail behind the head
  ctx.shadowBlur = 0;
  for (let i = history.length - 1, k = 0; i >= 0 && k < 14; i -= 2, k++) {
    const p = history[i];
    const tx = xOfT(v, p.t);
    const ty = yOfP(v, p.p);
    const r = 16 - k;
    const gr = ctx.createRadialGradient(tx, ty, 0, tx, ty, r);
    gr.addColorStop(0, rose(0.1 * (1 - k / 14)));
    gr.addColorStop(1, rose(0));
    ctx.fillStyle = gr;
    ctx.fillRect(tx - r, ty - r, r * 2, r * 2);
  }
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 14;
  ctx.fillStyle = "#ff5a1f";
  ctx.beginPath();
  ctx.arc(hx, hy, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawFx(ctx, v, fx);

  // price axis
  ctx.textAlign = "right";
  ctx.font = "13px Geist Mono";
  const digits = stepDigits(step);
  for (let r = r0; r <= r1; r++) {
    const y = yOfP(v, r * step);
    if (Math.abs(y - hy) < 18) continue;
    ctx.fillStyle = wine(0.5);
    ctx.fillText("$" + (r * step).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }), W - 20, y + 5);
  }
  const label = fmtPrice(price);
  const lw = ctx.measureText(label).width + 26;
  roundRect(ctx, W - 8 - lw, hy - 17, lw, 34, 17);
  ctx.fillStyle = "#ff5a1f";
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 16;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, W - 21, hy + 5);

  // time axis
  ctx.textAlign = "center";
  ctx.font = "12px Geist Mono";
  for (let c = c0; c <= c1; c++) {
    if (c % 2) continue;
    const x = xOfT(v, c * COL_SEC);
    ctx.fillStyle = "rgba(255,255,255,.9)";
    ctx.fillRect(x - 46, H - 47, 92, 22);
    ctx.fillStyle = wine(0.5);
    ctx.fillText(timeLabel(c * COL_SEC), x, H - 31);
  }
}

const LIME = "#ff5a1f"; // my wins
const FX_LIFE = 1.8;

/** Wobbly blob burst + rays + sparks + floating "+$X". Removes finished effects in place. */
function drawFx(ctx: CanvasRenderingContext2D, v: View, fx: Fx[]) {
  const nowMs = performance.now();
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    const age = (nowMs - f.born) / 1000;
    if (age > FX_LIFE) {
      fx.splice(i, 1);
      continue;
    }
    const x = xOfT(v, f.t);
    const y = yOfP(v, f.p);
    const color = f.mine ? LIME : "#9b9b95";
    const scale = f.mine ? (f.big ? 1.35 : 1) : 0.6;
    const k = Math.min(1, age / 0.45);
    const ease = 1 - (1 - k) ** 3;
    const fade = Math.max(0, 1 - age / 1.2);
    ctx.save();
    ctx.translate(x, y);

    if (fade > 0) {
      // blob
      const R = (22 + ease * 34) * scale;
      ctx.beginPath();
      for (let a = 0; a <= 64; a++) {
        const th = (a / 64) * Math.PI * 2;
        const wob = 1 + 0.13 * Math.sin(th * 5 + f.seed + age * 9) + 0.07 * Math.sin(th * 9 - age * 13);
        const px = Math.cos(th) * R * wob;
        const py = Math.sin(th) * R * wob;
        if (a) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.closePath();
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
      g.addColorStop(0, hexA(color, 0.85 * fade));
      g.addColorStop(1, hexA(color, 0.3 * fade));
      ctx.fillStyle = g;
      ctx.shadowColor = color;
      ctx.shadowBlur = 36 * fade;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = hexA(color, fade);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // rays
      ctx.strokeStyle = hexA(color, fade);
      ctx.lineWidth = 1.5;
      for (let r = 0; r < 10; r++) {
        const th = (r / 10) * Math.PI * 2 + f.seed;
        const r0 = R * 1.05 + ease * 6;
        const r1 = r0 + 10 * scale * fade;
        ctx.beginPath();
        ctx.moveTo(Math.cos(th) * r0, Math.sin(th) * r0);
        ctx.lineTo(Math.cos(th) * r1, Math.sin(th) * r1);
        ctx.stroke();
      }
    }

    // sparks
    const sparkColors = [color, "#111111", color, "#9b9b95"];
    for (let s = 0; s < 14; s++) {
      const th = s * 2.399 + f.seed;
      const sp = (60 + ((s * 37) % 50)) * scale;
      const px = Math.cos(th) * sp * age;
      const py = Math.sin(th) * sp * age + 40 * age * age;
      ctx.fillStyle = hexA(sparkColors[s % 4], Math.max(0, 1 - age / 1.1));
      ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
    }

    // amount text
    const ta = age < 1.1 ? 1 : Math.max(0, 1 - (age - 1.1) / 0.5);
    const rise = -14 - ease * 22;
    ctx.globalAlpha = ta * (f.mine ? 1 : 0.7);
    ctx.font = `800 ${Math.round((f.mine ? 22 : 15) * (f.big ? 1.2 : 1))}px Inter Tight`;
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#ffffff";
    const label = `+$${f.amount.toFixed(2)}`;
    ctx.strokeText(label, 0, rise - R0(scale));
    ctx.fillStyle = color;
    ctx.fillText(label, 0, rise - R0(scale));
    ctx.restore();
  }
}

const R0 = (scale: number) => 10 * scale;

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}
