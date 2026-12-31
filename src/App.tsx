import { useEffect, useMemo, useRef, useState } from 'react';
import { auth } from './ui/auth';
import { Game } from './ui/Game';
import { I18nCtx, makeT } from './ui/i18n';
import { syncMusic, unlockAudio } from './ui/sound';
import {
  Achievements,
  History,
  Home,
  Learn,
  LeaderboardScreen,
  OnlineLobby,
  Onboarding,
  ProfileScreen,
  Route,
  SetupAi,
  SetupLocal,
  Settings,
  Stats,
  Themes,
} from './ui/screens';
import { claimDailyLogin, store, useStore } from './ui/store';
import { LESSONS, LessonView } from './ui/Tutorial';
import { MiniPiece } from './ui/Pieces';
import { AccountScreen, ChallengeInbox, FriendsScreen } from './ui/Social';

const TABS = ['home', 'friends', 'learn', 'stats', 'profile'] as const;
type Tab = (typeof TABS)[number];
const TAB_ICONS: Record<Tab, string> = { home: '⌂', friends: '🤝', learn: '📜', stats: '📊', profile: '👤' };

export default function App() {
  const settings = useStore((d) => d.settings);
  const onboarded = useStore((d) => d.profile.onboarded);
  const t = useMemo(() => makeT(settings.lang), [settings.lang]);
  const [splash, setSplash] = useState(true);
  const [stack, setStack] = useState<Route[]>(() => {
    const room = new URLSearchParams(location.search).get('room');
    return room ? [{ name: 'home' }, { name: 'online', join: room.toUpperCase() }] : [{ name: 'home' }];
  });
  const [dailyReward] = useState(() => claimDailyLogin());
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const route = stack[stack.length - 1];

  useEffect(() => {
    const id = setTimeout(() => setSplash(false), 1300);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    document.documentElement.lang = settings.lang;
    document.documentElement.classList.toggle('reduce-motion', settings.reducedMotion);
  }, [settings.lang, settings.reducedMotion]);

  // The shared language button (public/lang) covers the other languages; Tamil and Hindi use the game's own text.
  useEffect(() => {
    const follow = (e: Event) => {
      const c = (e as CustomEvent<string>).detail;
      store.setSettings({ lang: c === 'ta' || c === 'hi' ? c : 'en' });
    };
    window.addEventListener('bt:lang', follow);
    const saved = store.get().settings.lang;
    const w = window as Window & { BTLang?: { set(c: string): void; current: string } };
    if (saved !== 'en' && !localStorage.getItem('bt.lang')) w.BTLang?.set(saved);
    else if (w.BTLang && w.BTLang.current !== saved) follow(new CustomEvent('bt:lang', { detail: w.BTLang.current }));
    return () => window.removeEventListener('bt:lang', follow);
  }, []);

  useEffect(() => void auth.auto(), []);

  useEffect(() => {
    syncMusic();
  }, [settings.music]);

  // Hardware / browser back pops our screen stack (Android back button in the wrapped app too).
  useEffect(() => {
    history.replaceState({ depth: 0 }, '');
    const onPop = () => {
      if (stackRef.current.length > 1) setStack((s) => s.slice(0, -1));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const nav = (r: Route) => {
    if ((TABS as readonly string[]).includes(r.name)) {
      setStack([r]);
      return;
    }
    // replace a finished game with a new one instead of stacking games
    if (r.name === 'game' && route.name === 'game') {
      setStack((s) => [...s.slice(0, -1), r]);
      return;
    }
    history.pushState({ depth: stack.length }, '');
    setStack((s) => [...s, r]);
  };
  const back = () => {
    if (stack.length > 1) history.back();
  };
  const goHome = () => {
    const n = stack.length - 1;
    if (n > 0) history.go(-n);
    setStack([{ name: 'home' }]);
  };

  const isTab = (TABS as readonly string[]).includes(route.name);
  const title =
    route.name === 'lesson'
      ? `${t('lesson')} ${route.index + 1} / ${LESSONS.length}`
      : route.name === 'game'
        ? t(`m_${route.setup.mode}`)
        : route.name === 'setupAi'
          ? t('vsComputer')
          : route.name === 'setupLocal'
            ? t('local')
            : route.name === 'online'
              ? t('online')
              : route.name === 'account'
                ? t('signInOrCreate')
                : route.name === 'themes'
                ? t('theme')
                : route.name === 'home'
                  ? t('appName')
                  : t(route.name);

  let body: React.ReactNode;
  switch (route.name) {
    case 'home':
      body = <Home nav={nav} dailyReward={dailyReward} />;
      break;
    case 'learn':
      body = <Learn nav={nav} />;
      break;
    case 'stats':
      body = <Stats nav={nav} />;
      break;
    case 'profile':
      body = <ProfileScreen nav={nav} />;
      break;
    case 'setupAi':
      body = <SetupAi nav={nav} quick={route.quick} />;
      break;
    case 'setupLocal':
      body = <SetupLocal nav={nav} />;
      break;
    case 'online':
      body = <OnlineLobby nav={nav} join={route.join} />;
      break;
    case 'themes':
      body = <Themes />;
      break;
    case 'settings':
      body = <Settings />;
      break;
    case 'history':
      body = <History />;
      break;
    case 'achievements':
      body = <Achievements />;
      break;
    case 'friends':
      body = <FriendsScreen nav={nav} />;
      break;
    case 'account':
      body = <AccountScreen onDone={back} />;
      break;
    case 'leaderboard':
      body = <LeaderboardScreen nav={nav} />;
      break;
    case 'lesson':
      body = (
        <LessonView
          key={route.index}
          index={route.index}
          onNext={(i) => setStack((s) => [...s.slice(0, -1), { name: 'lesson', index: i }])}
          onDone={back}
        />
      );
      break;
    case 'game':
      body = <Game key={JSON.stringify(route.setup) + stack.length} setup={route.setup} onExit={goHome} onRematch={(setup) => nav({ name: 'game', setup })} />;
      break;
  }

  return (
    <I18nCtx.Provider value={{ t, lang: settings.lang }}>
      <div className={`app theme-${settings.theme}`}>
        {splash ? (
          <div className="splash" onClick={() => setSplash(false)}>
            <div className="splash-art">
              <MiniPiece kind="tiger" size={92} />
              <MiniPiece kind="goat" size={76} />
            </div>
            <h1 className="title-tamil">ஆடு புலி ஆட்டம்</h1>
            <p>{settings.lang === 'ta' ? t('tagline') : t('appName')}</p>
          </div>
        ) : !onboarded ? (
          <Onboarding onDone={(signIn) => (signIn ? nav({ name: 'account' }) : setStack([{ name: 'home' }]))} />
        ) : (
          <>
            <header className="appbar">
              {isTab ? (
                <span className="appbar-logo" aria-hidden="true">
                  <MiniPiece kind="tiger" size={30} />
                </span>
              ) : (
                <button className="icon-btn" onClick={back} aria-label={t('back')}>
                  ‹
                </button>
              )}
              <h1 className="appbar-title">{title}</h1>
              {route.name !== 'settings' && (
                <button className="icon-btn" onClick={() => nav({ name: 'settings' })} aria-label={t('settings')}>
                  ⚙
                </button>
              )}
            </header>
            <main className={`screen ${route.name === 'game' ? 'screen-game' : ''}`} key={route.name + stack.length}>
              {body}
            </main>
            <ChallengeInbox nav={nav} busy={route.name === 'game' || route.name === 'online'} />
            {isTab && (
              <nav className="tabbar" aria-label="Main">
                {TABS.map((tab) => (
                  <button key={tab} className={route.name === tab ? 'on' : ''} onClick={() => nav({ name: tab })} aria-current={route.name === tab ? 'page' : undefined}>
                    <span className="tab-icon">{TAB_ICONS[tab]}</span>
                    <span>{t(tab)}</span>
                  </button>
                ))}
              </nav>
            )}
          </>
        )}
      </div>
    </I18nCtx.Provider>
  );
}
