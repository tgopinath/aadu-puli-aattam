import { BAGH_CHAL_BOARD, BOARDS, BoardGeometry, TRADITIONAL_BOARD, TRIANGLE_BOARD } from './board.js';

export type Side = 'tiger' | 'goat';
export const EMPTY = 0;
export const TIGER = 1;
export const GOAT = 2;
export type Cell = typeof EMPTY | typeof TIGER | typeof GOAT;

export type Move =
  | { kind: 'place'; to: number }
  | { kind: 'step'; from: number; to: number }
  | { kind: 'jump'; from: number; over: number; to: number }
  | { kind: 'endChain' };

export type Status = 'playing' | 'tiger' | 'goat' | 'draw';
export type Reason = 'captures' | 'trapped' | 'goatsBlocked' | 'repetition' | 'noCapture' | 'resign' | 'disconnect';

/** Everything a regional variant can change. */
export interface RuleSet {
  id: string;
  boardId: string;
  tigerCount: number;
  /** 'fixed' = tigers start on tigerStart; 'placed' = tiger player drops them one per turn first. */
  tigerSetup: 'fixed' | 'placed';
  tigerStart: number[];
  goatCount: number;
  /** Tigers win once they have captured this many goats. */
  captureToWin: number;
  /** A tiger may keep jumping with the same piece in one turn. */
  chainCaptures: boolean;
  /** Goats may move instead of placing while goats remain in hand. */
  goatsMoveDuringPlacement: boolean;
  firstPlayer: Side;
  /** Draw after this many plies with no capture once all pieces are placed (0 = off). */
  noCaptureLimit: number;
  /** Draw when a position occurs this many times (0 = off). */
  repetitionLimit: number;
}

export const TRADITIONAL: RuleSet = {
  id: 'traditional',
  boardId: TRADITIONAL_BOARD.id,
  tigerCount: 3,
  tigerSetup: 'fixed',
  tigerStart: [0, 3, 4],
  goatCount: 15,
  captureToWin: 5,
  chainCaptures: false,
  goatsMoveDuringPlacement: false,
  firstPlayer: 'goat',
  noCaptureLimit: 80,
  repetitionLimit: 3,
};

export const VARIANTS: RuleSet[] = [
  TRADITIONAL,
  { ...TRADITIONAL, id: 'chain', chainCaptures: true },
  { ...TRADITIONAL, id: 'tigersPlaced', tigerSetup: 'placed', tigerStart: [], firstPlayer: 'tiger' },
  { ...TRADITIONAL, id: 'freeGoats', goatsMoveDuringPlacement: true },
  { ...TRADITIONAL, id: 'longGame', captureToWin: 7 },
  // Bagh Chal, Nepal's tiger game: 4 tigers on the corners of a 5×5 board, 20 goats, goats move
  // first and only start moving once all 20 are placed; 5 captures win for the tigers.
  { ...TRADITIONAL, id: 'baghChal', boardId: BAGH_CHAL_BOARD.id, tigerCount: 4, tigerStart: [0, 4, 20, 24], goatCount: 20, captureToWin: 5 },
  // Small triangle (Huli-Mane Ata, Hampi; Vasantha 2003, see board.ts): 1 tiger on the apex,
  // 5 goats placed first and moving only once all are down. The source says the tiger wins "by
  // capturing enough lambs so that it cannot be blocked": on this board a lone tiger needs at
  // least 4 pieces around it to be trapped (a base corner), so 2 captures (3 goats left) decide it.
  // A shorter no-capture draw limit suits the tiny board.
  { ...TRADITIONAL, id: 'triangle', boardId: TRIANGLE_BOARD.id, tigerCount: 1, tigerStart: [0], goatCount: 5, captureToWin: 2, noCaptureLimit: 40 },
];

export function getRules(id: string): RuleSet {
  return VARIANTS.find((v) => v.id === id) ?? TRADITIONAL;
}

export interface GameState {
  cells: Cell[];
  turn: Side;
  goatsToPlace: number;
  tigersToPlace: number;
  captured: number;
  /** When chain captures are on and a tiger just jumped, the tiger that must continue or end. */
  chainFrom: number | null;
  status: Status;
  reason: Reason | null;
  ply: number;
  sinceCapture: number;
  history: Move[];
  seen: Record<string, number>;
}

export interface Ctx {
  board: BoardGeometry;
  rules: RuleSet;
}

export function makeCtx(rules: RuleSet = TRADITIONAL): Ctx {
  const board = BOARDS[rules.boardId];
  if (!board) throw new Error(`Unknown board ${rules.boardId}`);
  return { board, rules };
}

export function initialState(ctx: Ctx): GameState {
  const { rules, board } = ctx;
  const cells: Cell[] = new Array(board.points.length).fill(EMPTY);
  if (rules.tigerSetup === 'fixed') {
    if (rules.tigerStart.length !== rules.tigerCount) throw new Error('tigerStart must list every tiger');
    for (const p of rules.tigerStart) cells[p] = TIGER;
  }
  const s: GameState = {
    cells,
    turn: rules.firstPlayer,
    goatsToPlace: rules.goatCount,
    tigersToPlace: rules.tigerSetup === 'placed' ? rules.tigerCount : 0,
    captured: 0,
    chainFrom: null,
    status: 'playing',
    reason: null,
    ply: 0,
    sinceCapture: 0,
    history: [],
    seen: {},
  };
  return s;
}

export function positionKey(s: GameState): string {
  return `${s.cells.join('')}|${s.turn[0]}|${s.goatsToPlace}|${s.tigersToPlace}|${s.captured}|${s.chainFrom ?? ''}`;
}

export function moveKey(m: Move): string {
  switch (m.kind) {
    case 'place':
      return `p${m.to}`;
    case 'step':
      return `s${m.from}-${m.to}`;
    case 'jump':
      return `j${m.from}-${m.over}-${m.to}`;
    case 'endChain':
      return 'e';
  }
}

export function sameMove(a: Move, b: Move) {
  return moveKey(a) === moveKey(b);
}

function tigerMovesFrom(ctx: Ctx, cells: Cell[], from: number, out: Move[], jumpsOnly = false) {
  if (!jumpsOnly) {
    for (const to of ctx.board.adj[from]) if (cells[to] === EMPTY) out.push({ kind: 'step', from, to });
  }
  for (const j of ctx.board.jumps[from]) {
    if (cells[j.over] === GOAT && cells[j.to] === EMPTY) out.push({ kind: 'jump', from, over: j.over, to: j.to });
  }
}

/** All legal moves for the side to move. Empty when the game is over. */
export function legalMoves(ctx: Ctx, s: GameState): Move[] {
  if (s.status !== 'playing') return [];
  return movesFor(ctx, s, s.turn);
}

/** Moves a side would have if it were their turn (used for trap detection and AI evaluation). */
export function movesFor(ctx: Ctx, s: GameState, side: Side): Move[] {
  const out: Move[] = [];
  const { cells } = s;
  if (side === 'tiger') {
    if (s.chainFrom !== null && s.turn === 'tiger') {
      tigerMovesFrom(ctx, cells, s.chainFrom, out, true);
      out.push({ kind: 'endChain' });
      return out;
    }
    if (s.tigersToPlace > 0) {
      for (let i = 0; i < cells.length; i++) if (cells[i] === EMPTY) out.push({ kind: 'place', to: i });
      return out;
    }
    for (let i = 0; i < cells.length; i++) if (cells[i] === TIGER) tigerMovesFrom(ctx, cells, i, out);
    return out;
  }
  // goats
  const placing = s.goatsToPlace > 0;
  if (placing) {
    for (let i = 0; i < cells.length; i++) if (cells[i] === EMPTY) out.push({ kind: 'place', to: i });
  }
  if (!placing || ctx.rules.goatsMoveDuringPlacement) {
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] !== GOAT) continue;
      for (const to of ctx.board.adj[i]) if (cells[to] === EMPTY) out.push({ kind: 'step', from: i, to });
    }
  }
  return out;
}

/** True when every tiger on the board has no step and no jump. */
export function tigersTrapped(ctx: Ctx, s: GameState): boolean {
  if (s.tigersToPlace > 0) return false;
  for (let i = 0; i < s.cells.length; i++) {
    if (s.cells[i] !== TIGER) continue;
    for (const to of ctx.board.adj[i]) if (s.cells[to] === EMPTY) return false;
    for (const j of ctx.board.jumps[i]) if (s.cells[j.over] === GOAT && s.cells[j.to] === EMPTY) return false;
  }
  return true;
}

export class IllegalMoveError extends Error {
  constructor(public move: Move, reason: string) {
    super(`Illegal move ${moveKey(move)}: ${reason}`);
  }
}

export interface ApplyOptions {
  /** Check the move against legalMoves first (default true). */
  validate?: boolean;
  /** Keep history and repetition table (default true). The AI turns this off for speed. */
  track?: boolean;
}

/** Returns a new state; never mutates the input. Throws IllegalMoveError on an illegal move. */
export function applyMove(ctx: Ctx, s: GameState, m: Move, opts: ApplyOptions = {}): GameState {
  const validate = opts.validate ?? true;
  const track = opts.track ?? true;
  if (s.status !== 'playing') throw new IllegalMoveError(m, 'game is over');
  if (validate && !legalMoves(ctx, s).some((x) => sameMove(x, m))) throw new IllegalMoveError(m, 'not a legal move');

  const cells = s.cells.slice() as Cell[];
  let { goatsToPlace, tigersToPlace, captured, sinceCapture } = s;
  let chainFrom: number | null = null;
  let nextTurn: Side = s.turn === 'tiger' ? 'goat' : 'tiger';
  let didCapture = false;

  switch (m.kind) {
    case 'place':
      if (s.turn === 'goat') {
        cells[m.to] = GOAT;
        goatsToPlace--;
      } else {
        cells[m.to] = TIGER;
        tigersToPlace--;
      }
      break;
    case 'step':
      cells[m.to] = cells[m.from];
      cells[m.from] = EMPTY;
      break;
    case 'jump':
      cells[m.to] = TIGER;
      cells[m.from] = EMPTY;
      cells[m.over] = EMPTY;
      captured++;
      didCapture = true;
      if (ctx.rules.chainCaptures && captured < ctx.rules.captureToWin) {
        const more: Move[] = [];
        tigerMovesFrom(ctx, cells, m.to, more, true);
        if (more.length) {
          chainFrom = m.to;
          nextTurn = 'tiger';
        }
      }
      break;
    case 'endChain':
      break;
  }

  const allPlaced = goatsToPlace === 0 && tigersToPlace === 0;
  sinceCapture = didCapture ? 0 : allPlaced ? sinceCapture + 1 : 0;

  const next: GameState = {
    cells,
    turn: nextTurn,
    goatsToPlace,
    tigersToPlace,
    captured,
    chainFrom,
    status: 'playing',
    reason: null,
    ply: s.ply + 1,
    sinceCapture,
    history: track ? [...s.history, m] : s.history,
    seen: s.seen,
  };

  // --- termination ---
  if (captured >= ctx.rules.captureToWin) return finish(next, 'tiger', 'captures');
  if (next.turn === 'tiger' && next.chainFrom === null && tigersTrapped(ctx, next)) return finish(next, 'goat', 'trapped');
  if (next.turn === 'goat' && movesFor(ctx, next, 'goat').length === 0) return finish(next, 'tiger', 'goatsBlocked');
  if (ctx.rules.noCaptureLimit > 0 && sinceCapture >= ctx.rules.noCaptureLimit) return finish(next, 'draw', 'noCapture');
  if (track && ctx.rules.repetitionLimit > 0 && allPlaced) {
    const key = positionKey(next);
    const seen = { ...s.seen, [key]: (s.seen[key] ?? 0) + 1 };
    next.seen = seen;
    if (seen[key] >= ctx.rules.repetitionLimit) return finish(next, 'draw', 'repetition');
  }
  return next;
}

function finish(s: GameState, status: Status, reason: Reason): GameState {
  s.status = status;
  s.reason = reason;
  return s;
}

/** End the game from outside the move flow (resignation, abandoned online game). */
export function forceResult(s: GameState, winner: Side, reason: 'resign' | 'disconnect'): GameState {
  return { ...s, status: winner, reason };
}

/** Rebuild a game from its move list (validated). Used for undo, replays and online sync. */
export function replay(ctx: Ctx, moves: Move[]): GameState {
  let s = initialState(ctx);
  for (const m of moves) s = applyMove(ctx, s, m);
  return s;
}

export function countPieces(s: GameState) {
  let tigers = 0;
  let goats = 0;
  for (const c of s.cells) {
    if (c === TIGER) tigers++;
    else if (c === GOAT) goats++;
  }
  return { tigers, goats };
}

/** Defensive invariant check: piece counts always add up. Throws on an inconsistent state. */
export function assertConsistent(ctx: Ctx, s: GameState) {
  const { tigers, goats } = countPieces(s);
  if (tigers + s.tigersToPlace !== ctx.rules.tigerCount) throw new Error(`tiger count ${tigers}+${s.tigersToPlace}`);
  if (goats + s.goatsToPlace + s.captured !== ctx.rules.goatCount)
    throw new Error(`goat count ${goats}+${s.goatsToPlace}+${s.captured}`);
  if (s.goatsToPlace < 0 || s.tigersToPlace < 0 || s.captured < 0) throw new Error('negative counter');
}
