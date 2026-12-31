import {
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  signInAnonymously,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { periodKeys } from '../shared/periods';
import type { PublicUser } from '../shared/protocol';
import { ApiError, callApi, currentUser, fb, firebaseConfigured, resetUser } from './firebase';
import { online } from './online';
import { store } from './store';

export { ApiError };

const ONLINE_MS = 90_000;

/** Map Firebase Auth error codes to our error keys. */
function authErr(e: any): ApiError {
  const c = String(e?.code ?? '');
  if (c.includes('email-already-in-use') || c.includes('credential-already-in-use')) return new ApiError('emailTaken');
  if (c.includes('invalid-email')) return new ApiError('badEmail');
  if (c.includes('weak-password')) return new ApiError('badPassword');
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return new ApiError('badLogin');
  if (c.includes('too-many-requests')) return new ApiError('rate');
  if (c.includes('popup-closed') || c.includes('cancelled-popup')) return new ApiError('cancelled');
  if (c.includes('network')) return new ApiError('offline');
  if (e instanceof ApiError) return e;
  return new ApiError('server');
}

/** The Android app's own Google sign-in (android-wrappers/shared/signin); missing on the web and in older apps. */
const GOOGLE_CLIENT_ID = '649205795156-up7svm7qan80v0ddbi079205287oj6dc.apps.googleusercontent.com';
const shell = (): any => ((window as any).Capacitor?.isNativePlatform?.() ? (window as any).Capacitor.Plugins?.BaniantreeSignIn : null);

/** Link the guest to this Google account, or switch to the account if it already plays here. */
async function useGoogleToken(idToken: string) {
  const cred = GoogleAuthProvider.credential(idToken);
  const u = await currentUser();
  if (!u.isAnonymous) return;
  try {
    await linkWithCredential(u, cred);
  } catch (e: any) {
    if (!String(e?.code).includes('already-in-use')) throw e;
    await signInWithCredential(fb().auth, cred);
  }
}

async function afterSignIn() {
  resetUser();
  const u = await currentUser();
  const p = store.get().profile;
  const { user } = await callApi('hello', { display: p.name, avatar: p.avatar, region: p.region });
  store.setProfile({
    pid: u.uid,
    token: u.isAnonymous ? null : u.uid,
    username: user.username ?? null,
    name: user.display,
    avatar: user.avatar,
    region: user.region,
  });
  await online().hello();
  return user as { username: string | null };
}

export const auth = {
  /** Upgrade the current guest to an email account (same uid, so progress carries over). */
  async signup(email: string, password: string, username: string) {
    try {
      const u = await currentUser();
      const cred = EmailAuthProvider.credential(email.trim(), password);
      if (u.isAnonymous) await linkWithCredential(u, cred);
      else await signInWithEmailAndPassword(fb().auth, email.trim(), password);
    } catch (e) {
      throw authErr(e);
    }
    await afterSignIn();
    await auth.setUsername(username);
  },

  async login(email: string, password: string) {
    try {
      await signInWithEmailAndPassword(fb().auth, email.trim(), password);
    } catch (e) {
      throw authErr(e);
    }
    return afterSignIn();
  },

  /**
   * Android app, playing as a guest: sign in without being asked. No tap for someone who used Google here before
   * (also after a reinstall); a new player sees Google's one-tap sheet once. Never throws.
   */
  async auto() {
    try {
      const plug = shell();
      if (!plug || !firebaseConfigured() || store.get().profile.token) return;
      const { idToken } = await plug.signIn({ clientId: GOOGLE_CLIENT_ID, auto: true });
      if (!idToken || store.get().profile.token) return;
      await useGoogleToken(idToken);
      await afterSignIn();
    } catch (e) {
      console.warn('automatic sign-in skipped', e);
    }
  },

  async google() {
    const plug = shell();
    if (plug) {
      try {
        const { idToken } = await plug.signIn({ clientId: GOOGLE_CLIENT_ID });
        if (!idToken) throw new ApiError('cancelled');
        await useGoogleToken(idToken);
      } catch (e) {
        throw authErr(e);
      }
      return afterSignIn();
    }
    const provider = new GoogleAuthProvider();
    try {
      const u = await currentUser();
      if (u.isAnonymous) {
        try {
          await linkWithPopup(u, provider);
        } catch (e: any) {
          // Google account already used before: sign in to that account instead.
          const cred = GoogleAuthProvider.credentialFromError(e);
          if (!cred) throw e;
          await signInWithCredential(fb().auth, cred);
        }
      }
    } catch (e) {
      throw authErr(e);
    }
    return afterSignIn();
  },

  async setUsername(username: string) {
    const { user } = await callApi('profile', { username: username.trim().toLowerCase() });
    store.setProfile({ username: user.username });
  },

  async logout() {
    await shell()?.signOut().catch(() => {});
    await signOut(fb().auth);
    await signInAnonymously(fb().auth).catch(() => {});
    store.setProfile({ token: null, username: null });
    await afterSignIn().catch(() => {});
  },

  /** Push profile edits (name, avatar, region) to the server copy. */
  saveProfile: (fields: { display?: string; avatar?: string; region?: string }) => callApi('profile', fields).catch(() => {}),
};

export interface FriendsView {
  friends: PublicUser[];
  incoming: PublicUser[];
  outgoing: PublicUser[];
}

async function view(): Promise<FriendsView> {
  const { db } = fb();
  const me = (await getDoc(doc(db, 'apa_users', (await currentUser()).uid))).data();
  if (!me) return { friends: [], incoming: [], outgoing: [] };
  const load = async (ids: string[]) => {
    const docs = await Promise.all(ids.map((id) => getDoc(doc(db, 'apa_users', id))));
    return docs
      .map((d) => d.data())
      .filter(Boolean)
      .map(
        (u: any): PublicUser => ({
          id: u.uid,
          username: u.username ?? '',
          display: u.display,
          avatar: u.avatar,
          online: Date.now() - (u.lastSeen ?? 0) < ONLINE_MS,
          record: me.h2h?.[u.uid] ?? { w: 0, l: 0, d: 0 },
        }),
      );
  };
  const [friends, incoming, outgoing] = await Promise.all([load(me.friends ?? []), load(me.incoming ?? []), load(me.outgoing ?? [])]);
  friends.sort((a, b) => Number(b.online) - Number(a.online) || a.display.localeCompare(b.display));
  return { friends, incoming, outgoing };
}

export const friendsApi = {
  list: view,
  request: async (username: string) => (await callApi('friendRequest', { username }), view()),
  respond: async (id: string, accept: boolean) => (await callApi('friendRespond', { uid: id, accept }), view()),
  remove: async (id: string) => (await callApi('friendRemove', { uid: id }), view()),
};

export interface LeaderRowView {
  name: string;
  region: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  tigerWins: number;
  goatWins: number;
  me: boolean;
}

export interface PeriodRowView {
  name: string;
  region: string;
  pts: number;
  wins: number;
  losses: number;
  draws: number;
  me: boolean;
}

/** This week's or this month's points table (apa_periods/{key}/players), region filter on the client. */
export async function periodLeaderboard(period: 'week' | 'month', region: string): Promise<{ rows: PeriodRowView[]; me: { rank: number; row: PeriodRowView } | null }> {
  const { db } = fb();
  const uid = (await currentUser()).uid;
  const key = periodKeys(Date.now())[period];
  const qs = await getDocs(query(collection(db, 'apa_periods', key, 'players'), orderBy('pts', 'desc'), limit(300)));
  const all = qs.docs
    .map((d) => d.data() as any)
    .filter((u) => region === 'all' || u.region === region)
    .sort((a, b) => b.pts - a.pts || b.wins - a.wins)
    .map((u) => ({ name: u.display, region: u.region, pts: u.pts, wins: u.wins, losses: u.losses, draws: u.draws, me: u.uid === uid }));
  const i = all.findIndex((r) => r.me);
  return { rows: all.slice(0, 50), me: i >= 0 ? { rank: i + 1, row: all[i] } : null };
}

/** Top players by rating; region filter applied on the client. */
export async function leaderboard(region: string): Promise<{ rows: LeaderRowView[]; me: { rank: number; row: LeaderRowView } | null }> {
  const { db } = fb();
  const uid = (await currentUser()).uid;
  const qs = await getDocs(query(collection(db, 'apa_users'), orderBy('rating', 'desc'), limit(300)));
  const all = qs.docs
    .map((d) => d.data() as any)
    .filter((u) => region === 'all' || u.region === region)
    .map((u) => ({ name: u.display, region: u.region, rating: u.rating, wins: u.wins, losses: u.losses, draws: u.draws, tigerWins: u.tigerWins, goatWins: u.goatWins, me: u.uid === uid }));
  const i = all.findIndex((r) => r.me);
  return { rows: all.slice(0, 50), me: i >= 0 ? { rank: i + 1, row: all[i] } : null };
}
