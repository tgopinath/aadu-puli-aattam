import { useEffect, useRef, useState } from 'react';
import type { Side } from '../engine/rules';
import type { PublicUser, ServerMsg } from '../shared/protocol';
import { ApiError, FriendsView, auth, friendsApi } from './auth';
import { useT } from './i18n';
import { online } from './online';
import { MiniPiece } from './Pieces';
import type { Nav } from './screens';
import { fx } from './sound';
import { store, useStore } from './store';

const errKey = (e: unknown) => `err_${e instanceof ApiError ? e.code : 'server'}`;

// ---------------- Sign in / create account ----------------

export function AccountScreen({ onDone }: { onDone: () => void }) {
  const { t } = useT();
  const profile = useStore((d) => d.profile);
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Signed in (e.g. with Google) but no username yet: ask for one.
  const needName = !!profile.token && !profile.username;

  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    setBusy(true);
    try {
      await fn();
      if (store.get().profile.username) {
        fx('win');
        onDone();
      }
    } catch (e) {
      fx('invalid');
      if (!(e instanceof ApiError && e.code === 'cancelled')) setErr(t(errKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const nameField = (
    <label className="field">
      <span>{t('username')}</span>
      <input
        value={username}
        onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20))}
        autoComplete="username"
        autoCapitalize="none"
        placeholder="asha_123"
        required
        minLength={3}
      />
      <span className="muted small">{t('usernameRule')}</span>
    </label>
  );

  if (needName)
    return (
      <form className="setup" onSubmit={(e) => (e.preventDefault(), run(() => auth.setUsername(username)))}>
        <h3>{t('pickUsername')}</h3>
        <p className="muted small">{t('pickUsernameWhy')}</p>
        {nameField}
        {err && <p className="feedback bad">{err}</p>}
        <button className="btn gold big" type="submit" disabled={busy || username.length < 3}>
          {busy ? '…' : t('next')}
        </button>
      </form>
    );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => (mode === 'signup' ? auth.signup(email, password, username) : auth.login(email, password)));
  };

  return (
    <form className="setup" onSubmit={submit}>
      <div className="seg">
        <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')}>
          {t('createAccount')}
        </button>
        <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>
          {t('signIn')}
        </button>
      </div>
      <p className="muted small">{t('accountWhy')}</p>
      <button type="button" className="btn ghost big google" onClick={() => run(() => auth.google())} disabled={busy}>
        <span className="g-logo" aria-hidden="true">G</span> {t('withGoogle')}
      </button>
      <p className="muted small center">{t('or')}</p>
      <label className="field">
        <span>{t('email')}</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoCapitalize="none" required />
      </label>
      {mode === 'signup' && nameField}
      <label className="field">
        <span>{t('password')}</span>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          required
          minLength={6}
        />
      </label>
      {err && <p className="feedback bad">{err}</p>}
      <button className="btn gold big" type="submit" disabled={busy || !email.includes('@') || password.length < 6 || (mode === 'signup' && username.length < 3)}>
        {busy ? '…' : mode === 'signup' ? t('createAccount') : t('signIn')}
      </button>
    </form>
  );
}

// ---------------- Friends ----------------

export function FriendsScreen({ nav }: { nav: Nav }) {
  const { t } = useT();
  const profile = useStore((d) => d.profile);
  const [view, setView] = useState<FriendsView | null>(null);
  const [add, setAdd] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pick, setPick] = useState<PublicUser | null>(null);
  const [waiting, setWaiting] = useState<PublicUser | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<PublicUser | null>(null);
  const client = online();

  const load = () =>
    friendsApi
      .list()
      .then(setView)
      .catch((e) => setMsg({ ok: false, text: t(errKey(e)) }));

  useEffect(() => {
    if (!profile.token) return;
    load();
    client.connect();
    const id = setInterval(load, 15000);
    const off = client.on((m: ServerMsg | { t: 'conn' }) => {
      if (m.t === 'friendsChanged') load();
      if (m.t === 'challengeDeclined') {
        setWaiting(null);
        setMsg({ ok: false, text: t('declined', { name: m.by }) });
      }
      if (m.t === 'error' && (m.code === 'friendOffline' || m.code === 'notFriends')) {
        setWaiting(null);
        setMsg({ ok: false, text: t(`e_${m.code}`) });
      }
      if (m.t === 'state' && m.players.tiger && m.players.goat && waitingRef.current) {
        nav({ name: 'game', setup: { mode: 'online', rulesId: 'traditional', humanSide: client.side, names: { tiger: m.players.tiger.name, goat: m.players.goat.name } } });
      }
    });
    return () => {
      clearInterval(id);
      off();
    };
  }, [profile.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const waitingRef = useRef(waiting);
  waitingRef.current = waiting;

  if (!profile.token)
    return (
      <div className="setup center-col">
        <div className="spinner" aria-hidden="true">
          <MiniPiece kind="tiger" size={56} />
          <MiniPiece kind="goat" size={56} />
        </div>
        <h2 className="h2">{t('friends')}</h2>
        <p className="muted">{t('friendsPitch')}</p>
        <button className="btn gold big" onClick={() => nav({ name: 'account' })}>
          {t('signInOrCreate')}
        </button>
        <button className="btn ghost big" onClick={() => nav({ name: 'online' })}>
          🔑 {t('useRoomCode')}
        </button>
      </div>
    );

  const sendRequest = async () => {
    if (!add.trim()) return;
    setMsg(null);
    try {
      setView(await friendsApi.request(add));
      setMsg({ ok: true, text: t('requestSent', { name: add.replace(/^@/, '') }) });
      setAdd('');
      fx('select');
    } catch (e) {
      fx('invalid');
      setMsg({ ok: false, text: t(errKey(e)) });
    }
  };
  const respond = async (u: PublicUser, accept: boolean) => {
    try {
      setView(await friendsApi.respond(u.id, accept));
      if (accept) fx('win');
    } catch (e) {
      setMsg({ ok: false, text: t(errKey(e)) });
    }
  };
  const remove = async (u: PublicUser) => {
    setConfirmRemove(null);
    try {
      setView(await friendsApi.remove(u.id));
    } catch (e) {
      setMsg({ ok: false, text: t(errKey(e)) });
    }
  };
  const challenge = (u: PublicUser, side: Side | 'random') => {
    setPick(null);
    setMsg(null);
    setWaiting(u);
    client.send({ t: 'challenge', friendId: u.id, side });
  };
  const cancelChallenge = () => {
    client.leave();
    setWaiting(null);
  };
  const shareMe = async () => {
    const text = t('addMeText', { name: profile.username ?? '' });
    try {
      if (navigator.share) await navigator.share({ title: t('appName'), text, url: location.origin });
      else {
        await navigator.clipboard.writeText(`${text} ${location.origin}`);
        setMsg({ ok: true, text: t('copied') });
      }
    } catch {
      /* cancelled */
    }
  };

  const online_ = view?.friends.filter((f) => f.online).length ?? 0;

  return (
    <div className="setup">
      <div className="card me-card">
        <span className="avatar-sm">{profile.avatar}</span>
        <span className="grow">
          <b>{profile.name}</b>
          <span className="muted small block">@{profile.username}</span>
        </span>
        <button className="btn ghost" onClick={shareMe}>
          ↗ {t('shareProfile')}
        </button>
      </div>

      <div className="row">
        <input
          value={add}
          onChange={(e) => setAdd(e.target.value.toLowerCase().replace(/[^a-z0-9_@]/g, '').slice(0, 21))}
          onKeyDown={(e) => e.key === 'Enter' && sendRequest()}
          placeholder={t('addByUsername')}
          aria-label={t('addByUsername')}
          autoCapitalize="none"
        />
        <button className="btn gold" style={{ flex: '0 0 auto' }} onClick={sendRequest} disabled={add.replace('@', '').length < 3}>
          + {t('add')}
        </button>
      </div>
      {msg && <p className={`feedback ${msg.ok ? 'ok' : 'bad'}`}>{msg.text}</p>}

      {!!view?.incoming.length && (
        <>
          <h3>{t('requests')}</h3>
          <div className="list">
            {view.incoming.map((u) => (
              <div key={u.id} className="list-item static">
                <span className="avatar-sm">{u.avatar}</span>
                <span className="grow">
                  <span className="li-title">{u.display}</span>
                  <span className="li-sub">@{u.username}</span>
                </span>
                <button className="btn ghost" onClick={() => respond(u, false)} aria-label={t('decline')}>
                  ✕
                </button>
                <button className="btn gold" onClick={() => respond(u, true)}>
                  {t('accept')}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <h3>
        {t('friends')} {view ? <span className="muted small">· {t('onlineCount', { n: online_ })}</span> : null}
      </h3>
      {!view && <p className="muted center">…</p>}
      {view && !view.friends.length && <p className="muted center pad">{t('noFriends')}</p>}
      <div className="list">
        {view?.friends.map((u) => (
          <div key={u.id} className="list-item static">
            <span className="avatar-sm">
              {u.avatar}
              <i className={`presence ${u.online ? 'on' : ''}`} />
            </span>
            <span className="grow">
              <span className="li-title">{u.display}</span>
              <span className="li-sub">
                @{u.username} · {u.online ? t('statusOnline') : t('statusOffline')}
                {u.record.w + u.record.l + u.record.d > 0 && ` · ${t('h2h', { w: u.record.w, l: u.record.l })}`}
              </span>
            </span>
            <button className="icon-btn small" onClick={() => setConfirmRemove(u)} aria-label={t('removeFriend')}>
              ⋯
            </button>
            <button className="btn gold" onClick={() => setPick(u)} disabled={!u.online}>
              ⚔ {t('challenge')}
            </button>
          </div>
        ))}
      </div>

      {!!view?.outgoing.length && (
        <>
          <h3>{t('pending')}</h3>
          <div className="list">
            {view.outgoing.map((u) => (
              <div key={u.id} className="list-item static">
                <span className="avatar-sm">{u.avatar}</span>
                <span className="grow">
                  <span className="li-title">{u.display}</span>
                  <span className="li-sub">@{u.username} · {t('waitingReply')}</span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      <button className="btn ghost big" onClick={() => nav({ name: 'online' })}>
        🔑 {t('useRoomCode')}
      </button>

      {pick && (
        <div className="sheet-backdrop" onClick={() => setPick(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h3>{t('challengeQ', { name: pick.display })}</h3>
            <p className="muted small center">{t('playAs')}</p>
            <div className="col">
              <button className="btn ghost big" onClick={() => challenge(pick, 'goat')}>
                <MiniPiece kind="goat" size={28} /> {t('goats')}
              </button>
              <button className="btn ghost big" onClick={() => challenge(pick, 'tiger')}>
                <MiniPiece kind="tiger" size={28} /> {t('tigers')}
              </button>
              <button className="btn gold big" onClick={() => challenge(pick, 'random')}>
                🎲 {t('random')}
              </button>
            </div>
          </div>
        </div>
      )}

      {waiting && (
        <div className="sheet-backdrop">
          <div className="sheet center-col" role="dialog" aria-modal="true">
            <div className="spinner" aria-hidden="true">
              <span className="avatar-sm big">{profile.avatar}</span>
              <span className="avatar-sm big">{waiting.avatar}</span>
            </div>
            <p className="gold-text">{t('waitingFor', { name: waiting.display })}</p>
            <button className="btn ghost big" onClick={cancelChallenge}>
              {t('cancel')}
            </button>
          </div>
        </div>
      )}

      {confirmRemove && (
        <div className="sheet-backdrop" onClick={() => setConfirmRemove(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h3>{t('removeQ', { name: confirmRemove.display })}</h3>
            <div className="row">
              <button className="btn ghost" onClick={() => setConfirmRemove(null)}>
                {t('no')}
              </button>
              <button className="btn danger" onClick={() => remove(confirmRemove)}>
                {t('removeFriend')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- Incoming challenge (shown anywhere in the app) ----------------

export function ChallengeInbox({ nav, busy }: { nav: Nav; busy: boolean }) {
  const { t } = useT();
  const token = useStore((d) => d.profile.token);
  const [inv, setInv] = useState<Extract<ServerMsg, { t: 'challenged' }> | null>(null);

  useEffect(() => {
    if (!token) return;
    const c = online();
    c.connect();
    return c.on((m) => {
      if (m.t === 'challenged') {
        fx('turn');
        setInv(m);
      }
    });
  }, [token]);

  if (!inv || busy) return null;
  const accept = () => {
    setInv(null);
    nav({ name: 'online', join: inv.room });
  };
  const decline = () => {
    online().send({ t: 'declineChallenge', room: inv.room });
    setInv(null);
  };
  return (
    <div className="sheet-backdrop">
      <div className="sheet center-col" role="dialog" aria-modal="true">
        <span className="avatar-sm big">{inv.from.avatar}</span>
        <h3>{t('challengedBy', { name: inv.from.display })}</h3>
        <p className="muted">
          <MiniPiece kind={inv.side} size={22} /> {t('youPlay', { side: t(inv.side === 'tiger' ? 'tigers' : 'goats') })}
        </p>
        <div className="row" style={{ width: '100%' }}>
          <button className="btn ghost" onClick={decline}>
            {t('decline')}
          </button>
          <button className="btn gold" onClick={accept}>
            {t('accept')}
          </button>
        </div>
      </div>
    </div>
  );
}
