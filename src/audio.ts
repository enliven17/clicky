import { useSyncExternalStore } from "react";

/**
 * All sound is synthesized with WebAudio: no audio files.
 * Music is a generative loop with three intensity levels (low / mid / high)
 * that follow trading activity, switched on bar boundaries.
 */

export type Track = { title: string; artist: string; bpm: number; root: number; prog: number[][] };

// root = MIDI note of the key; prog = chord tones (semitones from root) per bar
export const TRACKS: Track[] = [
  { title: "Neon Drift", artist: "Grid Sessions", bpm: 112, root: 57, prog: [[0, 3, 7], [-4, 0, 3], [-9, -5, -2], [-2, 2, 5]] },
  { title: "Night Shift", artist: "Grid Sessions", bpm: 100, root: 50, prog: [[0, 3, 7], [5, 8, 12], [-2, 2, 5], [3, 7, 10]] },
  { title: "Glass Tide", artist: "Grid Sessions", bpm: 120, root: 52, prog: [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]] },
];

type Settings = { sfx: number; music: number; playing: boolean; track: number };
const KEY = "binary.sound";
const load = (): Settings => {
  try {
    return { sfx: 0.8, music: 0.4, playing: true, track: 0, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { sfx: 0.8, music: 0.4, playing: true, track: 0 };
  }
};

let settings = load();
const subs = new Set<() => void>();
const emit = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* storage blocked */
  }
  subs.forEach((f) => f());
};
export const useSound = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => settings);

let ctx: AudioContext | null = null;
let sfxBus: GainNode;
let musicBus: GainNode;
let noiseBuf: AudioBuffer;

function ensure() {
  if (ctx) return ctx;
  ctx = new AudioContext();
  const comp = ctx.createDynamicsCompressor();
  comp.connect(ctx.destination);
  sfxBus = ctx.createGain();
  musicBus = ctx.createGain();
  sfxBus.gain.value = settings.sfx;
  musicBus.gain.value = settings.music;
  sfxBus.connect(comp);
  musicBus.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

/** Browsers only allow audio after a user gesture; call this from one. */
export function unlockAudio() {
  const c = ensure();
  if (c.state === "suspended") void c.resume();
  if (settings.playing) startMusic();
}

export function setSfxVolume(v: number) {
  settings = { ...settings, sfx: v };
  if (ctx) sfxBus.gain.setTargetAtTime(v, ctx.currentTime, 0.02);
  emit();
}

export function setMusicVolume(v: number) {
  settings = { ...settings, music: v };
  if (ctx) musicBus.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
  emit();
}

export function toggleMusic() {
  settings = { ...settings, playing: !settings.playing };
  emit();
  if (settings.playing) unlockAudio();
  else stopMusic();
}

export function skipTrack(dir: 1 | -1) {
  settings = { ...settings, track: (settings.track + dir + TRACKS.length) % TRACKS.length };
  emit();
  if (settings.playing && ctx) {
    stopMusic();
    startMusic();
  }
}

/* ---------------- synth voices ---------------- */

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function tone(out: AudioNode, t: number, freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; attack?: number; slideTo?: number; cutoff?: number } = {}) {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? "sine";
  o.frequency.setValueAtTime(freq, t);
  if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(opts.slideTo, t + dur);
  const vol = opts.vol ?? 0.3;
  const a = opts.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node: AudioNode = o;
  if (opts.cutoff) {
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = opts.cutoff;
    o.connect(f);
    node = f;
  }
  node.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(out: AudioNode, t: number, dur: number, opts: { vol?: number; type?: BiquadFilterType; freq?: number; sweepTo?: number; q?: number } = {}) {
  const c = ctx!;
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = opts.type ?? "highpass";
  f.frequency.setValueAtTime(opts.freq ?? 6000, t);
  if (opts.sweepTo) f.frequency.exponentialRampToValueAtTime(opts.sweepTo, t + dur);
  f.Q.value = opts.q ?? 0.7;
  const g = c.createGain();
  g.gain.setValueAtTime(opts.vol ?? 0.2, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.05);
}

/* ---------------- sound effects ---------------- */

export type Sfx = "tap" | "bet" | "win" | "bigWin" | "otherWin" | "decline" | "slideOn" | "slideOff" | "select";

export function play(name: Sfx) {
  if (!ctx || ctx.state !== "running" || settings.sfx <= 0) return;
  const t = ctx.currentTime + 0.005;
  const o = sfxBus;
  switch (name) {
    case "tap":
      tone(o, t, 1100, 0.07, { slideTo: 700, vol: 0.18 });
      break;
    case "select":
      tone(o, t, 740, 0.12, { type: "triangle", vol: 0.2 });
      tone(o, t + 0.06, 1110, 0.16, { type: "triangle", vol: 0.16 });
      break;
    case "bet":
      noise(o, t, 0.04, { vol: 0.25, freq: 3000 });
      tone(o, t, 520, 0.14, { type: "triangle", slideTo: 1040, vol: 0.28 });
      tone(o, t + 0.04, 1560, 0.12, { vol: 0.1 });
      break;
    case "win":
    case "bigWin": {
      const notes = name === "bigWin" ? [72, 76, 79, 84, 88, 91] : [72, 76, 79, 84];
      notes.forEach((n, i) => {
        tone(o, t + i * 0.055, hz(n), 0.35, { type: "triangle", vol: 0.22 });
        tone(o, t + i * 0.055, hz(n + 12), 0.25, { vol: 0.06 });
      });
      noise(o, t, name === "bigWin" ? 0.9 : 0.5, { vol: 0.08, freq: 7000 });
      tone(o, t, 110, 0.3, { slideTo: 55, vol: 0.35 });
      break;
    }
    case "otherWin":
      tone(o, t, hz(88), 0.18, { vol: 0.05 });
      tone(o, t + 0.05, hz(91), 0.2, { vol: 0.04 });
      break;
    case "decline":
      tone(o, t, 220, 0.18, { type: "square", slideTo: 140, vol: 0.08, cutoff: 1200 });
      tone(o, t + 0.12, 180, 0.2, { type: "square", slideTo: 110, vol: 0.08, cutoff: 1000 });
      break;
    case "slideOn":
      noise(o, t, 0.18, { vol: 0.12, type: "bandpass", freq: 800, sweepTo: 5000, q: 2 });
      break;
    case "slideOff":
      noise(o, t, 0.18, { vol: 0.12, type: "bandpass", freq: 5000, sweepTo: 800, q: 2 });
      break;
  }
}

/* ---------------- generative music ---------------- */

let timer = 0;
let step = 0;
let nextAt = 0;
let level = 0; // 0 low, 1 mid, 2 high
let wanted = 0;

/** 0 = low, 1 = mid, 2 = high. Applied on the next bar. */
export const setIntensity = (l: number) => (wanted = Math.max(0, Math.min(2, l)));

function startMusic() {
  if (!ctx || timer) return;
  step = 0;
  nextAt = ctx.currentTime + 0.1;
  timer = window.setInterval(schedule, 25);
}

function stopMusic() {
  clearInterval(timer);
  timer = 0;
}

function schedule() {
  const c = ctx!;
  const tr = TRACKS[settings.track];
  const s16 = 60 / tr.bpm / 4;
  while (nextAt < c.currentTime + 0.12) {
    playStep(tr, step, nextAt, s16);
    step = (step + 1) % 64;
    nextAt += s16;
  }
}

const ARP = [0, 1, 2, 1, 2, 0, 1, 2, 0, 2, 1, 2, 0, 1, 2, 1];
const LEAD = [7, -1, 5, -1, 3, -1, 2, 3, -1, 7, -1, 10, 7, -1, 5, -1];

function playStep(tr: Track, i: number, t: number, s16: number) {
  const o = musicBus;
  const bar = Math.floor(i / 16);
  const s = i % 16;
  if (s === 0) level = wanted;
  const chord = tr.prog[bar % tr.prog.length];

  // pad: every bar, all levels
  if (s === 0)
    chord.forEach((n) => {
      tone(o, t, hz(tr.root + n), s16 * 16, { type: "sawtooth", vol: 0.035, attack: 0.4, cutoff: 900 + level * 500 });
      tone(o, t, hz(tr.root + n + 12) * 1.003, s16 * 16, { type: "sine", vol: 0.025, attack: 0.5 });
    });
  // bass
  if (s % 4 === 0 || (level > 0 && s % 4 === 3))
    tone(o, t, hz(tr.root - 12 + chord[0]), s16 * (s % 4 === 3 ? 1 : 3), { type: "triangle", vol: 0.16, cutoff: 600 });
  // hats
  if (s % 2 === 0) noise(o, t, 0.03, { vol: s % 4 === 2 ? 0.05 : 0.025, freq: 8000 });
  if (level >= 1) {
    // kick
    if (s % 4 === 0) tone(o, t, 140, 0.18, { slideTo: 45, vol: 0.45 });
    // arp
    tone(o, t, hz(tr.root + 12 + chord[ARP[s]]), s16 * 0.9, { type: "triangle", vol: 0.05, cutoff: 3000 });
  }
  if (level >= 2) {
    // clap
    if (s === 4 || s === 12) noise(o, t, 0.12, { vol: 0.12, type: "bandpass", freq: 1500, q: 1 });
    // lead
    const n = LEAD[(s + bar * 3) % 16];
    if (n >= 0) tone(o, t, hz(tr.root + 24 + n), s16 * 1.6, { type: "square", vol: 0.025, cutoff: 2400 });
    if (s % 2 === 1) noise(o, t, 0.02, { vol: 0.03, freq: 10000 });
  }
}
