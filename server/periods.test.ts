import { describe, expect, it } from 'vitest';
import { addToPeriod, move, newRoom, newUser, periodKeys, resign, score, seat } from './logic';

const T0 = Date.UTC(2026, 11, 16, 12); // Wed 16 Dec 2026

describe('period keys', () => {
  it('uses ISO weeks and UTC months', () => {
    expect(periodKeys(T0)).toEqual({ week: 'w2026-51', month: 'm2026-12' });
    // 1 Jan 2027 is a Friday, so it still belongs to ISO week 53 of 2026
    expect(periodKeys(Date.UTC(2027, 0, 1)).week).toBe('w2026-53');
    expect(periodKeys(Date.UTC(2027, 0, 4)).week).toBe('w2027-01');
    // Monday starts a new week
    expect(periodKeys(Date.UTC(2026, 11, 20, 23)).week).toBe('w2026-51');
    expect(periodKeys(Date.UTC(2026, 11, 21, 0)).week).toBe('w2026-52');
    expect(periodKeys(Date.UTC(2027, 0, 1)).month).toBe('m2027-01');
  });
});

describe('period rows', () => {
  it('adds 3 for a win, 0 for a loss, 1 for a draw, once per scored game', () => {
    const a = newUser('a', { display: 'Asha' }, T0);
    const b = newUser('b', { display: 'Bala' }, T0);
    const room = newRoom('R1', T0);
    seat(room, 'a', 'Asha', 'tiger');
    seat(room, 'b', 'Bala', 'goat');
    resign(room, 'b', T0); // tiger wins
    expect(score(room, a, b, T0)).toBe(true);
    const ra = addToPeriod(null, a, room, T0);
    const rb = addToPeriod(null, b, room, T0);
    expect(ra).toMatchObject({ uid: 'a', pts: 3, wins: 1, losses: 0, draws: 0 });
    expect(rb).toMatchObject({ uid: 'b', pts: 0, wins: 0, losses: 1 });
    const draw = { ...room, status: 'draw' as const };
    expect(addToPeriod(ra, a, draw, T0 + 1)).toMatchObject({ pts: 4, wins: 1, draws: 1 });
    expect(score(room, a, b, T0)).toBe(false); // already scored: API skips the period write too
  });
});

describe('private rooms on another board', () => {
  it('creates a Bagh Chal room and validates moves on the 5×5 board', () => {
    const room = newRoom('R2', T0, { rulesId: 'baghChal' });
    expect(room.rulesId).toBe('baghChal');
    seat(room, 'a', 'A', 'goat');
    seat(room, 'b', 'B', 'tiger');
    // point 24 is a tiger corner on Bagh Chal; 12 is the centre and empty
    expect(() => move(room, 'a', { kind: 'place', to: 24 }, 0, T0)).toThrow();
    move(room, 'a', { kind: 'place', to: 12 }, 0, T0);
    expect(room.ply).toBe(1);
  });
  it('falls back to the Tamil board for unknown rules', () => {
    expect(newRoom('R3', T0, { rulesId: 'longGame' }).rulesId).toBe('traditional');
    expect(newRoom('R4', T0, { rulesId: { evil: 1 } }).rulesId).toBe('traditional');
  });
});
