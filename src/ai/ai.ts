import {
  Ctx,
  EMPTY,
  GOAT,
  GameState,
  Move,
  TIGER,
  applyMove,
  legalMoves,
  moveKey,
  positionKey,
} from '../engine/rules';

export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';

const WIN = 100_000;

/**
 * Static evaluation from the tiger's point of view (positive = good for tigers).
 * Looks at captures, tiger mobility, goats left hanging, trapped tigers and
 * how solid the goat formation is.
 */
export function evaluate(ctx: Ctx, s: GameState): number {
  if (s.status === 'tiger') return WIN - s.ply;
  if (s.status === 'goat') return -WIN + s.ply;
  if (s.status === 'draw') return 0;
  const { adj, jumps } = ctx.board;
  const c = s.cells;
  let mobility = 0;
  let threats = 0;
  let trapped = 0;
  const threatened = new Set<number>();
  for (let i = 0; i < c.length; i++) {
    if (c[i] !== TIGER) continue;
    let m = 0;
    for (const to of adj[i]) if (c[to] === EMPTY) m++;
    for (const j of jumps[i]) {
      if (c[j.over] === GOAT && c[j.to] === EMPTY) {
        threats++;
        threatened.add(j.over);
        m++;
      }
    }
    if (m === 0) trapped++;
    mobility += m;
  }
  // Goats that touch other goats are harder to pick off.
  let support = 0;
  for (let i = 0; i < c.length; i++) {
    if (c[i] !== GOAT) continue;
    for (const to of adj[i]) if (c[to] === GOAT) support++;
  }
  let score = s.captured * 1000 + mobility * 14 + threatened.size * 90 - trapped * 220 - support * 3;
  // Threats matter far more when the tiger is the one to move.
  if (s.turn === 'tiger' && threats > 0) score += 350;
  // Goats in hand are a resource; the side that keeps them flexible is better off.
  score -= s.goatsToPlace * 6;
  return score;
}

type Flag = 0 | 1 | 2; // exact, lower, upper
interface TTEntry {
  depth: number;
  score: number;
  flag: Flag;
  best?: string;
}

class Searcher {
  tt = new Map<string, TTEntry>();
  nodes = 0;
  deadline = Infinity;
  aborted = false;
  constructor(private ctx: Ctx) {}

  private order(moves: Move[], ttBest?: string): Move[] {
    const score = (m: Move) => (ttBest && moveKey(m) === ttBest ? 1e6 : m.kind === 'jump' ? 1e5 : m.kind === 'endChain' ? -1 : 0);
    return moves.map((m) => ({ m, k: score(m) })).sort((a, b) => b.k - a.k).map((x) => x.m);
  }

  negamax(s: GameState, depth: number, alpha: number, beta: number): number {
    this.nodes++;
    if ((this.nodes & 1023) === 0 && performance.now() > this.deadline) this.aborted = true;
    if (this.aborted) return 0;
    const color = s.turn === 'tiger' ? 1 : -1;
    if (s.status !== 'playing' || depth === 0) return color * evaluate(this.ctx, s);

    const key = positionKey(s);
    const hit = this.tt.get(key);
    const a0 = alpha;
    if (hit && hit.depth >= depth) {
      if (hit.flag === 0) return hit.score;
      if (hit.flag === 1) alpha = Math.max(alpha, hit.score);
      else beta = Math.min(beta, hit.score);
      if (alpha >= beta) return hit.score;
    }

    const moves = this.order(legalMoves(this.ctx, s), hit?.best);
    let best = -Infinity;
    let bestKey: string | undefined;
    for (const m of moves) {
      const child = applyMove(this.ctx, s, m, { validate: false, track: false });
      // During a chain capture the same side moves again, so don't flip the sign.
      const same = child.turn === s.turn && child.status === 'playing';
      const v = same ? this.negamax(child, depth - 1, alpha, beta) : -this.negamax(child, depth - 1, -beta, -alpha);
      if (this.aborted) return 0;
      if (v > best) {
        best = v;
        bestKey = moveKey(m);
      }
      alpha = Math.max(alpha, v);
      if (alpha >= beta) break;
    }
    const flag: Flag = best <= a0 ? 2 : best >= beta ? 1 : 0;
    this.tt.set(key, { depth, score: best, flag, best: bestKey });
    return best;
  }

  /** Score every root move at a fixed depth. With `exact`, every root move gets a full window so its score is exact. */
  rootScores(s: GameState, depth: number, prevBest?: string, exact = false): { move: Move; score: number }[] {
    const moves = this.order(legalMoves(this.ctx, s), prevBest);
    const out: { move: Move; score: number }[] = [];
    let alpha = -Infinity;
    for (const m of moves) {
      const child = applyMove(this.ctx, s, m, { validate: false, track: false });
      const same = child.turn === s.turn && child.status === 'playing';
      const v = same ? this.negamax(child, depth - 1, alpha, Infinity) : -this.negamax(child, depth - 1, -Infinity, -alpha);
      if (this.aborted) break;
      out.push({ move: m, score: v });
      if (!exact) alpha = Math.max(alpha, v);
    }
    return out;
  }
}

export interface ChooseOptions {
  rng?: () => number;
  /** Time budget for expert search in ms. */
  timeMs?: number;
}

export interface AiResult {
  move: Move;
  depth: number;
  nodes: number;
}

/** Pick a move for the side to move. Always returns one of legalMoves(). */
export function chooseMove(ctx: Ctx, s: GameState, difficulty: Difficulty, opts: ChooseOptions = {}): AiResult {
  const rng = opts.rng ?? Math.random;
  const moves = legalMoves(ctx, s);
  if (moves.length === 0) throw new Error('No legal moves');
  if (moves.length === 1) return { move: moves[0], depth: 0, nodes: 0 };

  if (difficulty === 'easy') return { move: easyMove(ctx, s, moves, rng), depth: 1, nodes: moves.length };

  const searcher = new Searcher(ctx);
  const pick = (scored: { move: Move; score: number }[], slack: number) => {
    const top = Math.max(...scored.map((x) => x.score));
    const near = scored.filter((x) => x.score >= top - slack);
    return near[Math.floor(rng() * near.length)].move;
  };

  if (difficulty === 'medium') {
    const scored = searcher.rootScores(s, 2, undefined, true);
    return { move: pick(scored, 60), depth: 2, nodes: searcher.nodes };
  }
  if (difficulty === 'hard') {
    const scored = searcher.rootScores(s, 4, undefined, true);
    return { move: pick(scored, 10), depth: 4, nodes: searcher.nodes };
  }

  // expert: iterative deepening with a time budget, transposition table and move ordering
  searcher.deadline = performance.now() + (opts.timeMs ?? 1400);
  let best: Move = moves[0];
  let bestDepth = 0;
  for (let d = 2; d <= 12; d++) {
    const scored = searcher.rootScores(s, d, moveKey(best));
    if (searcher.aborted) break;
    scored.sort((a, b) => b.score - a.score);
    best = scored[0].move;
    bestDepth = d;
    if (Math.abs(scored[0].score) > WIN / 2) break; // forced result found
  }
  return { move: best, depth: bestDepth, nodes: searcher.nodes };
}

function easyMove(ctx: Ctx, s: GameState, moves: Move[], rng: () => number): Move {
  if (s.turn === 'tiger') {
    const jumps = moves.filter((m) => m.kind === 'jump');
    if (jumps.length && rng() < 0.75) return jumps[Math.floor(rng() * jumps.length)];
  } else if (rng() < 0.5) {
    // Basic sense: prefer goat moves that don't hand the tiger a capture.
    const safe = moves.filter((m) => {
      const n = applyMove(ctx, s, m, { validate: false, track: false });
      return !legalMoves(ctx, n).some((x) => x.kind === 'jump');
    });
    if (safe.length) return safe[Math.floor(rng() * safe.length)];
  }
  return moves[Math.floor(rng() * moves.length)];
}
