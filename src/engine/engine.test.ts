import { describe, expect, it } from 'vitest';
import { TRADITIONAL_BOARD as B } from './board';
import {
  Cell,
  Ctx,
  EMPTY,
  GOAT,
  GameState,
  IllegalMoveError,
  Move,
  TIGER,
  TRADITIONAL,
  VARIANTS,
  applyMove,
  assertConsistent,
  initialState,
  legalMoves,
  makeCtx,
  moveKey,
  replay,
  tigersTrapped,
} from './rules';
import { chooseMove } from '../ai/ai';

const ctx = makeCtx(TRADITIONAL);

/** Build a mid-game state from a picture of the board. */
function setup(c: Ctx, tigers: number[], goats: number[], over: Partial<GameState> = {}): GameState {
  const s = initialState(c);
  const cells: Cell[] = new Array(c.board.points.length).fill(EMPTY);
  tigers.forEach((p) => (cells[p] = TIGER));
  goats.forEach((p) => (cells[p] = GOAT));
  const captured = over.captured ?? 0;
  return { ...s, cells, goatsToPlace: c.rules.goatCount - goats.length - captured, captured, ...over };
}
const keys = (ms: Move[]) => ms.map(moveKey).sort();

describe('board geometry', () => {
  it('has exactly 23 intersections', () => {
    expect(B.points).toHaveLength(23);
    B.points.forEach((p, i) => expect(p.id).toBe(i));
  });

  it('has 38 drawn line segments', () => {
    expect(B.edges).toHaveLength(38);
  });

  it('adjacency is symmetric and never self-referential', () => {
    for (let a = 0; a < 23; a++)
      for (const b of B.adj[a]) {
        expect(b).not.toBe(a);
        expect(B.adj[b]).toContain(a);
      }
  });

  it('matches the traditional connection table exactly', () => {
    const expected: Record<number, number[]> = {
      0: [2, 3, 4, 5],
      1: [2, 7], 2: [0, 1, 3, 8], 3: [0, 2, 4, 9], 4: [0, 3, 5, 10], 5: [0, 4, 6, 11], 6: [5, 12],
      7: [1, 8, 13], 8: [2, 7, 9, 14], 9: [3, 8, 10, 15], 10: [4, 9, 11, 16], 11: [5, 10, 12, 17], 12: [6, 11, 18],
      13: [7, 14], 14: [8, 13, 15, 19], 15: [9, 14, 16, 20], 16: [10, 15, 17, 21], 17: [11, 16, 18, 22], 18: [12, 17],
      19: [14, 20], 20: [15, 19, 21], 21: [16, 20, 22], 22: [17, 21],
    };
    for (let i = 0; i < 23; i++) expect(B.adj[i]).toEqual(expected[i]);
  });

  it('jumps are straight lines only: from-over-to collinear and over is adjacent to both', () => {
    let total = 0;
    for (let a = 0; a < 23; a++)
      for (const j of B.jumps[a]) {
        total++;
        expect(B.adj[a]).toContain(j.over);
        expect(B.adj[j.over]).toContain(j.to);
        const [p, q, r] = [B.points[a], B.points[j.over], B.points[j.to]];
        const cross = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
        const norm = Math.hypot(q.x - p.x, q.y - p.y) * Math.hypot(r.x - p.x, r.y - p.y);
        expect(Math.abs(cross) / norm).toBeLessThan(0.002); // sin(angle) ~ 0
        expect(B.jumps[j.to].some((k) => k.to === a && k.over === j.over)).toBe(true);
      }
    // rows: 4+4+4+2, rays: 3*4, sides: 1*2 => 28 triples, both directions
    expect(total).toBe(56);
  });

  it('no jumps bend around a corner (e.g. 1 -> 2 -> 8 or 0 -> 2 -> 1)', () => {
    expect(B.jumps[1].map((j) => j.to)).toEqual([3, 13]);
    expect(B.jumps[0].map((j) => j.to).sort((a, b) => a - b)).toEqual([8, 9, 10, 11]);
    expect(B.jumps[19].map((j) => j.to).sort((a, b) => a - b)).toEqual([8, 21]);
  });
});

describe('initial position', () => {
  it('starts with 3 tigers on 0,3,4, 15 goats in hand, goat to move', () => {
    const s = initialState(ctx);
    expect(s.cells.filter((c) => c === TIGER)).toHaveLength(3);
    expect([0, 3, 4].every((p) => s.cells[p] === TIGER)).toBe(true);
    expect(s.goatsToPlace).toBe(15);
    expect(s.turn).toBe('goat');
    assertConsistent(ctx, s);
  });

  it('goats may place on every empty point and nowhere else', () => {
    const s = initialState(ctx);
    const ms = legalMoves(ctx, s);
    expect(ms).toHaveLength(20);
    expect(ms.every((m) => m.kind === 'place')).toBe(true);
    expect(() => applyMove(ctx, s, { kind: 'place', to: 0 })).toThrow(IllegalMoveError);
    expect(() => applyMove(ctx, s, { kind: 'place', to: 23 })).toThrow(IllegalMoveError);
  });
});

describe('tiger moves', () => {
  it('a lone tiger can step to every adjacent empty point, from every intersection', () => {
    for (let p = 0; p < 23; p++) {
      const s = setup(ctx, [p], [], { turn: 'tiger', goatsToPlace: 0 });
      const ms = legalMoves(ctx, s);
      expect(keys(ms)).toEqual(keys(B.adj[p].map((to) => ({ kind: 'step', from: p, to }) as Move)));
    }
  });

  it('a tiger cannot step onto an occupied point or a non-adjacent point', () => {
    const s = setup(ctx, [9, 3, 4], [8], { turn: 'tiger', goatsToPlace: 5 });
    const k = keys(legalMoves(ctx, s));
    expect(k).not.toContain('s9-8'); // goat there
    expect(k).not.toContain('s9-3'); // tiger there
    expect(k).not.toContain('s9-16'); // not adjacent
    expect(() => applyMove(ctx, s, { kind: 'step', from: 9, to: 21 })).toThrow(IllegalMoveError);
  });

  it('captures by jumping over an adjacent goat to the empty point beyond, on a straight line', () => {
    const s = setup(ctx, [3, 0, 6], [9], { turn: 'tiger' });
    const ms = legalMoves(ctx, s);
    expect(keys(ms)).toContain('j3-9-15');
    const n = applyMove(ctx, s, { kind: 'jump', from: 3, over: 9, to: 15 });
    expect(n.cells[9]).toBe(EMPTY);
    expect(n.cells[15]).toBe(TIGER);
    expect(n.cells[3]).toBe(EMPTY);
    expect(n.captured).toBe(1);
    assertConsistent(ctx, n);
  });

  it('cannot jump when the landing point is occupied', () => {
    const s = setup(ctx, [3, 0, 6], [9, 15], { turn: 'tiger' });
    expect(keys(legalMoves(ctx, s))).not.toContain('j3-9-15');
  });

  it('cannot jump over a tiger or over an empty point', () => {
    const s = setup(ctx, [3, 9, 6], [], { turn: 'tiger' });
    const k = keys(legalMoves(ctx, s));
    expect(k.filter((x) => x.startsWith('j'))).toEqual([]);
  });

  it('cannot jump two goats in a row', () => {
    const s = setup(ctx, [2, 0, 6], [8, 14], { turn: 'tiger' });
    expect(keys(legalMoves(ctx, s))).not.toContain('j2-8-14');
    expect(keys(legalMoves(ctx, s)).filter((x) => x.startsWith('j2-8'))).toEqual([]);
  });

  it('only one capture per turn in the traditional rules', () => {
    // 3 jumps 9 -> 15, then could jump 16 -> 17 along row 3 ... but turn passes
    const s = setup(ctx, [3, 0, 6], [9, 16], { turn: 'tiger' });
    const n = applyMove(ctx, s, { kind: 'jump', from: 3, over: 9, to: 15 });
    expect(n.turn).toBe('goat');
    expect(n.chainFrom).toBeNull();
  });
});

describe('goat moves', () => {
  it('goats cannot move while goats remain in hand', () => {
    const s = setup(ctx, [0, 3, 4], [8], { turn: 'goat' });
    expect(legalMoves(ctx, s).every((m) => m.kind === 'place')).toBe(true);
    expect(() => applyMove(ctx, s, { kind: 'step', from: 8, to: 7 })).toThrow(IllegalMoveError);
  });

  it('once all 15 are placed, goats step to adjacent empty points only', () => {
    const goats = [1, 6, 7, 12, 13, 18, 19, 22, 14, 17, 20, 21, 8, 11, 2];
    const s = setup(ctx, [0, 9, 10], goats, { turn: 'goat' });
    expect(s.goatsToPlace).toBe(0);
    const ms = legalMoves(ctx, s);
    expect(ms.every((m) => m.kind === 'step')).toBe(true);
    for (const m of ms) {
      if (m.kind !== 'step') continue;
      expect(B.adj[m.from]).toContain(m.to);
      expect(s.cells[m.to]).toBe(EMPTY);
      expect(s.cells[m.from]).toBe(GOAT);
    }
    expect(ms.some((m) => m.kind === 'place')).toBe(false);
  });

  it('goats can never jump', () => {
    const goats = [1, 6, 7, 12, 13, 18, 19, 22, 14, 17, 20, 21, 8, 11, 3];
    const s = setup(ctx, [0, 9, 10], goats, { turn: 'goat' });
    expect(legalMoves(ctx, s).some((m) => m.kind === 'jump')).toBe(false);
    expect(() => applyMove(ctx, s, { kind: 'jump', from: 3, over: 9, to: 15 } as Move)).toThrow(IllegalMoveError);
  });

  it('a goat cannot move a tiger and a tiger cannot move a goat', () => {
    const goats = [1, 6, 7, 12, 13, 18, 19, 22, 14, 17, 20, 21, 8, 11, 2];
    const s = setup(ctx, [0, 9, 10], goats, { turn: 'goat' });
    expect(() => applyMove(ctx, s, { kind: 'step', from: 9, to: 15 })).toThrow(IllegalMoveError);
    const t = { ...s, turn: 'tiger' as const };
    expect(() => applyMove(ctx, t, { kind: 'step', from: 8, to: 3 })).toThrow(IllegalMoveError);
  });
});

describe('turns and counters', () => {
  it('alternates turns and decrements goats in hand', () => {
    let s = initialState(ctx);
    s = applyMove(ctx, s, { kind: 'place', to: 19 });
    expect(s.turn).toBe('tiger');
    expect(s.goatsToPlace).toBe(14);
    expect(() => applyMove(ctx, s, { kind: 'place', to: 20 })).toThrow(IllegalMoveError);
    s = applyMove(ctx, s, { kind: 'step', from: 4, to: 10 });
    expect(s.turn).toBe('goat');
    expect(s.history).toHaveLength(2);
  });

  it('rejects any move after the game is over', () => {
    const s = setup(ctx, [0], [2, 3, 4, 8, 9, 10, 11, 6], { turn: 'goat', goatsToPlace: 0 });
    const ctx1 = makeCtx({ ...TRADITIONAL, tigerCount: 1, tigerStart: [0], goatCount: 8 });
    const n = applyMove(ctx1, { ...s, goatsToPlace: 0 }, { kind: 'step', from: 6, to: 5 });
    expect(n.status).toBe('goat');
    expect(() => applyMove(ctx1, n, { kind: 'step', from: 5, to: 6 })).toThrow(IllegalMoveError);
    expect(legalMoves(ctx1, n)).toEqual([]);
  });
});

describe('winning conditions', () => {
  it('goats win when every tiger is immobilised', () => {
    const c1 = makeCtx({ ...TRADITIONAL, tigerCount: 1, tigerStart: [0], goatCount: 8 });
    const s = setup(c1, [0], [2, 3, 4, 8, 9, 10, 11, 6], { turn: 'goat', goatsToPlace: 0 });
    expect(tigersTrapped(c1, s)).toBe(false);
    const n = applyMove(c1, s, { kind: 'step', from: 6, to: 5 });
    expect(tigersTrapped(c1, n)).toBe(true);
    expect(n.status).toBe('goat');
    expect(n.reason).toBe('trapped');
  });

  it('one trapped tiger is not a win while another can move', () => {
    const goats = [2, 3, 4, 5, 8, 9, 10, 11];
    const s = setup(ctx, [0, 19, 22], goats, { turn: 'tiger' });
    expect(tigersTrapped(ctx, s)).toBe(false);
    expect(legalMoves(ctx, s).every((m) => m.kind !== 'place' && (m as any).from !== 0)).toBe(true);
  });

  it('tigers win on reaching the capture target', () => {
    const s = setup(ctx, [3, 0, 6], [9], { turn: 'tiger', captured: 4 });
    const n = applyMove(ctx, s, { kind: 'jump', from: 3, over: 9, to: 15 });
    expect(n.captured).toBe(5);
    expect(n.status).toBe('tiger');
    expect(n.reason).toBe('captures');
  });

  it('tigers win if goats have no legal move on their turn', () => {
    // all goats placed, every goat boxed in
    const c1 = makeCtx({ ...TRADITIONAL, goatCount: 2, tigerStart: [7, 2, 14] });
    const s = setup(c1, [7, 2, 14], [3], { turn: 'tiger', goatsToPlace: 0, captured: 1 });
    // tiger at 2 moves 2 -> ... nothing helps; instead make goat 1 boxed: goat at 1 with tigers 2 and 7
    const s2 = setup(c1, [7, 2, 0], [1], { turn: 'tiger', goatsToPlace: 0, captured: 1 });
    expect(s).toBeTruthy();
    const n = applyMove(c1, s2, { kind: 'step', from: 0, to: 3 });
    // goat at 1 has neighbours 2 (tiger) and 7 (tiger): no move
    expect(n.status).toBe('tiger');
    expect(n.reason).toBe('goatsBlocked');
  });

  it('draws on threefold repetition once all pieces are placed', () => {
    const goats = [1, 6, 7, 12, 13, 18, 19, 22, 14, 17, 20, 21, 8, 11, 2];
    let s = setup(ctx, [0, 9, 10], goats, { turn: 'goat' });
    const cycle: Move[] = [
      { kind: 'step', from: 2, to: 3 },
      { kind: 'step', from: 10, to: 4 },
      { kind: 'step', from: 3, to: 2 },
      { kind: 'step', from: 4, to: 10 },
    ];
    let i = 0;
    while (s.status === 'playing' && i < 40) s = applyMove(ctx, s, cycle[i++ % 4]);
    expect(s.status).toBe('draw');
    expect(s.reason).toBe('repetition');
  });
});

describe('variants', () => {
  it('chain captures: tiger may keep jumping with the same piece, then ends', () => {
    const c = makeCtx(VARIANTS.find((v) => v.id === 'chain')!);
    const s = setup(c, [3, 0, 6], [9, 16], { turn: 'tiger' });
    const n = applyMove(c, s, { kind: 'jump', from: 3, over: 9, to: 15 });
    expect(n.turn).toBe('tiger');
    expect(n.chainFrom).toBe(15);
    const k = keys(legalMoves(c, n));
    expect(k).toEqual(['e', 'j15-16-17']);
    // other tigers are frozen mid-chain
    expect(() => applyMove(c, n, { kind: 'step', from: 0, to: 2 })).toThrow(IllegalMoveError);
    const n2 = applyMove(c, n, { kind: 'jump', from: 15, over: 16, to: 17 });
    expect(n2.captured).toBe(2);
    expect(n2.turn).toBe('goat');
  });

  it('tigers placed: tiger player drops 3 tigers before moving', () => {
    const c = makeCtx(VARIANTS.find((v) => v.id === 'tigersPlaced')!);
    let s = initialState(c);
    expect(s.cells.every((x) => x === EMPTY)).toBe(true);
    expect(s.turn).toBe('tiger');
    expect(legalMoves(c, s)).toHaveLength(23);
    s = applyMove(c, s, { kind: 'place', to: 0 });
    expect(s.tigersToPlace).toBe(2);
    s = applyMove(c, s, { kind: 'place', to: 19 });
    expect(legalMoves(c, s).every((m) => m.kind === 'place')).toBe(true);
    assertConsistent(c, s);
  });

  it('free goats: goats may move during placement', () => {
    const c = makeCtx(VARIANTS.find((v) => v.id === 'freeGoats')!);
    const s = setup(c, [0, 3, 4], [19], { turn: 'goat' });
    const k = keys(legalMoves(c, s));
    expect(k).toContain('s19-14');
    expect(k).toContain('p20');
  });
});

describe('fuzz: random games never reach an inconsistent state', () => {
  it('2,000 random games across every variant', () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (const rules of VARIANTS) {
      const c = makeCtx(rules);
      for (let g = 0; g < 400; g++) {
        let s = initialState(c);
        let n = 0;
        while (s.status === 'playing' && n < 400) {
          const ms = legalMoves(c, s);
          expect(ms.length).toBeGreaterThan(0);
          s = applyMove(c, s, ms[Math.floor(rnd() * ms.length)]);
          assertConsistent(c, s);
          n++;
        }
        // replay from history must land on exactly the same position
        const r = replay(c, s.history);
        expect(r.cells).toEqual(s.cells);
        expect(r.status).toBe(s.status);
      }
    }
  });
});

describe('AI', () => {
  it('every difficulty only ever plays legal moves', () => {
    let seed = 7;
    const rng = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (const diff of ['easy', 'medium', 'hard'] as const) {
      for (let g = 0; g < 3; g++) {
        let s = initialState(ctx);
        let n = 0;
        while (s.status === 'playing' && n < 120) {
          const { move } = chooseMove(ctx, s, diff, { rng });
          expect(keys(legalMoves(ctx, s))).toContain(moveKey(move));
          s = applyMove(ctx, s, move);
          n++;
        }
      }
    }
  }, 60_000);

  it('tiger AI takes a free capture', () => {
    const s = setup(ctx, [3, 0, 6], [9], { turn: 'tiger', captured: 4 });
    for (const d of ['medium', 'hard', 'expert'] as const)
      expect(moveKey(chooseMove(ctx, s, d, { timeMs: 300 }).move)).toBe('j3-9-15');
  });

  it('goat AI closes a trap in one move when it can', () => {
    const c1 = makeCtx({ ...TRADITIONAL, tigerCount: 1, tigerStart: [0], goatCount: 8 });
    const s = setup(c1, [0], [2, 3, 4, 8, 9, 10, 11, 6], { turn: 'goat', goatsToPlace: 0 });
    expect(moveKey(chooseMove(c1, s, 'expert', { timeMs: 300 }).move)).toBe('s6-5');
    expect(moveKey(chooseMove(c1, s, 'hard').move)).toBe('s6-5');
  });

  it('goat AI does not hang a goat when a safe placement exists', () => {
    const s = initialState(ctx);
    for (const d of ['medium', 'hard'] as const) {
      const { move } = chooseMove(ctx, s, d);
      const n = applyMove(ctx, s, move);
      expect(legalMoves(ctx, n).some((m) => m.kind === 'jump')).toBe(false);
    }
  });
});

describe('Bagh Chal board', () => {
  const bc = makeCtx(VARIANTS.find((v) => v.id === 'baghChal')!);
  it('has 25 points with the alquerque lines', () => {
    expect(bc.board.points.length).toBe(25);
    expect(bc.board.adj[0]).toEqual([1, 5, 6]); // corner: right, down, diagonal
    expect(bc.board.adj[1]).toEqual([0, 2, 6]); // odd point: no diagonals
    expect(bc.board.adj[12]).toEqual([6, 7, 8, 11, 13, 16, 17, 18]); // centre: all eight
    expect(bc.board.adj[2]).toEqual([1, 3, 6, 7, 8]);
    expect(bc.board.jumps[0].map((j) => j.to)).toEqual([2, 10, 12]);
  });
  it('starts with four tigers on the corners and 20 goats to place, goats first', () => {
    const s = initialState(bc);
    expect(s.cells.filter((c) => c === TIGER).length).toBe(4);
    expect([0, 4, 20, 24].every((p) => s.cells[p] === TIGER)).toBe(true);
    expect(s.goatsToPlace).toBe(20);
    expect(s.turn).toBe('goat');
    expect(legalMoves(bc, s).length).toBe(21);
  });
  it('tigers capture along lines, never across a non-diagonal point', () => {
    const s = setup(bc, [0, 4, 20, 24], [1, 6], { turn: 'tiger' });
    const ks = keys(legalMoves(bc, s));
    expect(ks).toContain('j0-1-2');
    expect(ks).toContain('j0-6-12');
    const t = setup(bc, [1, 4, 20, 24], [7], { turn: 'tiger' });
    expect(keys(legalMoves(bc, t)).some((k) => k.startsWith('j1-7'))).toBe(false); // 1 has no diagonal
    expect(keys(legalMoves(bc, t))).not.toContain('j1-6-11');
  });
  it('the AI finds a move on the bigger board', () => {
    const s = initialState(bc);
    const { move } = chooseMove(bc, s, 'medium', { timeMs: 200 });
    expect(move.kind).toBe('place');
  });
});

describe('Small triangle board', () => {
  const tr = makeCtx(VARIANTS.find((v) => v.id === 'triangle')!);
  /** Every way to choose k of the n points. */
  const combos = (n: number, k: number, from = 0): number[][] =>
    k === 0 ? [[]] : Array.from({ length: Math.max(0, n - from) }, (_, i) => from + i).flatMap((a) => combos(n, k - 1, a + 1).map((r) => [a, ...r]));

  it('has 10 points: three rays from the apex crossed by three lines', () => {
    expect(tr.board.points.length).toBe(10);
    expect(tr.board.adj[0]).toEqual([1, 2, 3]);
    expect(tr.board.adj[5]).toEqual([2, 4, 6, 8]);
    expect(tr.board.adj[7]).toEqual([4, 8]);
    expect(tr.board.jumps[0].map((j) => j.to)).toEqual([4, 5, 6]);
    expect(tr.board.jumps[7]).toEqual([{ over: 4, to: 1 }, { over: 8, to: 9 }]);
    expect(tr.board.jumps[1].map((j) => j.to)).toEqual([3, 7]);
    expect(tr.board.edges.length).toBe(15); // 3 rays × 3 + 3 cross lines × 2
  });
  it('starts with one tiger on the apex and 5 goats to place, goats first', () => {
    const s = initialState(tr);
    expect(s.cells.filter((c) => c === TIGER)).toHaveLength(1);
    expect(s.cells[0]).toBe(TIGER);
    expect(s.goatsToPlace).toBe(5);
    expect(s.turn).toBe('goat');
    expect(legalMoves(tr, s)).toHaveLength(9);
    expect(tr.rules.captureToWin).toBe(2);
  });
  it('2 captures win: 3 goats can never trap the tiger, but 4 can', () => {
    const trappable = (k: number) =>
      tr.board.points.some((t) =>
        combos(10, k).some((g) => !g.includes(t.id) && tigersTrapped(tr, setup(tr, [t.id], g, { turn: 'tiger', goatsToPlace: 0 }))),
      );
    expect(trappable(3)).toBe(false);
    expect(trappable(4)).toBe(true);
  });
  it('tiger captures along a line and wins on the second capture', () => {
    const s = setup(tr, [7], [8, 5], { turn: 'tiger', captured: 1, goatsToPlace: 0 });
    expect(keys(legalMoves(tr, s))).toContain('j7-8-9');
    const n = applyMove(tr, s, { kind: 'jump', from: 7, over: 8, to: 9 });
    expect(n.status).toBe('tiger');
    expect(n.reason).toBe('captures');
  });
  it('goats win by trapping the tiger in a base corner', () => {
    // tiger on 7, goats on 4, 8, 1 and 9 is a trap; goat at 2 steps in to close it
    const s = setup(tr, [7], [4, 8, 1, 2], { turn: 'goat', captured: 1, goatsToPlace: 0 });
    const n = applyMove(tr, s, { kind: 'step', from: 2, to: 3 });
    expect(n.status).toBe('playing');
    const t = setup(tr, [7], [4, 8, 1, 6], { turn: 'goat', captured: 1, goatsToPlace: 0 });
    const w = applyMove(tr, t, { kind: 'step', from: 6, to: 9 });
    expect(w.status).toBe('goat');
    expect(w.reason).toBe('trapped');
  });
  it('the AI plays only legal moves and games always finish', () => {
    let seed = 11;
    const rng = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (const diff of ['easy', 'medium', 'hard', 'expert'] as const) {
      for (let g = 0; g < 2; g++) {
        let s = initialState(tr);
        while (s.status === 'playing') {
          const { move } = chooseMove(tr, s, diff, { rng, timeMs: 60 });
          expect(keys(legalMoves(tr, s))).toContain(moveKey(move));
          s = applyMove(tr, s, move);
          assertConsistent(tr, s);
          expect(s.ply).toBeLessThan(200);
        }
      }
    }
  }, 60_000);
  it('tiger AI takes the winning capture', () => {
    const s = setup(tr, [0], [2, 7], { turn: 'tiger', captured: 1, goatsToPlace: 0 });
    for (const d of ['medium', 'hard', 'expert'] as const) expect(moveKey(chooseMove(tr, s, d, { timeMs: 200 }).move)).toBe('j0-2-5');
  });
});
