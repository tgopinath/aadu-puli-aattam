import { useSyncExternalStore } from 'react';
import type { Reason, Side, Status } from '../engine/rules';
import type { Difficulty } from '../ai/ai';
import type { Lang } from './i18n';

export type ThemeId = 'teak' | 'minimal' | 'temple' | 'dark' | 'village' | 'neon';
export type Mode = 'ai' | 'local' | 'online' | 'daily';

export interface Settings {
  lang: Lang;
  sound: boolean;
  music: boolean;
  volume: number;
  vibration: boolean;
  reducedMotion: boolean;
  showMoves: boolean;
  theme: ThemeId;
  rulesId: string;
}

export interface Profile {
  /** Anonymous player id used for the online leaderboard. */
  pid: string;
  region: 'tamilnadu' | 'india' | 'world';
  /** Session token and username when signed in. */
  token: string | null;
  username: string | null;
  name: string;
  avatar: string;
  onboarded: boolean;
  createdAt: number;
}

export interface GameRecord {
  id: string;
  at: number;
  mode: Mode;
  /** The local player's side. null for pass-and-play. */
  side: Side | null;
  difficulty?: Difficulty;
  winner: Status;
  reason: Reason | null;
  captured: number;
  maxChain: number;
  plies: number;
  durationMs: number;
  opponent: string;
}

export interface Progress {
  xp: number;
  lastLoginDay: string;
  achievements: Record<string, number>;
  tutorial: number[];
  dailyDone: string;
}

interface Data {
  settings: Settings;
  profile: Profile;
  games: GameRecord[];
  progress: Progress;
}

const KEY = 'apa.v1';
const prefersReduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const guessLang = (): Lang => {
  const l = typeof navigator !== 'undefined' ? navigator.language : 'en';
  return l.startsWith('ta') ? 'ta' : l.startsWith('hi') ? 'hi' : 'en';
};

export const newPid = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

const fresh = (): Data => ({
  settings: {
    lang: guessLang(),
    sound: true,
    music: false,
    volume: 0.7,
    vibration: true,
    reducedMotion: prefersReduced,
    showMoves: true,
    theme: 'teak',
    rulesId: 'traditional',
  },
  profile: { pid: newPid(), region: 'tamilnadu', token: null, username: null, name: '', avatar: '🐯', onboarded: false, createdAt: Date.now() },
  games: [],
  progress: { xp: 0, lastLoginDay: '', achievements: {}, tutorial: [], dailyDone: '' },
});

function load(): Data {
  const base = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const d = JSON.parse(raw);
    return {
      settings: { ...base.settings, ...d.settings },
      profile: { ...base.profile, ...d.profile },
      games: Array.isArray(d.games) ? d.games : [],
      progress: { ...base.progress, ...d.progress },
    };
  } catch {
    return base;
  }
}

let data = load();
// Persist immediately so the generated player id stays stable across launches.
try {
  localStorage.setItem(KEY, JSON.stringify(data));
} catch {
  /* ignore */
}
const subs = new Set<() => void>();

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* storage unavailable: keep in memory */
  }
  subs.forEach((f) => f());
}

export const store = {
  get: () => data,
  subscribe(f: () => void) {
    subs.add(f);
    return () => subs.delete(f);
  },
  setSettings(p: Partial<Settings>) {
    data = { ...data, settings: { ...data.settings, ...p } };
    save();
  },
  setProfile(p: Partial<Profile>) {
    data = { ...data, profile: { ...data.profile, ...p } };
    save();
  },
  setProgress(p: Partial<Progress>) {
    data = { ...data, progress: { ...data.progress, ...p } };
    save();
  },
  addGame(g: GameRecord) {
    data = { ...data, games: [g, ...data.games].slice(0, 300) };
    save();
  },
  reset() {
    const s = data.settings;
    data = { ...fresh(), settings: s, profile: { ...data.profile } };
    save();
  },
};

export function useStore<T>(sel: (d: Data) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(data));
}

export const today = () => new Date().toISOString().slice(0, 10);
export const levelOf = (xp: number) => Math.floor(Math.sqrt(xp / 100)) + 1;
export const xpForLevel = (lvl: number) => (lvl - 1) ** 2 * 100;

/** The daily challenge rotates sides by day. */
export function dailySide(day = today()): Side {
  const n = Math.floor(new Date(day).getTime() / 86_400_000);
  return n % 2 === 0 ? 'goat' : 'tiger';
}

// ---------- results, XP and achievements ----------

export const ACHIEVEMENTS = [
  { id: 'first_win', icon: '🏆' },
  { id: 'tiger_master', icon: '🐯' },
  { id: 'goat_guardian', icon: '🛡️' },
  { id: 'strategy_champion', icon: '♟️' },
  { id: 'trapper', icon: '🕸️' },
  { id: 'feast', icon: '🍖' },
  { id: 'scholar', icon: '📜' },
  { id: 'on_fire', icon: '🔥' },
  { id: 'devotee', icon: '🪔' },
  { id: 'online_win', icon: '🌐' },
] as const;

export function outcome(g: GameRecord): 'win' | 'loss' | 'draw' | 'none' {
  if (g.winner === 'draw') return 'draw';
  if (g.side === null) return 'none';
  return g.winner === g.side ? 'win' : 'loss';
}

export function computeStats(games: GameRecord[]) {
  const mine = games.filter((g) => g.side !== null);
  const res = mine.map(outcome);
  const wins = res.filter((r) => r === 'win').length;
  const losses = res.filter((r) => r === 'loss').length;
  const draws = res.filter((r) => r === 'draw').length;
  let streak = 0;
  for (const r of res) {
    if (r === 'win') streak++;
    else break;
  }
  let best = 0;
  let run = 0;
  for (const r of [...res].reverse()) {
    run = r === 'win' ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const winsAs = (s: Side) => mine.filter((g) => g.side === s && g.winner === s).length;
  const byDiff = (['easy', 'medium', 'hard', 'expert'] as Difficulty[]).map((d) => {
    const gs = mine.filter((g) => (g.mode === 'ai' || g.mode === 'daily') && g.difficulty === d);
    return { d, played: gs.length, won: gs.filter((g) => outcome(g) === 'win').length };
  });
  const on = mine.filter((g) => g.mode === 'online');
  return {
    played: games.length,
    wins,
    losses,
    draws,
    winRate: mine.length ? Math.round((wins / mine.length) * 100) : 0,
    tigerWins: winsAs('tiger'),
    goatWins: winsAs('goat'),
    goatsCaptured: mine.filter((g) => g.side === 'tiger').reduce((a, g) => a + g.captured, 0),
    avgMs: games.length ? games.reduce((a, g) => a + g.durationMs, 0) / games.length : 0,
    streak,
    best,
    byDiff,
    online: { played: on.length, won: on.filter((g) => outcome(g) === 'win').length },
  };
}

/** Record a finished game, award XP and unlock achievements. Returns what was earned. */
export function recordGame(g: GameRecord): { xp: number; unlocked: string[] } {
  store.addGame(g);
  const o = outcome(g);
  const diffBonus = { easy: 0, medium: 25, hard: 50, expert: 100 }[g.difficulty ?? 'easy'];
  let xp = o === 'win' ? 100 + (g.mode === 'ai' || g.mode === 'daily' ? diffBonus : 50) : o === 'draw' ? 40 : o === 'loss' ? 20 : 30;
  const p = store.get().progress;
  let dailyDone = p.dailyDone;
  if (g.mode === 'daily' && o === 'win' && dailyDone !== today()) {
    xp += 150;
    dailyDone = today();
  }
  const st = computeStats(store.get().games);
  const has = (id: string) => !!p.achievements[id];
  const unlocked: string[] = [];
  const check = (id: string, cond: boolean) => cond && !has(id) && unlocked.push(id);
  const games = store.get().games.filter((x) => x.side !== null);
  check('first_win', o === 'win');
  check('tiger_master', st.tigerWins >= 10);
  check('goat_guardian', o === 'win' && g.side === 'goat' && g.reason === 'trapped' && g.captured === 0);
  check('strategy_champion', o === 'win' && g.difficulty === 'expert');
  check('trapper', games.filter((x) => x.side === 'goat' && x.winner === 'goat' && x.reason === 'trapped').length >= 5);
  check('feast', g.side === 'tiger' && g.maxChain >= 2);
  check('on_fire', st.streak >= 5);
  check('devotee', g.mode === 'daily' && o === 'win');
  check('online_win', g.mode === 'online' && o === 'win');
  const achievements = { ...p.achievements };
  unlocked.forEach((id) => (achievements[id] = Date.now()));
  xp += unlocked.length * 50;
  store.setProgress({ xp: p.xp + xp, achievements, dailyDone });
  return { xp, unlocked };
}

export function completeLesson(i: number): boolean {
  const p = store.get().progress;
  if (p.tutorial.includes(i)) return false;
  const tutorial = [...p.tutorial, i].sort((a, b) => a - b);
  const achievements = { ...p.achievements };
  let xp = 15;
  if (tutorial.length >= 10 && !achievements.scholar) {
    achievements.scholar = Date.now();
    xp += 50;
  }
  store.setProgress({ tutorial, achievements, xp: p.xp + xp });
  return true;
}

/** Once-a-day login bonus. Returns true when granted. */
export function claimDailyLogin(): boolean {
  const p = store.get().progress;
  if (p.lastLoginDay === today()) return false;
  store.setProgress({ lastLoginDay: today(), xp: p.xp + 25 });
  return p.lastLoginDay !== '';
}
