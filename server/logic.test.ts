import { describe, expect, it } from 'vitest';
import {
  AWAY_MS,
  GameError,
  RoomDoc,
  UserDoc,
  claimForfeit,
  friendRemove,
  friendRequest,
  friendRespond,
  leave,
  move,
  newRoom,
  newUser,
  react,
  rematch,
  resign,
  roomCode,
  sanitizeMove,
  score,
  seat,
} from './logic';

const T0 = 1_800_000_000_000;
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as GameError).code;
  }
  return null;
};

function pair(): RoomDoc {
  const r = newRoom('ABC123', T0);
  seat(r, 'asha', 'Asha', 'goat');
  seat(r, 'bala', 'Bala');
  return r;
}

describe('rooms', () => {
  it('room codes are 6 unambiguous characters', () => {
    for (let i = 0; i < 50; i++) expect(roomCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });

  it('seats the host on their chosen side and the guest on the free one', () => {
    const r = pair();
    expect(r.seats.goat!.name).toBe('Asha');
    expect(r.seats.tiger!.name).toBe('Bala');
    expect(r.members).toEqual(['bala', 'asha']);
    expect(code(() => seat(r, 'chitra', 'C'))).toBe('roomFull');
    // re-joining your own room returns your seat
    expect(seat(r, 'asha', 'Asha')).toBe('goat');
  });

  it('cleans player names', () => {
    const r = newRoom('X', T0);
    seat(r, 'u', '<script>alert(1)</script>Kavin_with_a_very_long_name');
    expect(r.seats.tiger!.name).toBe('scriptalert1scriptKa');
  });

  it('validates every move on the server', () => {
    const r = pair();
    expect(code(() => move(r, 'bala', { kind: 'step', from: 0, to: 2 }, 0, T0))).toBe('notYourTurn');
    expect(code(() => move(r, 'zed', { kind: 'place', to: 19 }, 0, T0))).toBe('noRoom');
    expect(code(() => move(r, 'asha', { kind: 'place', to: 0 }, 0, T0))).toBe('illegal');
    expect(code(() => move(r, 'asha', { kind: 'jump', from: 1, over: 2, to: 3 }, 0, T0))).toBe('illegal');
    expect(code(() => move(r, 'asha', { kind: 'place', to: 19 }, 5, T0))).toBe('stale');
    move(r, 'asha', { kind: 'place', to: 19, evil: true }, 0, T0);
    expect(r.history).toEqual([{ kind: 'place', to: 19 }]);
    expect(r.turn).toBe('tiger');
    expect(r.ply).toBe(1);
    // the same submission twice is rejected as stale
    expect(code(() => move(r, 'asha', { kind: 'place', to: 20 }, 0, T0))).toBe('notYourTurn');
  });

  it('cannot move before the opponent joins', () => {
    const r = newRoom('X', T0);
    seat(r, 'asha', 'Asha', 'goat');
    expect(code(() => move(r, 'asha', { kind: 'place', to: 19 }, 0, T0))).toBe('waiting');
  });

  it('resign ends the game once', () => {
    const r = pair();
    expect(resign(r, 'asha', T0)).toBe(true);
    expect(r.forced).toEqual({ winner: 'tiger', reason: 'resign' });
    expect(r.status).toBe('tiger');
    expect(resign(r, 'asha', T0)).toBe(false);
    expect(code(() => move(r, 'bala', { kind: 'step', from: 0, to: 2 }, 0, T0))).toBe('gameOver');
  });

  it('forfeit can only be claimed after the opponent is away a full minute', () => {
    const r = pair();
    expect(code(() => claimForfeit(r, 'bala', T0 - 10_000, T0))).toBe('notAway');
    expect(claimForfeit(r, 'bala', T0 - AWAY_MS - 1, T0)).toBe(true);
    expect(r.forced).toEqual({ winner: 'tiger', reason: 'disconnect' });
  });

  it('leaving mid-game resigns; leaving an empty room deletes it', () => {
    const r = pair();
    expect(leave(r, 'asha', T0)).toBe('ended');
    expect(r.status).toBe('tiger');
    const w = newRoom('Y', T0);
    seat(w, 'asha', 'Asha');
    expect(leave(w, 'asha', T0)).toBe('delete');
  });

  it('rematch needs both players and swaps sides', () => {
    const r = pair();
    expect(code(() => rematch(r, 'asha', T0))).toBe('notOver');
    resign(r, 'asha', T0);
    expect(rematch(r, 'asha', T0)).toBe('waiting');
    expect(rematch(r, 'bala', T0)).toBe('started');
    expect(r.seats.tiger!.uid).toBe('asha');
    expect(r.seats.goat!.uid).toBe('bala');
    expect(r.history).toEqual([]);
    expect(r.game).toBe(2);
    expect(r.status).toBe('playing');
  });

  it('only whitelisted reactions, and not too fast', () => {
    const r = pair();
    expect(code(() => react(r, 'asha', '<b>', T0))).toBe('bad');
    react(r, 'asha', '👏', T0);
    expect(r.reaction).toEqual({ side: 'goat', emoji: '👏', at: T0 });
    expect(code(() => react(r, 'asha', '🔥', T0 + 100))).toBe('rate');
  });

  it('friend challenges keep the invited seat for the invitee', () => {
    const r = newRoom('Z', T0, { invitee: 'bala' });
    seat(r, 'asha', 'Asha', 'tiger');
    expect(code(() => seat(r, 'stranger', 'S'))).toBe('roomFull');
    expect(seat(r, 'bala', 'Bala')).toBe('goat');
  });

  it('sanitizes moves from the wire', () => {
    expect(sanitizeMove({ kind: 'jump', from: '1', over: 2, to: 3.5 })).toEqual({ kind: 'jump', from: -1, over: 2, to: -1 });
    expect(sanitizeMove(null)).toEqual({ kind: 'place', to: -1 });
  });
});

describe('scoring', () => {
  const users = () => {
    const a = newUser('asha', { display: 'Asha', region: 'tamilnadu' }, T0);
    const b = newUser('bala', { display: 'Bala', region: 'india' }, T0);
    return { a, b };
  };

  it('applies Elo once and counts wins by side', () => {
    const r = pair();
    const { a, b } = users();
    resign(r, 'asha', T0); // bala (tiger) wins
    expect(score(r, b, a, T0)).toBe(true);
    expect(b.rating).toBe(1216);
    expect(a.rating).toBe(1184);
    expect(b.wins).toBe(1);
    expect(b.tigerWins).toBe(1);
    expect(a.losses).toBe(1);
    expect(score(r, b, a, T0)).toBe(false); // already scored
    expect(b.rating).toBe(1216);
  });

  it('does not score unfinished games', () => {
    const r = pair();
    const { a, b } = users();
    expect(score(r, b, a, T0)).toBe(false);
  });

  it('records head-to-head only between friends', () => {
    const { a, b } = users();
    a.username = 'asha';
    friendRequest(a, b);
    friendRespond(b, a, true);
    const r = pair();
    resign(r, 'bala', T0); // asha (goat) wins
    score(r, b, a, T0);
    expect(a.h2h.bala).toEqual({ w: 1, l: 0, d: 0 });
    expect(b.h2h.asha).toEqual({ w: 0, l: 1, d: 0 });
  });
});

describe('friends', () => {
  const three = () => {
    const mk = (id: string): UserDoc => ({ ...newUser(id, { display: id }, T0), username: id });
    return { a: mk('asha'), b: mk('bala'), c: mk('chitra') };
  };

  it('request, accept, remove', () => {
    const { a, b } = three();
    expect(friendRequest(a, b)).toBe('sent');
    expect(b.incoming).toEqual(['asha']);
    expect(a.outgoing).toEqual(['bala']);
    friendRespond(b, a, true);
    expect(a.friends).toEqual(['bala']);
    expect(b.friends).toEqual(['asha']);
    expect(a.outgoing).toEqual([]);
    expect(code(() => friendRequest(a, b))).toBe('already');
    friendRemove(a, b);
    expect(a.friends).toEqual([]);
    expect(b.friends).toEqual([]);
  });

  it('mutual requests become friends straight away; decline clears both sides', () => {
    const { a, b, c } = three();
    friendRequest(c, a);
    expect(friendRequest(a, c)).toBe('friends');
    expect(a.friends).toEqual(['chitra']);
    friendRequest(a, b);
    friendRespond(b, a, false);
    expect(a.outgoing).toEqual([]);
    expect(b.incoming).toEqual([]);
    expect(code(() => friendRespond(b, a, true))).toBe('noRequest');
  });

  it('guests and self-requests are refused', () => {
    const { a, b } = three();
    expect(code(() => friendRequest(a, a))).toBe('self');
    a.username = null;
    expect(code(() => friendRequest(a, b))).toBe('needAccount');
  });
});
