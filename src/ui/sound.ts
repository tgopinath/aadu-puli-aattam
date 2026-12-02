/** Original synthesized sound effects and a soft pentatonic music loop (Web Audio, no assets). */
import { store } from './store';

let ac: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let musicTimer: ReturnType<typeof setInterval> | null = null;

function ctx() {
  if (!ac) {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    master = ac.createGain();
    master.connect(ac.destination);
    musicGain = ac.createGain();
    musicGain.gain.value = 0.18;
    musicGain.connect(master);
  }
  master!.gain.value = store.get().settings.volume;
  if (ac.state === 'suspended') void ac.resume();
  return ac;
}

function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; delay?: number; slide?: number; dest?: AudioNode } = {}) {
  const a = ctx();
  if (!a) return;
  const t = a.currentTime + (opts.delay ?? 0);
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, t);
  if (opts.slide) o.frequency.exponentialRampToValueAtTime(opts.slide, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(opts.gain ?? 0.25, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(opts.dest ?? master!);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur: number, gain = 0.2, freq = 900, delay = 0) {
  const a = ctx();
  if (!a) return;
  const t = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(master!);
  src.start(t);
}

const SFX = {
  click: () => tone(880, 0.05, { type: 'triangle', gain: 0.08 }),
  select: () => tone(660, 0.08, { type: 'triangle', gain: 0.15 }),
  place: () => {
    noise(0.08, 0.35, 500);
    tone(220, 0.12, { type: 'sine', gain: 0.25 });
  },
  goatMove: () => {
    noise(0.05, 0.2, 1400);
    noise(0.05, 0.15, 1200, 0.08);
  },
  tigerMove: () => {
    noise(0.12, 0.25, 300);
    tone(110, 0.15, { type: 'triangle', gain: 0.18 });
  },
  capture: () => {
    tone(180, 0.35, { type: 'sawtooth', gain: 0.18, slide: 70 });
    noise(0.25, 0.4, 250, 0.05);
  },
  invalid: () => tone(160, 0.14, { type: 'square', gain: 0.08 }),
  turn: () => tone(990, 0.09, { type: 'sine', gain: 0.07 }),
  start: () => [392, 523, 659].forEach((f, i) => tone(f, 0.3, { type: 'triangle', gain: 0.15, delay: i * 0.09 })),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.4, { type: 'triangle', gain: 0.18, delay: i * 0.12 })),
  lose: () => [392, 349, 311, 262].forEach((f, i) => tone(f, 0.45, { type: 'sine', gain: 0.15, delay: i * 0.16 })),
};

export type Sfx = keyof typeof SFX;

export function play(s: Sfx) {
  if (!store.get().settings.sound) return;
  try {
    SFX[s]();
  } catch {
    /* audio blocked */
  }
}

const VIBES: Partial<Record<Sfx, number | number[]>> = { place: 12, capture: [30, 40, 60], invalid: [20, 30, 20], win: [40, 60, 120], select: 8 };

export function buzz(s: Sfx) {
  if (!store.get().settings.vibration || !navigator.vibrate) return;
  const p = VIBES[s];
  if (p) navigator.vibrate(p);
}

export function fx(s: Sfx) {
  play(s);
  buzz(s);
}

// Carnatic-flavoured pentatonic (Mohanam: S R2 G3 P D2) plucked over a tanpura-like drone.
const SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3];

export function syncMusic() {
  const on = store.get().settings.music;
  if (!on) {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
    return;
  }
  if (musicTimer) return;
  const a = ctx();
  if (!a) return;
  let step = 0;
  const beat = () => {
    if (step % 8 === 0) {
      tone(130.8, 3.2, { type: 'sine', gain: 0.22, dest: musicGain! });
      tone(196, 3.2, { type: 'sine', gain: 0.12, dest: musicGain!, delay: 0.8 });
    }
    if (Math.random() < 0.7) {
      const f = SCALE[Math.floor(Math.random() * SCALE.length)];
      tone(f, 0.9, { type: 'triangle', gain: 0.16, dest: musicGain! });
    }
    step++;
  };
  beat();
  musicTimer = setInterval(beat, 420);
}

export function unlockAudio() {
  ctx();
  syncMusic();
}
