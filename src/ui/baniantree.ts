/* ---------- Baniantree account (games.baniantreee.com) ----------
   When the game runs inside the games site, the SDK (loaded by index.html)
   mirrors our achievements as trophies, posts total XP as the best score and
   keeps a small progress snapshot in the player's account. On its own the SDK
   keeps them in this browser. Everything here is optional and silent. */
import { ACHIEVEMENTS, store } from './store';

interface BtSdk {
  ready(): Promise<{ embedded: boolean }>;
  trophy(id: string, title: string, emoji: string): Promise<boolean>;
  score(n: number): Promise<boolean>;
  save(data: unknown): Promise<boolean>;
  load(): Promise<unknown>;
}
const sdk = (): BtSdk | undefined => (window as unknown as { Baniantree?: BtSdk }).Baniantree;

const TITLES: Record<string, string> = {
  first_win: 'First victory',
  tiger_master: 'Tiger Master',
  goat_guardian: 'Goat Guardian',
  strategy_champion: 'Strategy Champion',
  trapper: 'Trapper',
  feast: 'Feast',
  scholar: 'Scholar',
  on_fire: 'On fire',
  devotee: 'Daily devotee',
  online_win: 'Online champion',
};
const ICONS: Record<string, string> = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a.icon]));

const awarded = new Set<string>();
function award(id: string) {
  if (awarded.has(id) || !TITLES[id]) return;
  awarded.add(id);
  try {
    sdk()?.trophy(id, TITLES[id], ICONS[id] ?? '🏆')?.catch(() => {});
  } catch {
    /* ignore */
  }
}
let lastXp = 0;
function btScore(n: number) {
  if (!(n > lastXp)) return;
  lastXp = n;
  try {
    sdk()?.score(n)?.catch(() => {});
  } catch {
    /* ignore */
  }
}

let cloudReady = false;
let cloudTimer: ReturnType<typeof setTimeout> | undefined;
function snapshot() {
  const p = store.get().progress;
  return { v: 1, xp: p.xp, ach: Object.keys(p.achievements), tutorial: p.tutorial, dailyDone: p.dailyDone };
}
function cloudSave() {
  if (!cloudReady) return;
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(() => {
    try {
      sdk()?.save(snapshot())?.catch(() => {});
    } catch {
      /* ignore */
    }
  }, 1500);
}
function sync() {
  const p = store.get().progress;
  Object.keys(p.achievements).forEach(award);
  btScore(p.xp);
  cloudSave();
}

async function cloudLoad() {
  try {
    const bt = sdk();
    if (!bt || !(await bt.ready()).embedded) return;
    const d = (await bt.load()) as { v?: number; xp?: unknown; ach?: unknown; tutorial?: unknown; dailyDone?: unknown } | null;
    if (d && d.v === 1) {
      const p = store.get().progress;
      const achievements = { ...p.achievements };
      if (Array.isArray(d.ach)) for (const id of d.ach) if (typeof id === 'string' && TITLES[id] && !achievements[id]) achievements[id] = Date.now();
      const tutorial = [...p.tutorial];
      if (Array.isArray(d.tutorial)) for (const i of d.tutorial) if (Number.isInteger(i) && !tutorial.includes(i)) tutorial.push(i);
      tutorial.sort((a, b) => a - b);
      const xp = typeof d.xp === 'number' && Number.isFinite(d.xp) ? Math.max(p.xp, d.xp) : p.xp;
      const dailyDone = typeof d.dailyDone === 'string' && d.dailyDone > p.dailyDone ? d.dailyDone : p.dailyDone;
      cloudReady = true;
      store.setProgress({ xp, achievements, tutorial, dailyDone });
    } else {
      cloudReady = true;
    }
    sync();
  } catch {
    /* ignore */
  }
}

export function initBaniantree() {
  try {
    store.subscribe(() => {
      if (cloudReady) sync();
    });
    if (sdk()) cloudLoad();
    else document.getElementById('btsdk')?.addEventListener('load', () => cloudLoad());
  } catch {
    /* ignore */
  }
}
