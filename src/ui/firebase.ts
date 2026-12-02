import { FirebaseApp, initializeApp } from 'firebase/app';
import { Auth, User, getAuth, onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';

/**
 * Firebase web config comes from VITE_FIREBASE_CONFIG (the JSON object the
 * Firebase console shows for a web app). These values are public by design;
 * access is controlled by Firestore rules and the /api/game checks.
 */
function config() {
  const raw = (import.meta as any).env?.VITE_FIREBASE_CONFIG as string | undefined;
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let ready: Promise<User> | null = null;

export const firebaseConfigured = () => !!config();

export function fb() {
  if (!app) {
    const c = config();
    if (!c) throw new Error('notConfigured');
    app = initializeApp(c);
    auth = getAuth(app);
    db = getFirestore(app);
  }
  return { app: app!, auth: auth!, db: db! };
}

/** Resolves with the current user, signing in anonymously (guest) if needed. */
export function currentUser(): Promise<User> {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    const { auth } = fb();
    const off = onAuthStateChanged(auth, (u) => {
      if (u) {
        off();
        resolve(u);
      } else signInAnonymously(auth).catch(reject);
    });
  });
  ready.catch(() => (ready = null));
  return ready;
}

/** Called after sign-in / sign-out so the next currentUser() sees the new user. */
export function resetUser() {
  ready = null;
}

export class ApiError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

/** POST /api/game with the user's Firebase ID token. */
export async function callApi<T = any>(action: string, args: Record<string, unknown> = {}): Promise<T> {
  let token: string;
  try {
    token = await (await currentUser()).getIdToken();
  } catch {
    throw new ApiError('offline');
  }
  let r: Response;
  try {
    r = await fetch('/api/game', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...args }),
    });
  } catch {
    throw new ApiError('offline');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(j.error ?? 'server');
  return j as T;
}
