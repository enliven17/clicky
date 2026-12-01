import { useEffect, useRef, useState, type RefObject } from "react";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Adds `.in` to every [data-reveal] element inside `root` once it scrolls into view. */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const els = root.current?.querySelectorAll<HTMLElement>("[data-reveal]") ?? [];
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.18 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [root]);
}

/** 0..1 progress of `target` scrolling through the viewport of `scroller` (0 = its top hits the top). */
export function useScrollProgress(scroller: RefObject<HTMLElement | null>, target: RefObject<HTMLElement | null>) {
  const [p, setP] = useState(0);
  useEffect(() => {
    const sc = scroller.current;
    if (!sc) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const t = target.current;
      if (!t) return;
      const r = t.getBoundingClientRect();
      const total = r.height - sc.clientHeight;
      setP(total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    sc.addEventListener("scroll", onScroll, { passive: true });
    update();
    return () => {
      sc.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [scroller, target]);
  return p;
}

/** Counts from 0 to `to` the first time the element is visible. */
export function CountUp({ to, decimals = 0, prefix = "", suffix = "" }: { to: number; decimals?: number; prefix?: string; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [v, setV] = useState(reduced() ? to : 0);
  useEffect(() => {
    if (reduced()) return;
    const el = ref.current!;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const k = Math.min(1, (now - start) / 1400);
        setV(to * (1 - (1 - k) ** 3));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => (io.disconnect(), cancelAnimationFrame(raf));
  }, [to]);
  return (
    <span ref={ref}>
      {prefix}
      {v.toFixed(decimals)}
      {suffix}
    </span>
  );
}

const GLYPHS = "▖▗▘▙▚▛▜▝▞▟#%&*+=<>/";

/** Text that decodes through random glyphs whenever `text` changes. */
export function Scramble({ text }: { text: string }) {
  const [out, setOut] = useState(text);
  useEffect(() => {
    if (reduced()) return setOut(text);
    let frame = 0;
    const total = 18;
    const id = setInterval(() => {
      frame++;
      setOut(
        text
          .split("")
          .map((ch, i) => (ch === " " || ch === "\n" || i < (frame / total) * text.length ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0]))
          .join(""),
      );
      if (frame >= total) clearInterval(id);
    }, 32);
    return () => clearInterval(id);
  }, [text]);
  return <>{out}</>;
}

/** Slowly shifting pixel mosaic in brand shades (decorative). */
export function Mosaic({ cols = 18, rows = 10, palette = ["#1a1206", "#3a2610", "#6b4518", "#a86a1e", "#ffb547"] }: { cols?: number; rows?: number; palette?: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    c.width = cols;
    c.height = rows;
    const ctx = c.getContext("2d")!;
    const seed = Math.random() * 100;
    let raf = 0;
    const draw = (t: number) => {
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          // two moving blobs, quantized to the palette
          const a = Math.sin(x * 0.45 + t * 0.0004 + seed) + Math.cos(y * 0.6 - t * 0.0003);
          const b = Math.sin((x + y) * 0.25 + t * 0.0002);
          const v = (a + b + 3) / 6;
          ctx.fillStyle = palette[Math.min(palette.length - 1, Math.floor(v * v * palette.length))];
          ctx.fillRect(x, y, 1, 1);
        }
      if (!reduced()) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [cols, rows, palette]);
  return <canvas ref={ref} className="mosaic" aria-hidden />;
}
