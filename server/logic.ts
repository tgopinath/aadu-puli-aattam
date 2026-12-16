/**
 * Server-authoritative game logic, written as pure functions over plain
 * documents so the Vercel API (api/game.ts) can run them inside Firestore
 * transactions and the tests can run them in memory.
 */
import {
  GameState,
  IllegalMoveError,
  Move,
  Side,
  Status,
  TRADITIONAL,
  applyMove,
  forceResult,
  getRules,
  makeCtx,
  replay,
} from '../src/engine/rules.js';
import { REACTIONS, REGIONS, type Region } from '../src/shared/protocol.js';
export { periodKeys } from '../src/shared/periods.js';

export class GameError extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

export interface Seat {
  uid: string;
  name: string;
}

export interface RoomDoc {
  id: string;
  rulesId: string;
  seats: { tiger: Seat | null; goat: Seat | null };
  /** uids seated, for queries */
  members: string[];
  history: Move[];
  forced: { winner: Side; reason: 'resign' | 'disconnect' } | null;
  status: Status;
  turn: Side;
  ply: number;
  game: number;
  invitee: string | null;
  quick: boolean;
  rematch: Side[];
  scored: boolean;
  reaction: { side: Side; emoji: string; at: number } | null;
  createdAt: number;
  updatedAt: number;
}

export interface UserDoc {
  uid: string;
  username: string | null;
  display: string;
  avatar: string;
  region: Region;
  friends: string[];
  incoming: string[];
  outgoing: string[];
  h2h: Record<string, { w: number; l: number; d: number }>;
  rating?: number;
  wins: number;
  losses: number;
  draws: number;
  tigerWins: number;
  goatWins: number;
  lastSeen: number;
  matchRoom: string | null;
  createdAt: number;
}

export const AWAY_MS = 60_000;
export const ONLINE_MS = 90_000;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const AVATARS = ['🐯', '🐐', '🦁', '🐘', '🦚', '🪔', '🌺', '🥥', '🏏', '🎶', '🌙', '⭐'];
/** Boards a private room may be created on. Quick match and friend challenges stay on the Tamil board. */
export const ONLINE_RULES = ['traditional', 'baghChal'] as const;
export const cleanRulesId = (id: unknown): string => (ONLINE_RULES.includes(id as never) ? (id as string) : TRADITIONAL.id);
const ctxOf = (room: RoomDoc) => makeCtx(getRules(cleanRulesId(room.rulesId)));
const other = (s: Side): Side => (s === 'tiger' ? 'goat' : 'tiger');

export const cleanName = (n: unknown, fallback = 'Player') =>
  (typeof n === 'string' ? n.replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 20) : '') || fallback;
export const cleanRegion = (r: unknown): Region => (REGIONS.includes(r as Region) ? (r as Region) : 'world');
export const cleanAvatar = (a: unknown) => (AVATARS.includes(a as string) ? (a as string) : '🐯');
export const USERNAME = /^[a-z0-9_]{3,20}$/;

export function roomCode(rand: () => number = Math.random) {
  return Array.from({ length: 6 }, () => ALPHABET[Math.floor(rand() * ALPHABET.length)]).join('');
}

export function newUser(uid: string, body: any, now: number): UserDoc {
  return {
    uid,
    username: null,
    display: cleanName(body?.display, 'Guest'),
    avatar: cleanAvatar(body?.avatar),
    region: cleanRegion(body?.region),
    friends: [],
    incoming: [],
    outgoing: [],
    h2h: {},
    wins: 0,
    losses: 0,
    draws: 0,
    tigerWins: 0,
    goatWins: 0,
    lastSeen: now,
    matchRoom: null,
    createdAt: now,
  };
}

export function newRoom(id: string, now: number, opts: { quick?: boolean; invitee?: string | null; rulesId?: unknown } = {}): RoomDoc {
  const rulesId = cleanRulesId(opts.rulesId);
  return {
    id,
    rulesId,
    seats: { tiger: null, goat: null },
    members: [],
    history: [],
    forced: null,
    status: 'playing',
    turn: getRules(rulesId).firstPlayer,
    ply: 0,
    game: 1,
    invitee: opts.invitee ?? null,
    quick: !!opts.quick,
    rematch: [],
    scored: false,
    reaction: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function sideOf(room: RoomDoc, uid: string): Side | null {
  if (room.seats.tiger?.uid === uid) return 'tiger';
  if (room.seats.goat?.uid === uid) return 'goat';
  return null;
}

export function seat(room: RoomDoc, uid: string, name: string, want: Side | 'random' | 'free' = 'free', rand = Math.random): Side {
  const already = sideOf(room, uid);
  if (already) return already;
  if (room.invitee && room.members.length > 0 && room.invitee !== uid) throw new GameError('roomFull');
  const free = (['tiger', 'goat'] as Side[]).filter((s) => !room.seats[s]);
  if (!free.length) throw new GameError('roomFull');
  let side: Side;
  if (want === 'tiger' || want === 'goat') side = free.includes(want) ? want : free[0];
  else if (want === 'random' && free.length === 2) side = rand() < 0.5 ? 'tiger' : 'goat';
  else side = free[0];
  room.seats[side] = { uid, name: cleanName(name) };
  room.members = [room.seats.tiger?.uid, room.seats.goat?.uid].filter((x): x is string => !!x);
  return side;
}

function state(room: RoomDoc): GameState {
  let s = replay(ctxOf(room), room.history);
  if (room.forced) s = forceResult(s, room.forced.winner, room.forced.reason);
  return s;
}

const finished = (room: RoomDoc) => room.status !== 'playing';

function sync(room: RoomDoc, s: GameState, now: number) {
  room.status = s.status;
  room.turn = s.turn;
  room.ply = s.ply;
  room.updatedAt = now;
}

/** Validate and apply a move. Returns true when the move ended the game. */
export function move(room: RoomDoc, uid: string, m: unknown, ply: unknown, now: number): boolean {
  const side = sideOf(room, uid);
  if (!side) throw new GameError('noRoom');
  if (finished(room)) throw new GameError('gameOver');
  if (!room.seats.tiger || !room.seats.goat) throw new GameError('waiting');
  if (room.turn !== side) throw new GameError('notYourTurn');
  if (ply !== room.ply) throw new GameError('stale', 409);
  const s0 = state(room);
  let s1: GameState;
  try {
    s1 = applyMove(ctxOf(room), s0, sanitizeMove(m));
  } catch (e) {
    if (e instanceof IllegalMoveError) throw new GameError('illegal');
    throw e;
  }
  room.history = s1.history;
  sync(room, s1, now);
  return finished(room);
}

export function resign(room: RoomDoc, uid: string, now: number): boolean {
  const side = sideOf(room, uid);
  if (!side) throw new GameError('noRoom');
  if (finished(room)) return false;
  room.forced = { winner: other(side), reason: 'resign' };
  sync(room, state(room), now);
  return true;
}

/** Claim the win when the opponent has been offline for over a minute. */
export function claimForfeit(room: RoomDoc, uid: string, oppLastSeen: number, now: number): boolean {
  const side = sideOf(room, uid);
  if (!side) throw new GameError('noRoom');
  if (finished(room) || !room.seats[other(side)]) return false;
  if (now - oppLastSeen < AWAY_MS) throw new GameError('notAway');
  room.forced = { winner: side, reason: 'disconnect' };
  sync(room, state(room), now);
  return true;
}

/** Leaving mid-game counts as resigning. Returns 'delete' when the room is empty. */
export function leave(room: RoomDoc, uid: string, now: number): 'ended' | 'left' | 'delete' {
  const side = sideOf(room, uid);
  if (!side) return 'left';
  if (!finished(room) && room.seats[other(side)]) {
    resign(room, uid, now);
    return 'ended';
  }
  room.seats[side] = null;
  room.members = room.members.filter((m) => m !== uid);
  room.updatedAt = now;
  return room.members.length ? 'left' : 'delete';
}

export function rematch(room: RoomDoc, uid: string, now: number): 'waiting' | 'started' {
  const side = sideOf(room, uid);
  if (!side) throw new GameError('noRoom');
  if (!finished(room)) throw new GameError('notOver');
  if (!room.rematch.includes(side)) room.rematch.push(side);
  room.updatedAt = now;
  if (room.rematch.length < 2) return 'waiting';
  const { tiger, goat } = room.seats;
  room.seats = { tiger: goat, goat: tiger };
  room.history = [];
  room.forced = null;
  room.rematch = [];
  room.scored = false;
  room.game++;
  room.reaction = null;
  sync(room, state(room), now);
  return 'started';
}

export function react(room: RoomDoc, uid: string, emoji: unknown, now: number) {
  const side = sideOf(room, uid);
  if (!side) throw new GameError('noRoom');
  if (!REACTIONS.includes(emoji as string)) throw new GameError('bad');
  if (room.reaction && room.reaction.side === side && now - room.reaction.at < 800) throw new GameError('rate', 429);
  room.reaction = { side, emoji: emoji as string, at: now };
}

/**
 * Elo update and win/loss counters for a finished game, applied once.
 * Mutates the two user docs; returns false when nothing was scored.
 */
export function score(room: RoomDoc, tiger: UserDoc | null, goat: UserDoc | null, now: number): boolean {
  if (room.scored || !finished(room) || !tiger || !goat || tiger.uid === goat.uid) return false;
  room.scored = true;
  const rt = tiger.rating ?? 1200;
  const rg = goat.rating ?? 1200;
  const exp = 1 / (1 + 10 ** ((rg - rt) / 400));
  const s = room.status === 'tiger' ? 1 : room.status === 'goat' ? 0 : 0.5;
  const delta = Math.round(32 * (s - exp));
  tiger.rating = rt + delta;
  goat.rating = rg - delta;
  const friends = tiger.friends.includes(goat.uid);
  const h = (a: UserDoc, b: UserDoc) => (a.h2h[b.uid] ??= { w: 0, l: 0, d: 0 });
  if (room.status === 'draw') {
    tiger.draws++;
    goat.draws++;
    if (friends) {
      h(tiger, goat).d++;
      h(goat, tiger).d++;
    }
  } else {
    const [w, l] = room.status === 'tiger' ? [tiger, goat] : [goat, tiger];
    w.wins++;
    l.losses++;
    if (room.status === 'tiger') tiger.tigerWins++;
    else goat.goatWins++;
    if (friends) {
      h(w, l).w++;
      h(l, w).l++;
    }
  }
  void now;
  return true;
}

// ---------- weekly / monthly leaderboards ----------

/** One player's row in a period leaderboard: apa_periods/{key}/players/{uid}. */
export interface PeriodRow {
  uid: string;
  display: string;
  avatar: string;
  region: Region;
  pts: number;
  wins: number;
  losses: number;
  draws: number;
  updatedAt: number;
}

import { DRAW_PTS, WIN_PTS } from '../src/shared/periods.js';
export { DRAW_PTS, WIN_PTS };

/**
 * Add one finished, scored game to a player's period row (creating it when missing).
 * Call only after score() returned true, so each game counts once.
 */
export function addToPeriod(prev: PeriodRow | null, user: UserDoc, room: RoomDoc, now: number): PeriodRow {
  const side = sideOf(room, user.uid);
  const row: PeriodRow = prev
    ? { ...prev }
    : { uid: user.uid, display: user.display, avatar: user.avatar, region: user.region, pts: 0, wins: 0, losses: 0, draws: 0, updatedAt: now };
  row.display = user.display;
  row.avatar = user.avatar;
  row.region = user.region;
  if (room.status === 'draw') {
    row.draws++;
    row.pts += DRAW_PTS;
  } else if (room.status === side) {
    row.wins++;
    row.pts += WIN_PTS;
  } else {
    row.losses++;
  }
  row.updatedAt = now;
  return row;
}

// ---------- friends ----------

export function friendRequest(me: UserDoc, target: UserDoc): 'sent' | 'friends' {
  if (!me.username) throw new GameError('needAccount');
  if (target.uid === me.uid) throw new GameError('self');
  if (me.friends.includes(target.uid)) throw new GameError('already');
  if (me.friends.length >= 200) throw new GameError('tooMany');
  if (me.incoming.includes(target.uid)) {
    friendRespond(me, target, true);
    return 'friends';
  }
  if (!me.outgoing.includes(target.uid)) me.outgoing.push(target.uid);
  if (!target.incoming.includes(me.uid)) target.incoming.push(me.uid);
  return 'sent';
}

export function friendRespond(me: UserDoc, from: UserDoc, accept: boolean) {
  if (!me.incoming.includes(from.uid)) throw new GameError('noRequest');
  me.incoming = me.incoming.filter((x) => x !== from.uid);
  from.outgoing = from.outgoing.filter((x) => x !== me.uid);
  if (accept) {
    if (!me.friends.includes(from.uid)) me.friends.push(from.uid);
    if (!from.friends.includes(me.uid)) from.friends.push(me.uid);
  }
}

export function friendRemove(me: UserDoc, o: UserDoc) {
  me.friends = me.friends.filter((x) => x !== o.uid);
  o.friends = o.friends.filter((x) => x !== me.uid);
  me.outgoing = me.outgoing.filter((x) => x !== o.uid);
  o.incoming = o.incoming.filter((x) => x !== me.uid);
  me.incoming = me.incoming.filter((x) => x !== o.uid);
  o.outgoing = o.outgoing.filter((x) => x !== me.uid);
}

/** Never trust shape from the wire: rebuild the move from known fields only. */
export function sanitizeMove(m: any): Move {
  const n = (v: unknown) => (Number.isInteger(v) ? (v as number) : -1);
  switch (m?.kind) {
    case 'place':
      return { kind: 'place', to: n(m.to) };
    case 'step':
      return { kind: 'step', from: n(m.from), to: n(m.to) };
    case 'jump':
      return { kind: 'jump', from: n(m.from), over: n(m.over), to: n(m.to) };
    case 'endChain':
      return { kind: 'endChain' };
    default:
      return { kind: 'place', to: -1 };
  }
}
