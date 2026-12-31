import { useEffect, useMemo, useState } from 'react';
import type { Difficulty } from '../ai/ai';
import { Side, TRADITIONAL, VARIANTS, getRules, initialState, makeCtx } from '../engine/rules';
import { REGIONS, type Region, type ServerMsg } from '../shared/protocol';
import { auth, leaderboard, periodLeaderboard, type LeaderRowView, type PeriodRowView } from './auth';
import { Board, trackPieces } from './Board';
import type { GameSetup } from './Game';
import { LANGS, useT, type Lang } from './i18n';
import { ConnStatus, online } from './online';
import { MiniPiece } from './Pieces';
import { fx } from './sound';
import {
  ACHIEVEMENTS,
  ThemeId,
  computeStats,
  dailySide,
  levelOf,
  outcome,
  store,
  today,
  useStore,
  xpForLevel,
} from './store';
import { THEMES } from './themes';
import { LESSONS, TutorialList } from './Tutorial';

export type Nav = (route: Route) => void;
export type Route =
  | { name: 'home' }
  | { name: 'learn' }
  | { name: 'stats' }
  | { name: 'profile' }
  | { name: 'setupAi'; quick?: boolean }
  | { name: 'setupLocal' }
  | { name: 'online'; join?: string }
  | { name: 'themes' }
  | { name: 'settings' }
  | { name: 'history' }
  | { name: 'achievements' }
  | { name: 'leaderboard' }
  | { name: 'friends' }
  | { name: 'account' }
  | { name: 'lesson'; index: number }
  | { name: 'game'; setup: GameSetup };

// ---------------- Onboarding ----------------

/** Every language choice goes through the shared switcher, so its button and the game always agree. */
function pickLang(id: Lang) {
  const w = window as Window & { BTLang?: { set(c: string): void } };
  store.setSettings({ lang: id });
  w.BTLang?.set(id);
}

export function Onboarding({ onDone }: { onDone: (signIn?: boolean) => void }) {
  const { t, lang } = useT();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const slides = [
    { title: t('ob1t'), body: t('ob1b'), art: <ArtBoard /> },
    { title: t('ob2t'), body: t('ob2b'), art: <MiniPiece kind="tiger" size={120} /> },
    { title: t('ob3t'), body: t('ob3b'), art: <MiniPiece kind="goat" size={120} /> },
  ];
  const finish = (signIn = false) => {
    store.setProfile({ name: name.trim() || 'Guest', onboarded: true });
    onDone(signIn);
  };
  return (
    <div className="onboarding">
      <div className="lang-row">
        {LANGS.map((l) => (
          <button key={l.id} className={`chip ${lang === l.id ? 'on' : ''}`} onClick={() => pickLang(l.id)}>
            {l.label}
          </button>
        ))}
      </div>
      {step < 3 ? (
        <div className="ob-slide" key={step}>
          <div className="ob-art">{slides[step].art}</div>
          <h1>{slides[step].title}</h1>
          <p>{slides[step].body}</p>
          <div className="dots">
            {slides.map((_, i) => (
              <span key={i} className={i === step ? 'on' : ''} />
            ))}
          </div>
          <div className="row">
            <button className="btn ghost" onClick={() => setStep(3)}>
              {t('skip')}
            </button>
            <button className="btn gold" onClick={() => setStep(step + 1)}>
              {t('next')}
            </button>
          </div>
        </div>
      ) : (
        <div className="ob-slide">
          <div className="ob-art">
            <MiniPiece kind="tiger" size={72} />
            <MiniPiece kind="goat" size={72} />
          </div>
          <h1 className="title-tamil">{t('appName')}</h1>
          <label className="field">
            <span>{t('name')}</span>
            <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="Guest" autoComplete="nickname" />
          </label>
          <button className="btn gold big" onClick={() => finish()}>
            {t('continueGuest')}
          </button>
          <button className="btn ghost big" onClick={() => finish(true)}>
            {t('signInOrCreate')}
          </button>
        </div>
      )}
    </div>
  );
}

function ArtBoard({ theme = 'teak' as ThemeId }) {
  const ctx = useMemo(() => makeCtx(TRADITIONAL), []);
  const s = useMemo(() => initialState(ctx), [ctx]);
  const { pieces } = useMemo(() => trackPieces(ctx, s, []), [ctx, s]);
  return (
    <Board
      ctx={ctx}
      theme={THEMES.find((x) => x.id === theme)!}
      pieces={pieces}
      ghost={null}
      selected={null}
      targets={[]}
      movable={new Set()}
      lastMove={null}
      hint={null}
      interactive={false}
      reducedMotion
      onPoint={() => {}}
      labelFor={(i) => `${i}`}
    />
  );
}

// ---------------- Home ----------------

export function Home({ nav, dailyReward }: { nav: Nav; dailyReward: boolean }) {
  const { t } = useT();
  const profile = useStore((d) => d.profile);
  const progress = useStore((d) => d.progress);
  const settings = useStore((d) => d.settings);
  const lvl = levelOf(progress.xp);
  const pct = ((progress.xp - xpForLevel(lvl)) / (xpForLevel(lvl + 1) - xpForLevel(lvl))) * 100;
  const dSide = dailySide();
  const dailyDone = progress.dailyDone === today();

  const startDaily = () =>
    nav({
      name: 'game',
      setup: { mode: 'daily', rulesId: 'traditional', humanSide: dSide, difficulty: 'hard', names: dSide === 'tiger' ? { tiger: profile.name, goat: t('computer') } : { tiger: t('computer'), goat: profile.name } },
    });

  return (
    <div className="home">
      <div className="hero">
        <div className="hero-text">
          <p className="muted small">
            {profile.avatar} {profile.name}
          </p>
          <h1 className="title-tamil">ஆடு புலி ஆட்டம்</h1>
          {settings.lang !== 'ta' && <p className="hero-sub">{t('appName')}</p>}
          <div className="xpbar" aria-label={`${t('level')} ${lvl}`}>
            <span className="lvl">
              {t('level')} {lvl}
            </span>
            <div className="bar">
              <i style={{ width: `${Math.max(4, pct)}%` }} />
            </div>
            <span className="muted small">{progress.xp} XP</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <MiniPiece kind="tiger" size={64} />
          <MiniPiece kind="goat" size={52} />
        </div>
      </div>
      {dailyReward && <div className="toast inline">🪔 {t('dailyReward')}</div>}

      <button className="play-now" onClick={() => nav({ name: 'setupAi', quick: true })}>
        <span className="pn-title">▶ {t('playNow')}</span>
        <span className="pn-sub">{t('playNowSub')}</span>
      </button>

      <div className="tiles">
        <Tile icon="🌐" title={t('strangers')} sub={t('strangersSub')} onClick={() => nav({ name: 'online' })} />
        <Tile icon="🤝" title={t('friends')} sub={t('friendsSub')} onClick={() => nav({ name: 'friends' })} />
        <Tile icon="🤖" title={t('vsComputer')} sub={t('vsComputerSub')} onClick={() => nav({ name: 'setupAi' })} />
        <Tile icon="📱" title={t('local')} sub={t('localSub')} onClick={() => nav({ name: 'setupLocal' })} />
        <Tile icon="🏆" title={t('leaderboard')} sub={t('leaderboardSub')} onClick={() => nav({ name: 'leaderboard' })} />
        <Tile
          icon="🪔"
          title={t('daily')}
          sub={dailyDone ? t('dailyDone') : t('dailySub', { side: t(dSide === 'tiger' ? 'tiger' : 'goat') })}
          onClick={startDaily}
          accent
        />
        <Tile icon="📜" title={t('tutorial')} sub={t('tutorialSub', { done: progress.tutorial.length })} onClick={() => nav({ name: 'learn' })} />
        <Tile icon="🎨" title={t('theme')} sub={t(`th_${settings.theme}`)} onClick={() => nav({ name: 'themes' })} />
      </div>
    </div>
  );
}

function Tile({ icon, title, sub, onClick, accent }: { icon: string; title: string; sub: string; onClick: () => void; accent?: boolean }) {
  return (
    <button className={`tile ${accent ? 'accent' : ''}`} onClick={() => (fx('click'), onClick())}>
      <span className="tile-icon">{icon}</span>
      <span className="tile-title">{title}</span>
      <span className="tile-sub">{sub}</span>
    </button>
  );
}

// ---------------- Setup ----------------

function SidePicker({ side, onChange }: { side: Side; onChange: (s: Side) => void }) {
  const { t } = useT();
  const rules = getRules(useStore((d) => d.settings.rulesId));
  return (
    <div className="side-picker" role="radiogroup" aria-label={t('chooseSide')}>
      {(['goat', 'tiger'] as Side[]).map((s) => (
        <button key={s} role="radio" aria-checked={side === s} className={`side-card ${s} ${side === s ? 'on' : ''}`} onClick={() => (fx('select'), onChange(s))}>
          <MiniPiece kind={s} size={64} />
          <span className="sc-title">{t(s === 'tiger' ? 'tigers' : 'goats')}</span>
          <span className="sc-sub">{s === 'tiger' ? rules.tigerCount : rules.goatCount}</span>
        </button>
      ))}
    </div>
  );
}

function VariantPicker() {
  const { t } = useT();
  const rulesId = useStore((d) => d.settings.rulesId);
  return (
    <label className="field">
      <span>{t('ruleset')}</span>
      <select value={rulesId} onChange={(e) => store.setSettings({ rulesId: e.target.value })}>
        {VARIANTS.map((v) => (
          <option key={v.id} value={v.id}>
            {t(`v_${v.id}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SetupAi({ nav, quick }: { nav: Nav; quick?: boolean }) {
  const { t } = useT();
  const profile = useStore((d) => d.profile);
  const rulesId = useStore((d) => d.settings.rulesId);
  const [side, setSide] = useState<Side>('goat');
  const [diff, setDiff] = useState<Difficulty>(quick ? 'easy' : 'medium');
  const go = () =>
    nav({
      name: 'game',
      setup: {
        mode: 'ai',
        rulesId,
        humanSide: side,
        difficulty: diff,
        names: side === 'tiger' ? { tiger: profile.name, goat: t('computer') } : { tiger: t('computer'), goat: profile.name },
      },
    });
  return (
    <div className="setup">
      <h3>{t('chooseSide')}</h3>
      <SidePicker side={side} onChange={setSide} />
      <h3>{t('difficulty')}</h3>
      <div className="diff-list" role="radiogroup">
        {(['easy', 'medium', 'hard', 'expert'] as Difficulty[]).map((d, i) => (
          <button key={d} role="radio" aria-checked={diff === d} className={`diff ${diff === d ? 'on' : ''}`} onClick={() => setDiff(d)}>
            <span className="pips">{'●'.repeat(i + 1)}{'○'.repeat(3 - i)}</span>
            <span className="grow">
              <b>{t(d)}</b>
              <span className="muted small block">{t(`${d}D`)}</span>
            </span>
          </button>
        ))}
      </div>
      <VariantPicker />
      <button className="btn gold big sticky-cta" onClick={go}>
        {t('start')}
      </button>
    </div>
  );
}

export function SetupLocal({ nav }: { nav: Nav }) {
  const { t } = useT();
  const profile = useStore((d) => d.profile);
  const rulesId = useStore((d) => d.settings.rulesId);
  const [tiger, setTiger] = useState(profile.name || t('player1'));
  const [goat, setGoat] = useState(t('player2'));
  return (
    <div className="setup">
      <div className="name-card tiger">
        <MiniPiece kind="tiger" size={48} />
        <label className="field grow">
          <span>{t('tigers')}</span>
          <input value={tiger} maxLength={20} onChange={(e) => setTiger(e.target.value)} />
        </label>
      </div>
      <button className="swap" aria-label="swap" onClick={() => (setTiger(goat), setGoat(tiger))}>
        ⇅
      </button>
      <div className="name-card goat">
        <MiniPiece kind="goat" size={48} />
        <label className="field grow">
          <span>{t('goats')}</span>
          <input value={goat} maxLength={20} onChange={(e) => setGoat(e.target.value)} />
        </label>
      </div>
      <VariantPicker />
      <button
        className="btn gold big sticky-cta"
        onClick={() => nav({ name: 'game', setup: { mode: 'local', rulesId, humanSide: null, names: { tiger: tiger || t('tigers'), goat: goat || t('goats') } } })}
      >
        {t('start')}
      </button>
    </div>
  );
}

// ---------------- Online lobby ----------------

export function OnlineLobby({ nav, join }: { nav: Nav; join?: string }) {
  const { t } = useT();
  const profile = useStore((d) => d.profile);
  const client = online();
  const [name, setName] = useState(profile.name);
  const [code, setCode] = useState(join ?? '');
  const [side, setSide] = useState<Side | 'random'>('random');
  const [roomBoard, setRoomBoard] = useState<string>('traditional');
  const [phase, setPhase] = useState<'menu' | 'waiting' | 'searching'>('menu');
  const [room, setRoom] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [conn, setConn] = useState<ConnStatus>(client.status);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (phase !== 'searching') return setSlow(false);
    const id = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(id);
  }, [phase]);
  const playBot = () => {
    client.send({ t: 'cancelQuick' });
    nav({ name: 'setupAi' });
  };

  useEffect(() => {
    client.connect();
    const off = client.on((m) => {
      if (m.t === 'conn') {
        setConn(m.status);
        if (m.status === 'down') setErr(t('serverDown'));
        return;
      }
      if (m.t === 'joined') setRoom(m.room);
      if (m.t === 'queued') setPhase('searching');
      if (m.t === 'error' && (m.code === 'noRoom' || m.code === 'roomFull')) {
        setErr(t(`e_${m.code}`));
        setPhase('menu');
      }
      if (m.t === 'state') {
        if (m.players.tiger && m.players.goat) startGame(m);
        else setPhase('waiting');
      }
    });
    // Resume a game in progress (e.g. after a refresh)
    if (client.room && client.last?.players.tiger && client.last?.players.goat) startGame(client.last);
    return off;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (join && name && phase === 'menu') doJoin();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function startGame(m: Extract<ServerMsg, { t: 'state' }>) {
    nav({
      name: 'game',
      setup: { mode: 'online', rulesId: m.rulesId ?? 'traditional', humanSide: client.side, names: { tiger: m.players.tiger!.name, goat: m.players.goat!.name } },
    });
  }

  const remember = () => name.trim() && store.setProfile({ name: name.trim() });
  const doCreate = () => {
    setErr(null);
    remember();
    client.send({ t: 'create', name, side, rulesId: roomBoard, pid: profile.pid, region: profile.region });
  };
  const doJoin = () => {
    setErr(null);
    remember();
    if (code.trim().length < 4) return;
    client.send({ t: 'join', room: code.trim().toUpperCase(), name, pid: profile.pid, region: profile.region });
  };
  const doQuick = () => {
    setErr(null);
    remember();
    client.send({ t: 'quick', name, pid: profile.pid, region: profile.region });
    setPhase('searching');
  };
  const cancel = () => {
    if (phase === 'searching') client.send({ t: 'cancelQuick' });
    else client.leave();
    setPhase('menu');
    setRoom(null);
  };

  const link = room ? client.inviteLink(room) : '';
  const shareLink = async () => {
    const text = t('invite', { code: room ?? '' });
    try {
      if (navigator.share) await navigator.share({ title: t('appName'), text, url: link });
      else await navigator.clipboard.writeText(`${text} ${link}`);
    } catch {
      /* cancelled */
    }
  };

  if (phase !== 'menu')
    return (
      <div className="setup center-col">
        <div className="spinner" aria-hidden="true">
          <MiniPiece kind="tiger" size={44} />
          <MiniPiece kind="goat" size={44} />
        </div>
        <p className="gold-text">{phase === 'waiting' ? t('waiting') : t('searching')}</p>
        {phase === 'waiting' && room && (
          <>
            <p className="muted small">{t('roomCode')}</p>
            <div className="room-code" aria-label={room}>
              {room.split('').map((c, i) => (
                <span key={i}>{c}</span>
              ))}
            </div>
            <button className="btn gold" onClick={shareLink}>
              ↗ {t('shareInvite')}
            </button>
            <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(room)}>
              {t('copyCode')}
            </button>
          </>
        )}
        {phase === 'searching' && slow && (
          <>
            <p className="muted small">{t('noStrangers')}</p>
            <button className="btn gold" onClick={playBot}>
              🤖 {t('vsComputer')}
            </button>
          </>
        )}
        <button className="btn ghost" onClick={cancel}>
          {t('cancel')}
        </button>
      </div>
    );

  return (
    <div className="setup">
      {conn !== 'open' && !err && <p className="muted small center">{conn === 'reconnecting' ? t('reconnecting') : '…'}</p>}
      {err && <p className="feedback bad">{err}</p>}
      <label className="field">
        <span>{t('name')}</span>
        <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
      </label>

      <button className="btn gold big" onClick={doQuick}>
        🎲 {t('quickMatch')}
      </button>
      <p className="muted small center">{t('friendsHint')}</p>

      <div className="card">
        <h3>{t('createRoom')}</h3>
        <div className="seg">
          {(['random', 'goat', 'tiger'] as const).map((s) => (
            <button key={s} className={side === s ? 'on' : ''} onClick={() => setSide(s)}>
              {s === 'random' ? t('random') : t(s === 'tiger' ? 'tigers' : 'goats')}
            </button>
          ))}
        </div>
        <label className="field">
          <span>{t('roomBoard')}</span>
          <select value={roomBoard} onChange={(e) => setRoomBoard(e.target.value)}>
            {(['traditional', 'baghChal'] as const).map((id) => (
              <option key={id} value={id}>
                {t(`v_${id}`)}
              </option>
            ))}
          </select>
        </label>
        <button className="btn gold" onClick={doCreate}>
          {t('createRoom')}
        </button>
      </div>

      <div className="card">
        <h3>{t('joinRoom')}</h3>
        <div className="row">
          <input
            className="code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            placeholder="ABC123"
            aria-label={t('roomCode')}
            inputMode="text"
            autoCapitalize="characters"
          />
          <button className="btn gold" onClick={doJoin} disabled={code.length < 6}>
            {t('join')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Themes ----------------

export function Themes() {
  const { t } = useT();
  const current = useStore((d) => d.settings.theme);
  return (
    <div className="theme-grid">
      {THEMES.map((th) => (
        <button key={th.id} className={`theme-card ${current === th.id ? 'on' : ''}`} onClick={() => (fx('select'), store.setSettings({ theme: th.id }))}>
          <ArtBoard theme={th.id} />
          <span>{t(`th_${th.id}`)}</span>
        </button>
      ))}
    </div>
  );
}

// ---------------- Learn ----------------

export function Learn({ nav }: { nav: Nav }) {
  const { t } = useT();
  return (
    <div className="learn">
      <div className="card rules-card">
        <h3>📖 {t('rules')}</h3>
        <p>{t('rulesBody')}</p>
      </div>
      <div className="card rules-card">
        <h3>📜 {t('rulesTriangleT')}</h3>
        <p>{t('rulesTriangle')}</p>
      </div>
      <h3>{t('tutorial')}</h3>
      <TutorialList onOpen={(i) => nav({ name: 'lesson', index: i })} />
    </div>
  );
}

// ---------------- Stats ----------------

const fmtDur = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function Stats({ nav }: { nav: Nav }) {
  const { t } = useT();
  const games = useStore((d) => d.games);
  const st = useMemo(() => computeStats(games), [games]);
  const recent = games.slice(0, 20).reverse();
  const maxSide = Math.max(1, st.tigerWins, st.goatWins);
  return (
    <div className="stats">
      <div className="stat-grid">
        <StatTile label={t('played')} value={st.played} />
        <StatTile label={t('winRate')} value={`${st.winRate}%`} />
        <StatTile label={t('won')} value={st.wins} />
        <StatTile label={t('lost')} value={st.losses} />
        <StatTile label={t('streak')} value={st.streak} />
        <StatTile label={t('bestStreak')} value={st.best} />
        <StatTile label={t('goatsCaptured')} value={st.goatsCaptured} />
        <StatTile label={t('avgGame')} value={fmtDur(st.avgMs)} />
      </div>

      <div className="card">
        <h3>{t('won')}</h3>
        {(['tiger', 'goat'] as Side[]).map((s) => {
          const v = s === 'tiger' ? st.tigerWins : st.goatWins;
          return (
            <div key={s} className="hbar">
              <MiniPiece kind={s} size={26} />
              <span className="hb-label">{t(s === 'tiger' ? 'asTiger' : 'asGoat')}</span>
              <div className="hb-track">
                <i className={s} style={{ width: `${(v / maxSide) * 100}%` }} />
              </div>
              <b>{v}</b>
            </div>
          );
        })}
      </div>

      <div className="card">
        <h3>{t('byLevel')}</h3>
        {st.byDiff.map((d) => (
          <div key={d.d} className="hbar">
            <span className="hb-label">{t(d.d)}</span>
            <div className="hb-track">
              <i className="gold" style={{ width: `${d.played ? (d.won / d.played) * 100 : 0}%` }} />
            </div>
            <b>
              {d.won}/{d.played}
            </b>
          </div>
        ))}
        <div className="hbar">
          <span className="hb-label">🌐 {t('onlineStats')}</span>
          <div className="hb-track">
            <i className="gold" style={{ width: `${st.online.played ? (st.online.won / st.online.played) * 100 : 0}%` }} />
          </div>
          <b>
            {st.online.won}/{st.online.played}
          </b>
        </div>
      </div>

      <div className="card">
        <h3>{t('recent')}</h3>
        {recent.length ? (
          <div className="strip" aria-label={t('recent')}>
            {recent.map((g) => (
              <span key={g.id} className={`res ${outcome(g)}`} title={outcome(g)} />
            ))}
          </div>
        ) : (
          <p className="muted">{t('noGames')}</p>
        )}
      </div>
      <button className="btn ghost big" onClick={() => nav({ name: 'history' })}>
        {t('history')} ›
      </button>
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat-tile">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

export function History() {
  const { t } = useT();
  const games = useStore((d) => d.games);
  if (!games.length) return <p className="muted center pad">{t('noGames')}</p>;
  return (
    <div className="list">
      {games.map((g) => {
        const o = outcome(g);
        return (
          <div key={g.id} className="list-item static">
            <MiniPiece kind={g.side ?? (g.winner === 'goat' ? 'goat' : 'tiger')} size={34} />
            <span className="grow">
              <span className="li-title">
                {o === 'win' ? t('won') : o === 'loss' ? t('lost') : o === 'draw' ? t('drawn') : g.winner === 'tiger' ? t('tigerWins') : t('goatWins')}
                <span className="muted"> · {t(`m_${g.mode}`)}{g.difficulty ? ` · ${t(g.difficulty)}` : ''}</span>
              </span>
              <span className="li-sub">
                {t('vs')} {g.opponent} · {g.plies} {t('moves')} · {fmtDur(g.durationMs)} · {new Date(g.at).toLocaleDateString()}
              </span>
            </span>
            <span className={`res ${o}`} />
          </div>
        );
      })}
    </div>
  );
}

export function Achievements() {
  const { t } = useT();
  const got = useStore((d) => d.progress.achievements);
  return (
    <div className="ach-grid">
      {ACHIEVEMENTS.map((a) => (
        <div key={a.id} className={`ach ${got[a.id] ? 'on' : ''}`}>
          <span className="ach-icon">{got[a.id] ? a.icon : '🔒'}</span>
          <b>{t(`ach_${a.id}`)}</b>
          <span className="muted small">{t(`ach_${a.id}D`)}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------- Profile & settings ----------------

const AVATARS = ['🐯', '🐐', '🦁', '🐘', '🦚', '🪔', '🌺', '🥥', '🏏', '🎶', '🌙', '⭐'];

export function ProfileScreen({ nav }: { nav: Nav }) {
  const { t } = useT();
  const profile = useStore((d) => d.profile);
  const progress = useStore((d) => d.progress);
  const games = useStore((d) => d.games);
  const st = useMemo(() => computeStats(games), [games]);
  const lvl = levelOf(progress.xp);
  const badges = Object.keys(progress.achievements).length;
  return (
    <div className="profile">
      <div className="avatar-big">{profile.avatar}</div>
      <input
        className="name-input"
        value={profile.name}
        maxLength={20}
        onChange={(e) => store.setProfile({ name: e.target.value })}
        onBlur={() => auth.saveProfile({ display: profile.name })}
        aria-label={t('name')}
      />
      {profile.token ? (
        <p className="muted small">
          @{profile.username} ·{' '}
          <button className="link" onClick={() => auth.logout()}>
            {t('signOut')}
          </button>
        </p>
      ) : (
        <button className="btn ghost" onClick={() => nav({ name: 'account' })}>
          👤 {t('signInOrCreate')}
        </button>
      )}
      <p className="muted">
        {t('level')} {lvl} · {progress.xp} XP · {st.wins} {t('won')}
      </p>
      <div className="avatar-row">
        {AVATARS.map((a) => (
          <button key={a} className={`av ${profile.avatar === a ? 'on' : ''}`} onClick={() => (store.setProfile({ avatar: a }), auth.saveProfile({ avatar: a }))} aria-label={a}>
            {a}
          </button>
        ))}
      </div>
      <label className="field">
        <span>{t('region')}</span>
        <select value={profile.region} onChange={(e) => (store.setProfile({ region: e.target.value as any }), auth.saveProfile({ region: e.target.value as any }))}>
          {REGIONS.map((r) => (
            <option key={r} value={r}>
              {t(`rg_${r}`)}
            </option>
          ))}
        </select>
      </label>
      <div className="list">
        <button className="list-item" onClick={() => nav({ name: 'friends' })}>
          <span className="num">🤝</span>
          <span className="grow">
            <span className="li-title">{t('friends')}</span>
            <span className="li-sub">{t('friendsSub2')}</span>
          </span>
          <span className="chev">›</span>
        </button>
        <button className="list-item" onClick={() => nav({ name: 'leaderboard' })}>
          <span className="num">🏆</span>
          <span className="grow">
            <span className="li-title">{t('leaderboard')}</span>
            <span className="li-sub">{t('leaderboardSub')}</span>
          </span>
          <span className="chev">›</span>
        </button>
        <button className="list-item" onClick={() => nav({ name: 'achievements' })}>
          <span className="num">🏅</span>
          <span className="grow">
            <span className="li-title">{t('achievements')}</span>
            <span className="li-sub">
              {badges} / {ACHIEVEMENTS.length}
            </span>
          </span>
          <span className="chev">›</span>
        </button>
        <button className="list-item" onClick={() => nav({ name: 'history' })}>
          <span className="num">🕰️</span>
          <span className="grow">
            <span className="li-title">{t('history')}</span>
            <span className="li-sub">{games.length}</span>
          </span>
          <span className="chev">›</span>
        </button>
        <button className="list-item" onClick={() => nav({ name: 'themes' })}>
          <span className="num">🎨</span>
          <span className="grow">
            <span className="li-title">{t('theme')}</span>
            <span className="li-sub">{t('themeSub')}</span>
          </span>
          <span className="chev">›</span>
        </button>
        <button className="list-item" onClick={() => nav({ name: 'settings' })}>
          <span className="num">⚙️</span>
          <span className="grow">
            <span className="li-title">{t('settings')}</span>
          </span>
          <span className="chev">›</span>
        </button>
      </div>
      <p className="muted small center">{LESSONS.length} lessons · v1.0</p>
    </div>
  );
}

export function Settings() {
  const { t, lang } = useT();
  const s = useStore((d) => d.settings);
  const [confirm, setConfirm] = useState(false);
  const Toggle = ({ k, label }: { k: 'sound' | 'music' | 'vibration' | 'reducedMotion' | 'showMoves'; label: string }) => (
    <label className="toggle">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={s[k]} onChange={(e) => store.setSettings({ [k]: e.target.checked })} />
      <i />
    </label>
  );
  return (
    <div className="settings">
      <div className="card">
        <h3>{t('language')}</h3>
        <div className="seg">
          {LANGS.map((l) => (
            <button key={l.id} className={lang === l.id ? 'on' : ''} onClick={() => pickLang(l.id)}>
              {l.label}
            </button>
          ))}
        </div>
      </div>
      <div className="card">
        <Toggle k="sound" label={t('sound')} />
        <Toggle k="music" label={t('music')} />
        <label className="toggle">
          <span>{t('volume')}</span>
          <input type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => store.setSettings({ volume: Number(e.target.value) })} />
        </label>
        <Toggle k="vibration" label={t('vibration')} />
      </div>
      <div className="card">
        <Toggle k="showMoves" label={t('showMoves')} />
        <Toggle k="reducedMotion" label={t('reducedMotion')} />
        <VariantPicker />
      </div>
      <button className="btn ghost danger big" onClick={() => setConfirm(true)}>
        {t('resetData')}
      </button>
      {confirm && (
        <div className="sheet-backdrop" onClick={() => setConfirm(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>{t('resetQ')}</h3>
            <div className="row">
              <button className="btn ghost" onClick={() => setConfirm(false)}>
                {t('no')}
              </button>
              <button className="btn danger" onClick={() => (store.reset(), setConfirm(false))}>
                {t('yes')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- Leaderboard ----------------

export function LeaderboardScreen({ nav }: { nav: Nav }) {
  const { t } = useT();
  const profile = useStore((d) => d.profile);
  const [region, setRegion] = useState<Region | 'all'>('all');
  const [period, setPeriod] = useState<'week' | 'month' | 'all'>('week');
  type Row = (LeaderRowView | PeriodRowView) & { score: number };
  const [data, setData] = useState<{ rows: Row[]; me: { rank: number; row: Row } | null } | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let alive = true;
    setData(null);
    setErr(false);
    const withScore = <R extends LeaderRowView | PeriodRowView>(d: { rows: R[]; me: { rank: number; row: R } | null }, f: (r: R) => number) => ({
      rows: d.rows.map((r) => ({ ...r, score: f(r) })),
      me: d.me ? { rank: d.me.rank, row: { ...d.me.row, score: f(d.me.row) } } : null,
    });
    (period === 'all'
      ? leaderboard(region).then((d) => withScore(d, (r) => r.rating))
      : periodLeaderboard(period, region).then((d) => withScore(d, (r) => r.pts))
    )
      .then((d) => alive && setData(d))
      .catch(() => alive && setErr(true));
    return () => {
      alive = false;
    };
  }, [region, period, profile.pid]);
  const medal = (i: number) => ['🥇', '🥈', '🥉'][i] ?? `${i + 1}`;
  const unit = period === 'all' ? '' : ` ${t('pts')}`;
  return (
    <div className="setup">
      <div className="seg" role="tablist" aria-label={t('lbPeriod')}>
        {(['week', 'month', 'all'] as const).map((p) => (
          <button key={p} role="tab" aria-selected={period === p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>
            {t(p === 'week' ? 'lbWeek' : p === 'month' ? 'lbMonth' : 'lbAll')}
          </button>
        ))}
      </div>
      <div className="seg">
        {(['all', ...REGIONS] as const).map((r) => (
          <button key={r} className={region === r ? 'on' : ''} onClick={() => setRegion(r)}>
            {t(`rg_${r}`)}
          </button>
        ))}
      </div>
      <p className="muted small center">{t(period === 'all' ? 'lbAllSub' : 'lbPeriodSub')}</p>
      {data?.me && (
        <div className="card me-rank">
          <b>#{data.me.rank}</b>
          <span className="grow">{t('yourRank')}</span>
          <b>
            {data.me.row.score}
            {unit}
          </b>
        </div>
      )}
      {err && <p className="feedback bad">{t('serverDown')}</p>}
      {!data && !err && <p className="muted center">…</p>}
      {data && !data.rows.length && <p className="muted center pad">{t('lbEmpty')}</p>}
      <div className="list">
        {data?.rows.map((r, i) => (
          <div key={i} className={`list-item static lb-row ${r.me ? 'me' : ''}`}>
            <span className="num">{medal(i)}</span>
            <span className="grow">
              <span className="li-title">
                {r.name}
                {r.me ? ` · ${t('you')}` : ''}
              </span>
              <span className="li-sub">
                {t(`rg_${r.region}`)} · {r.wins}W {r.losses}L {r.draws}D
                {'tigerWins' in r ? ` · 🐯${r.tigerWins} 🐐${r.goatWins}` : ''}
              </span>
            </span>
            <b className="rating">
              {r.score}
              {unit}
            </b>
          </div>
        ))}
      </div>
      <button className="btn gold big" onClick={() => nav({ name: 'online' })}>
        🎲 {t('quickMatch')}
      </button>
    </div>
  );
}

