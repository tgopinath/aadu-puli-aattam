/** Leaderboard periods, shared by the API (writes) and the app (reads). */

/** ISO-8601 week (UTC) and calendar month keys, e.g. { week: 'w2026-51', month: 'm2026-12' }. */
export function periodKeys(now: number): { week: string; month: string } {
  const d = new Date(now);
  const month = `m${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day); // Thursday of this ISO week decides the year
  const y = t.getUTCFullYear();
  const wk = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86_400_000 + 1) / 7);
  return { week: `w${y}-${String(wk).padStart(2, '0')}`, month };
}

/** Points per online result on the weekly and monthly boards. */
export const WIN_PTS = 3;
export const DRAW_PTS = 1;
