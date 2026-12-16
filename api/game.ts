/**
 * The one server endpoint: POST /api/game { action, ...args }
 * Authorization: Bearer <Firebase ID token>
 *
 * Clients can read Firestore directly (rooms, users, invites) but every write
 * that matters goes through here, inside a transaction, validated by the same
 * rules engine the client uses.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Transaction } from 'firebase-admin/firestore';
import {
  GameError,
  ONLINE_MS,
  RoomDoc,
  USERNAME,
  UserDoc,
  addToPeriod,
  claimForfeit,
  cleanAvatar,
  cleanName,
  cleanRegion,
  friendRemove,
  friendRequest,
  friendRespond,
  leave,
  move,
  newRoom,
  newUser,
  periodKeys,
  type PeriodRow,
  react,
  rematch,
  resign,
  roomCode,
  score,
  seat,
  sideOf,
} from '../server/logic.js';

function app() {
  if (getApps().length) return getApps()[0];
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new GameError('notConfigured', 500);
  const json = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  return initializeApp({ credential: cert(json) });
}

const db = () => getFirestore(app());
const rooms = () => db().collection('apa_rooms');
const users = () => db().collection('apa_users');
/** Weekly and monthly boards: apa_periods/{w2026-51 | m2026-12}/players/{uid}. */
const periodRow = (key: string, uid: string) => db().collection('apa_periods').doc(key).collection('players').doc(uid);

type Ctx = { uid: string; anonymous: boolean; body: any; now: number };

async function getUser(tx: Transaction, uid: string): Promise<UserDoc | null> {
  const s = await tx.get(users().doc(uid));
  return s.exists ? (s.data() as UserDoc) : null;
}

async function getRoom(tx: Transaction, id: unknown): Promise<RoomDoc> {
  const s = await tx.get(rooms().doc(String(id ?? '').toUpperCase().slice(0, 6) || 'none'));
  if (!s.exists) throw new GameError('noRoom');
  return s.data() as RoomDoc;
}

/** Reads both players, scores the room if it just finished, writes everything. */
async function finishAndSave(tx: Transaction, room: RoomDoc, ended: boolean, now: number) {
  if (ended && !room.scored && room.seats.tiger && room.seats.goat) {
    const [t, g] = await Promise.all([getUser(tx, room.seats.tiger.uid), getUser(tx, room.seats.goat.uid)]);
    // Firestore transactions need every read before the first write, so read the period rows now.
    const { week, month } = periodKeys(now);
    const refs = [t, g].flatMap((u) => (u ? [week, month].map((k) => periodRow(k, u.uid)) : []));
    const prev = await Promise.all(refs.map(async (r) => ((await tx.get(r)).data() as PeriodRow | undefined) ?? null));
    if (score(room, t, g, now)) {
      tx.set(users().doc(t!.uid), t!);
      tx.set(users().doc(g!.uid), g!);
      // score() only succeeds with both users present, so refs = [t-week, t-month, g-week, g-month].
      [t!, t!, g!, g!].forEach((u, i) => tx.set(refs[i], addToPeriod(prev[i], u, room, now)));
    }
  }
  tx.set(rooms().doc(room.id), room);
}

async function uniqueRoomId(tx: Transaction) {
  for (let i = 0; i < 6; i++) {
    const id = roomCode();
    if (!(await tx.get(rooms().doc(id))).exists) return id;
  }
  throw new GameError('busy', 503);
}

const nameOf = (u: UserDoc | null, body: any) => (u ? u.display : cleanName(body?.name, 'Guest'));

const actions: Record<string, (c: Ctx) => Promise<unknown>> = {
  /** Make sure the user doc exists; called on every app start. */
  async hello({ uid, body, now }) {
    return db().runTransaction(async (tx) => {
      let u = await getUser(tx, uid);
      if (!u) {
        u = newUser(uid, body, now);
        tx.set(users().doc(uid), u);
      }
      return { user: u };
    });
  },

  async profile({ uid, anonymous, body, now }) {
    return db().runTransaction(async (tx) => {
      const u = (await getUser(tx, uid)) ?? newUser(uid, body, now);
      let claim: string | null = null;
      if (body.username !== undefined && body.username !== u.username) {
        if (anonymous) throw new GameError('needAccount');
        const name = String(body.username).trim().toLowerCase();
        if (!USERNAME.test(name)) throw new GameError('badUsername');
        const taken = await tx.get(db().collection('apa_usernames').doc(name));
        if (taken.exists && taken.data()!.uid !== uid) throw new GameError('taken');
        claim = name;
      }
      if (body.display !== undefined) u.display = cleanName(body.display, u.username ?? 'Guest');
      if (body.avatar !== undefined) u.avatar = cleanAvatar(body.avatar);
      if (body.region !== undefined) u.region = cleanRegion(body.region);
      if (claim) {
        if (u.username) tx.delete(db().collection('apa_usernames').doc(u.username));
        tx.set(db().collection('apa_usernames').doc(claim), { uid });
        u.username = claim;
      }
      tx.set(users().doc(uid), u);
      return { user: u };
    });
  },

  async create({ uid, body, now }) {
    return db().runTransaction(async (tx) => {
      const u = await getUser(tx, uid);
      const id = await uniqueRoomId(tx);
      const room = newRoom(id, now, { rulesId: body.rulesId });
      const side = seat(room, uid, nameOf(u, body), body.side);
      tx.set(rooms().doc(id), room);
      return { room: id, side };
    });
  },

  async join({ uid, body }) {
    return db().runTransaction(async (tx) => {
      const room = await getRoom(tx, body.room);
      const u = await getUser(tx, uid);
      const side = seat(room, uid, nameOf(u, body));
      tx.set(rooms().doc(room.id), room);
      return { room: room.id, side };
    });
  },

  async quick({ uid, body, now }) {
    return db().runTransaction(async (tx) => {
      const qRef = db().collection('apa_queue').doc('main');
      const q = (await tx.get(qRef)).data() as { uid: string; name: string; at: number } | undefined;
      const me = await getUser(tx, uid);
      if (q && q.uid !== uid && now - q.at < 45_000) {
        const them = await getUser(tx, q.uid);
        if (them && now - them.lastSeen < ONLINE_MS) {
          const id = await uniqueRoomId(tx);
          const room = newRoom(id, now, { quick: true });
          seat(room, q.uid, them.display, 'random');
          const side = seat(room, uid, nameOf(me, body));
          tx.set(rooms().doc(id), room);
          tx.update(users().doc(q.uid), { matchRoom: id });
          tx.delete(qRef);
          return { room: id, side };
        }
      }
      tx.set(qRef, { uid, name: nameOf(me, body), at: now });
      return { queued: true };
    });
  },

  async cancelQuick({ uid }) {
    return db().runTransaction(async (tx) => {
      const qRef = db().collection('apa_queue').doc('main');
      const q = (await tx.get(qRef)).data();
      if (q?.uid === uid) tx.delete(qRef);
      tx.set(users().doc(uid), { matchRoom: null }, { merge: true });
      return { ok: true };
    });
  },

  async move({ uid, body, now }) {
    return db().runTransaction(async (tx) => {
      const room = await getRoom(tx, body.room);
      const ended = move(room, uid, body.move, body.ply, now);
      await finishAndSave(tx, room, ended, now);
      return { ply: room.ply };
    });
  },

  async resign({ uid, body, now }) {
    return db().runTransaction(async (tx) => {
      const room = await getRoom(tx, body.room);
      await finishAndSave(tx, room, resign(room, uid, now), now);
      return { ok: true };
    });
  },

  async forfeit({ uid, body, now }) {
    return db().runTransaction(async (tx) => {
      const room = await getRoom(tx, body.room);
      const side = sideOf(room, uid);
      const opp = side && room.seats[side === 'tiger' ? 'goat' : 'tiger'];
      if (!opp) throw new GameError('waiting');
      const o = await getUser(tx, opp.uid);
      await finishAndSave(tx, room, claimForfeit(room, uid, o?.lastSeen ?? 0, now), now);
      return { ok: true };
    });
  },

  async leave({ uid, body, now }) {
    return db().runTransaction(async (tx) => {
      const room = await getRoom(tx, body.room).catch(() => null);
      if (!room) return { ok: true };
      const r = leave(room, uid, now);
      if (r === 'delete') tx.delete(rooms().doc(room.id));
      else await finishAndSave(tx, room, r === 'ended', now);
      return { ok: true };
    });
  },

  async rematch({ uid, body, now }) {
    return db().runTransaction(async (tx) => {
      const room = await getRoom(tx, body.room);
      const r = rematch(room, uid, now);
      tx.set(rooms().doc(room.id), room);
      return { status: r };
    });
  },

  async react({ uid, body, now }) {
    return db().runTransaction(async (tx) => {
      const room = await getRoom(tx, body.room);
      react(room, uid, body.emoji, now);
      tx.update(rooms().doc(room.id), { reaction: room.reaction });
      return { ok: true };
    });
  },

  // ---------- friends ----------

  async friendRequest({ uid, body }) {
    return db().runTransaction(async (tx) => {
      const name = String(body.username ?? '').trim().toLowerCase().replace(/^@/, '');
      const ref = USERNAME.test(name) ? await tx.get(db().collection('apa_usernames').doc(name)) : null;
      if (!ref?.exists) throw new GameError('noUser');
      const [me, target] = await Promise.all([getUser(tx, uid), getUser(tx, ref.data()!.uid)]);
      if (!me || !target) throw new GameError('noUser');
      const r = friendRequest(me, target);
      tx.set(users().doc(me.uid), me);
      tx.set(users().doc(target.uid), target);
      return { status: r };
    });
  },

  async friendRespond({ uid, body }) {
    return db().runTransaction(async (tx) => {
      const [me, from] = await Promise.all([getUser(tx, uid), getUser(tx, String(body.uid))]);
      if (!me || !from) throw new GameError('noUser');
      friendRespond(me, from, !!body.accept);
      tx.set(users().doc(me.uid), me);
      tx.set(users().doc(from.uid), from);
      return { ok: true };
    });
  },

  async friendRemove({ uid, body }) {
    return db().runTransaction(async (tx) => {
      const [me, o] = await Promise.all([getUser(tx, uid), getUser(tx, String(body.uid))]);
      if (!me || !o) throw new GameError('noUser');
      friendRemove(me, o);
      tx.set(users().doc(me.uid), me);
      tx.set(users().doc(o.uid), o);
      return { ok: true };
    });
  },

  async challenge({ uid, body, now }) {
    return db().runTransaction(async (tx) => {
      const [me, friend] = await Promise.all([getUser(tx, uid), getUser(tx, String(body.friend))]);
      if (!me || !friend || !me.friends.includes(friend.uid)) throw new GameError('notFriends');
      if (now - friend.lastSeen > ONLINE_MS) throw new GameError('friendOffline');
      const id = await uniqueRoomId(tx);
      const room = newRoom(id, now, { invitee: friend.uid });
      const side = seat(room, uid, me.display, body.side);
      tx.set(rooms().doc(id), room);
      tx.set(db().collection('apa_invites').doc(id), {
        id,
        room: id,
        from: uid,
        fromName: me.display,
        fromAvatar: me.avatar,
        to: friend.uid,
        side: side === 'tiger' ? 'goat' : 'tiger',
        status: 'open',
        at: now,
      });
      return { room: id, side };
    });
  },

  async decline({ uid, body }) {
    return db().runTransaction(async (tx) => {
      const ref = db().collection('apa_invites').doc(String(body.invite ?? '').toUpperCase().slice(0, 6) || 'none');
      const inv = (await tx.get(ref)).data();
      if (!inv || inv.to !== uid) throw new GameError('noRequest');
      tx.update(ref, { status: 'declined' });
      tx.delete(rooms().doc(inv.room));
      return { ok: true };
    });
  },

  async acceptInvite({ uid, body }) {
    const ref = db().collection('apa_invites').doc(String(body.invite ?? '').toUpperCase().slice(0, 6) || 'none');
    const inv = (await ref.get()).data();
    if (!inv || inv.to !== uid) throw new GameError('noRequest');
    await ref.update({ status: 'accepted' });
    return actions.join({ uid, anonymous: false, body: { room: inv.room }, now: Date.now() });
  },
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  try {
    const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    if (!token) throw new GameError('signIn', 401);
    let decoded;
    try {
      decoded = await getAuth(app()).verifyIdToken(token);
    } catch {
      throw new GameError('signIn', 401);
    }
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {});
    const fn = actions[String(body.action)];
    if (!fn) throw new GameError('bad');
    const out = await fn({ uid: decoded.uid, anonymous: decoded.firebase?.sign_in_provider === 'anonymous', body, now: Date.now() });
    return res.status(200).json(out);
  } catch (e) {
    if (e instanceof GameError) return res.status(e.status).json({ error: e.code });
    console.error('[api/game]', e);
    return res.status(500).json({ error: 'server' });
  }
}

