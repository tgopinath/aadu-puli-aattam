/**
 * Online play over Firebase. Keeps the same message-style interface the UI
 * was built on (send intents, listen for 'joined' / 'state' / ... events),
 * but intents go to /api/game and updates arrive from Firestore listeners.
 */
import { collection, doc, getDoc, onSnapshot, query, updateDoc, where, type Unsubscribe } from 'firebase/firestore';
import type { Side } from '../engine/rules';
import type { ClientMsg, ServerMsg } from '../shared/protocol';
import { ApiError, callApi, currentUser, fb, firebaseConfigured } from './firebase';
import { store } from './store';

type Listener = (m: ServerMsg | { t: 'conn'; status: ConnStatus }) => void;
export type ConnStatus = 'connecting' | 'open' | 'reconnecting' | 'down';

const SESSION_KEY = 'apa.online';
const ONLINE_MS = 90_000;
const AWAY_MS = 60_000;

export class OnlineClient {
  private listeners = new Set<Listener>();
  private started: Promise<void> | null = null;
  private uid: string | null = null;
  private unsubRoom: Unsubscribe | null = null;
  private unsubOpp: Unsubscribe | null = null;
  private unsubMe: Unsubscribe | null = null;
  private unsubInv: Unsubscribe[] = [];
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private awayTimer: ReturnType<typeof setInterval> | null = null;
  private oppUid: string | null = null;
  private oppSeen = 0;
  private lastReactionAt = 0;
  private queued = false;
  private seenInvites = new Set<string>();
  status: ConnStatus = 'connecting';
  room: string | null = null;
  token: string | null = null;
  side: Side | null = null;
  last: Extract<ServerMsg, { t: 'state' }> | null = null;

  constructor() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null');
      if (saved?.room) this.room = saved.room;
    } catch {
      /* ignore */
    }
  }

  private emit(m: ServerMsg | { t: 'conn'; status: ConnStatus }) {
    this.listeners.forEach((f) => f(m));
  }

  private setStatus(s: ConnStatus) {
    this.status = s;
    this.emit({ t: 'conn', status: s });
  }

  on(f: Listener) {
    this.listeners.add(f);
    return () => {
      this.listeners.delete(f);
    };
  }

  /** Sign in (as guest if needed), register presence and start listeners. */
  connect(): Promise<void> {
    if (this.started) return this.started;
    if (!firebaseConfigured()) {
      this.setStatus('down');
      return Promise.resolve();
    }
    this.started = (async () => {
      try {
        const user = await currentUser();
        this.uid = user.uid;
        const p = store.get().profile;
        await callApi('hello', { display: p.name, avatar: p.avatar, region: p.region });
        this.startPresence();
        this.watchMe();
        this.watchInvites();
        this.setStatus('open');
        if (this.room) this.watchRoom(this.room);
      } catch {
        this.started = null;
        this.setStatus('down');
      }
    })();
    return this.started;
  }

  /** After sign-in / sign-out the user changes: restart everything. */
  async hello() {
    this.stopAll();
    this.started = null;
    await this.connect();
  }

  private stopAll() {
    this.unsubRoom?.();
    this.unsubOpp?.();
    this.unsubMe?.();
    this.unsubInv.forEach((u) => u());
    this.unsubRoom = this.unsubOpp = this.unsubMe = null;
    this.unsubInv = [];
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.awayTimer) clearInterval(this.awayTimer);
    this.heartbeat = this.awayTimer = null;
  }

  private startPresence() {
    const { db } = fb();
    const beat = () => {
      if (!this.uid || document.visibilityState === 'hidden') return;
      updateDoc(doc(db, 'apa_users', this.uid), { lastSeen: Date.now() }).catch(() => {});
    };
    beat();
    this.heartbeat = setInterval(beat, 30_000);
    document.addEventListener('visibilitychange', beat);
  }

  private watchMe() {
    const { db } = fb();
    let first = true;
    this.unsubMe = onSnapshot(doc(db, 'apa_users', this.uid!), async (snap) => {
      const d = snap.data();
      if (!d) return;
      if (!first) this.emit({ t: 'friendsChanged' });
      first = false;
      if (d.username) store.setProfile({ username: d.username, token: this.uid });
      if (d.matchRoom && this.queued) {
        this.queued = false;
        updateDoc(doc(db, 'apa_users', this.uid!), { matchRoom: null }).catch(() => {});
        const r = await getDoc(doc(db, 'apa_rooms', d.matchRoom));
        const seats = r.data()?.seats;
        const side: Side | null = seats?.tiger?.uid === this.uid ? 'tiger' : seats?.goat?.uid === this.uid ? 'goat' : null;
        if (side) this.joined(d.matchRoom, side);
      }
    });
  }

  private watchInvites() {
    const { db } = fb();
    const recent = (at: number) => Date.now() - at < 2 * 60_000;
    this.unsubInv.push(
      onSnapshot(query(collection(db, 'apa_invites'), where('to', '==', this.uid), where('status', '==', 'open')), (qs) => {
        qs.docChanges().forEach((c) => {
          const v = c.doc.data();
          if (c.type === 'removed' || this.seenInvites.has(v.id) || !recent(v.at)) return;
          this.seenInvites.add(v.id);
          this.emit({ t: 'challenged', room: v.room, from: { id: v.from, display: v.fromName, avatar: v.fromAvatar }, side: v.side });
        });
      }),
      onSnapshot(query(collection(db, 'apa_invites'), where('from', '==', this.uid), where('status', '==', 'declined')), (qs) => {
        qs.docChanges().forEach((c) => {
          const v = c.doc.data();
          if (c.type === 'added' && recent(v.at) && v.room === this.room) {
            this.forget();
            this.emit({ t: 'challengeDeclined', by: '' });
          }
        });
      }),
    );
  }

  private joined(room: string, side: Side) {
    this.room = room;
    this.side = side;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ room }));
    } catch {
      /* ignore */
    }
    this.emit({ t: 'joined', room, side, token: '', rulesId: 'traditional' });
    this.watchRoom(room);
  }

  private watchRoom(id: string) {
    const { db } = fb();
    this.unsubRoom?.();
    this.unsubOpp?.();
    this.oppUid = null;
    const openedAt = Date.now();
    this.unsubRoom = onSnapshot(
      doc(db, 'apa_rooms', id),
      (snap) => {
        const r = snap.data();
        if (!r) {
          if (this.room === id) {
            this.forget();
            this.emit({ t: 'error', code: 'noRoom' });
          }
          return;
        }
        const mine: Side | null = r.seats.tiger?.uid === this.uid ? 'tiger' : r.seats.goat?.uid === this.uid ? 'goat' : null;
        if (!mine) return;
        if (mine !== this.side) {
          this.side = mine;
          this.emit({ t: 'joined', room: id, side: mine, token: '', rulesId: r.rulesId });
        }
        const opp = r.seats[mine === 'tiger' ? 'goat' : 'tiger'];
        if (opp && opp.uid !== this.oppUid) this.watchOpp(opp.uid);
        if (r.reaction && r.reaction.at > Math.max(this.lastReactionAt, openedAt - 1000)) {
          this.lastReactionAt = r.reaction.at;
          this.emit({ t: 'reaction', side: r.reaction.side, emoji: r.reaction.emoji });
        }
        const oppSide: Side = mine === 'tiger' ? 'goat' : 'tiger';
        if (r.rematch?.includes(oppSide) && !r.rematch.includes(mine)) this.emit({ t: 'rematchRequested' });
        this.last = {
          t: 'state',
          room: id,
          game: r.game,
          rulesId: r.rulesId ?? 'traditional',
          history: r.history,
          forced: r.forced,
          players: {
            tiger: r.seats.tiger ? { name: r.seats.tiger.name, online: mine === 'tiger' || this.oppOnline() } : null,
            goat: r.seats.goat ? { name: r.seats.goat.name, online: mine === 'goat' || this.oppOnline() } : null,
          },
        };
        (this.last as any).status = r.status;
        this.emit(this.last);
        this.checkAway();
      },
      () => this.emit({ t: 'error', code: 'noRoom' }),
    );
  }

  private oppOnline() {
    return !this.oppUid || Date.now() - this.oppSeen < ONLINE_MS;
  }

  private watchOpp(uid: string) {
    const { db } = fb();
    this.unsubOpp?.();
    this.oppUid = uid;
    this.oppSeen = Date.now();
    this.unsubOpp = onSnapshot(doc(db, 'apa_users', uid), (s) => {
      this.oppSeen = s.data()?.lastSeen ?? 0;
      if (this.last) this.reemit();
    });
    if (this.awayTimer) clearInterval(this.awayTimer);
    this.awayTimer = setInterval(() => this.checkAway(), 5000);
  }

  private wasOnline = true;
  private reemit() {
    if (!this.last) return;
    const on = this.oppOnline();
    const mine = this.side;
    const p = this.last.players;
    this.last = {
      ...this.last,
      players: {
        tiger: p.tiger ? { ...p.tiger, online: mine === 'tiger' || on } : null,
        goat: p.goat ? { ...p.goat, online: mine === 'goat' || on } : null,
      },
    };
    this.emit(this.last);
  }

  /** If the opponent's heartbeat stops, count down and then claim the win. */
  private checkAway() {
    const st = this.last as any;
    if (!st || st.status !== 'playing' || st.forced || !this.oppUid) return;
    const on = this.oppOnline();
    if (on !== this.wasOnline) {
      this.wasOnline = on;
      this.reemit();
    }
    if (on) return;
    const left = Math.ceil((AWAY_MS + ONLINE_MS - (Date.now() - this.oppSeen)) / 1000);
    if (left > 0) this.emit({ t: 'opponentAway', seconds: Math.min(60, left) });
    else callApi('forfeit', { room: this.room }).catch(() => {});
  }

  private fail(e: unknown) {
    const code = e instanceof ApiError ? e.code : 'bad';
    if (code === 'stale' && this.last) return this.emit(this.last);
    this.emit({ t: 'error', code: code as any });
  }

  send(m: ClientMsg) {
    void this.dispatch(m).catch((e) => this.fail(e));
  }

  private async dispatch(m: ClientMsg) {
    await this.connect();
    const name = store.get().profile.name;
    switch (m.t) {
      case 'create': {
        const r = await callApi<{ room: string; side: Side }>('create', { side: m.side, name, rulesId: m.rulesId });
        return this.joined(r.room, r.side);
      }
      case 'join': {
        const r = await callApi<{ room: string; side: Side }>('join', { room: m.room, name });
        return this.joined(r.room, r.side);
      }
      case 'quick': {
        this.queued = true;
        const r = await callApi<{ room?: string; side?: Side; queued?: boolean }>('quick', { name });
        if (r.room && r.side) {
          this.queued = false;
          return this.joined(r.room, r.side);
        }
        return this.emit({ t: 'queued' });
      }
      case 'cancelQuick':
        this.queued = false;
        return void (await callApi('cancelQuick'));
      case 'move':
        return void (await callApi('move', { room: this.room, move: m.move, ply: m.ply }));
      case 'resign':
        return void (await callApi('resign', { room: this.room }));
      case 'rematch':
        return void (await callApi('rematch', { room: this.room }));
      case 'react':
        return void (await callApi('react', { room: this.room, emoji: m.emoji }));
      case 'challenge': {
        const r = await callApi<{ room: string; side: Side }>('challenge', { friend: m.friendId, side: m.side });
        return this.joined(r.room, r.side);
      }
      case 'declineChallenge':
        return void (await callApi('decline', { invite: m.room }));
      case 'leave': {
        const room = this.room;
        this.forget();
        if (room) await callApi('leave', { room });
        return;
      }
      default:
        return;
    }
  }

  forget() {
    this.unsubRoom?.();
    this.unsubOpp?.();
    this.unsubRoom = this.unsubOpp = null;
    if (this.awayTimer) clearInterval(this.awayTimer);
    this.awayTimer = null;
    this.oppUid = null;
    this.last = null;
    this.room = null;
    this.side = null;
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
  }

  leave() {
    this.send({ t: 'leave' });
  }

  close() {
    this.stopAll();
  }

  inviteLink(code: string) {
    return `${location.origin}${location.pathname}?room=${code}`;
  }
}

/** HTTP base for API calls (same origin on Vercel). */
export const apiBase = () => '';

let shared: OnlineClient | null = null;
export const online = () => (shared ??= new OnlineClient());
