import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Difficulty } from '../ai/ai';
import {
  GOAT,
  GameState,
  Move,
  Side,
  TIGER,
  applyMove,
  countPieces,
  forceResult,
  getRules,
  initialState,
  legalMoves,
  makeCtx,
  replay,
} from '../engine/rules';
import { REACTIONS, ServerMsg } from '../shared/protocol';
import { Board, Target, trackPieces } from './Board';
import { useT } from './i18n';
import { online } from './online';
import { MiniPiece } from './Pieces';
import { fx, play } from './sound';
import { ACHIEVEMENTS, Mode, recordGame, useStore } from './store';
import { themeById } from './themes';
import { useAiWorker } from './useAi';

export interface GameSetup {
  mode: Mode;
  rulesId: string;
  /** The side this device plays. null = pass-and-play (both). */
  humanSide: Side | null;
  difficulty?: Difficulty;
  names: { tiger: string; goat: string };
}

const other = (s: Side): Side => (s === 'tiger' ? 'goat' : 'tiger');

function maxChain(history: Move[]) {
  let best = 0;
  let run = 0;
  for (const m of history) {
    if (m.kind === 'jump') best = Math.max(best, ++run);
    else if (m.kind !== 'endChain') run = 0;
  }
  return best;
}

export function Game({ setup, onExit, onRematch }: { setup: GameSetup; onExit: () => void; onRematch: (s: GameSetup) => void }) {
  const { t } = useT();
  const settings = useStore((d) => d.settings);
  const theme = themeById(settings.theme);
  const isOnline = setup.mode === 'online';
  const client = isOnline ? online() : null;

  const [rulesId, setRulesId] = useState(setup.rulesId);
  const ctx = useMemo(() => makeCtx(getRules(rulesId)), [rulesId]);
  const start = useMemo(() => initialState(ctx), [ctx]);
  const [state, setState] = useState<GameState>(start);
  const stateRef = useRef(state);
  stateRef.current = state;

  const [mySide, setMySide] = useState<Side | null>(isOnline ? (client!.side ?? null) : setup.humanSide);
  const [names, setNames] = useState(setup.names);
  const [selected, setSelected] = useState<number | null>(null);
  const [thinking, setThinking] = useState(false);
  const [hint, setHint] = useState<Move | null>(null);
  const [shake, setShake] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [result, setResult] = useState<{ xp: number; unlocked: string[] } | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [oppOnline, setOppOnline] = useState(true);
  const [awaySecs, setAwaySecs] = useState(0);
  const [rematchState, setRematchState] = useState<'none' | 'asked' | 'offered'>('none');
  const [reaction, setReaction] = useState<{ side: Side; emoji: string; k: number } | null>(null);
  const [gameNo, setGameNo] = useState(1);
  const startedAt = useRef(Date.now());
  const recorded = useRef(false);

  const ask = useAiWorker();
  const vsAi = setup.mode === 'ai' || setup.mode === 'daily';

  const flash = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((x) => (x === msg ? null : x)), 1800);
  }, []);

  // ---------- online sync ----------
  useEffect(() => {
    if (!client) return;
    const applyServer = (m: Extract<ServerMsg, { t: 'state' }>) => {
      const rid = m.rulesId ?? rulesId;
      if (rid !== rulesId) setRulesId(rid);
      const c = makeCtx(getRules(rid));
      let s = replay(c, m.history);
      if (m.forced) s = forceResult(s, m.forced.winner, m.forced.reason);
      setState(s);
      setSelected(null);
      if (m.players.tiger && m.players.goat) {
        setNames({ tiger: m.players.tiger.name, goat: m.players.goat.name });
        const mine = client.side;
        const opp = mine ? m.players[other(mine)] : null;
        setOppOnline(!!opp?.online);
        if (opp?.online) setAwaySecs(0);
      }
      if (m.game !== gameNo) {
        setGameNo(m.game);
        recorded.current = false;
        startedAt.current = Date.now();
        setShowResult(false);
        setResult(null);
        setRematchState('none');
      }
    };
    if (client.last) applyServer(client.last);
    return client.on((m) => {
      if (m.t === 'state') applyServer(m);
      else if (m.t === 'joined') {
        setMySide(m.side);
        setRulesId(m.rulesId);
      } else if (m.t === 'error') {
        if (m.code === 'illegal' || m.code === 'notYourTurn') {
          fx('invalid');
          flash(t(`e_${m.code}`));
          if (client.last) applyServer(client.last);
        }
      } else if (m.t === 'opponentAway') setAwaySecs(m.seconds);
      else if (m.t === 'rematchRequested') setRematchState((r) => (r === 'asked' ? r : 'offered'));
      else if (m.t === 'reaction') setReaction({ side: m.side, emoji: m.emoji, k: Date.now() });
    });
  }, [client, gameNo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (awaySecs <= 0) return;
    const id = setInterval(() => setAwaySecs((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [awaySecs > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- derived ----------
  const legal = useMemo(() => legalMoves(ctx, state), [ctx, state]);
  const { pieces, ghost } = useMemo(() => trackPieces(ctx, start, state.history), [ctx, start, state.history]);
  const lastMove = state.history[state.history.length - 1] ?? null;
  const playing = state.status === 'playing';
  const myTurn = setup.mode === 'local' ? true : state.turn === mySide;
  const canAct = playing && !thinking && myTurn && (!isOnline || oppOnline || state.history.length > 0);
  const activeSel = state.chainFrom ?? selected;

  const movable = useMemo(() => {
    const s = new Set<number>();
    if (!canAct) return s;
    for (const m of legal) if (m.kind === 'step' || m.kind === 'jump') s.add(m.from);
    return s;
  }, [legal, canAct]);

  const targets: Target[] = useMemo(() => {
    if (!canAct || !settings.showMoves) return [];
    if (activeSel !== null)
      return legal.flatMap((m) =>
        (m.kind === 'step' || m.kind === 'jump') && m.from === activeSel ? [{ to: m.to, kind: m.kind, over: m.kind === 'jump' ? m.over : undefined }] : [],
      );
    return legal.flatMap((m) => (m.kind === 'place' ? [{ to: m.to, kind: 'place' as const }] : []));
  }, [legal, activeSel, canAct, settings.showMoves]);

  // ---------- effects: sounds, AI, result ----------
  const prevPly = useRef(0);
  useEffect(() => {
    if (state.ply > prevPly.current && lastMove) {
      if (lastMove.kind === 'jump') fx('capture');
      else if (lastMove.kind === 'place') fx('place');
      else if (lastMove.kind === 'step') play(state.cells[lastMove.to] === TIGER ? 'tigerMove' : 'goatMove');
    }
    prevPly.current = state.ply;
    setHint(null);
  }, [state.ply]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    play('start');
  }, []);

  useEffect(() => {
    if (!vsAi || !playing || state.turn === setup.humanSide) return;
    let alive = true;
    setThinking(true);
    const ply = state.ply;
    const t0 = performance.now();
    ask(rulesId, state, setup.difficulty ?? 'medium').then((m) => {
      const wait = Math.max(0, 520 - (performance.now() - t0));
      setTimeout(() => {
        if (!alive) return;
        setThinking(false);
        if (m && stateRef.current.ply === ply) setState((s) => applyMove(ctx, s, m));
      }, wait);
    });
    return () => {
      alive = false;
    };
  }, [state, vsAi]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (playing || recorded.current) return;
    recorded.current = true;
    const side = setup.mode === 'local' ? null : mySide;
    const res = recordGame({
      id: `${Date.now()}`,
      at: Date.now(),
      mode: setup.mode,
      side,
      difficulty: vsAi ? setup.difficulty : undefined,
      winner: state.status,
      reason: state.reason,
      captured: state.captured,
      maxChain: maxChain(state.history),
      plies: state.ply,
      durationMs: Date.now() - startedAt.current,
      opponent: side ? names[other(side)] : `${names.tiger} ${t('vs')} ${names.goat}`,
    });
    setResult(res);
    const won = side ? state.status === side : state.status !== 'draw';
    setTimeout(() => {
      fx(won ? 'win' : 'lose');
      setShowResult(true);
    }, 750);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- input ----------
  const commit = (m: Move) => {
    setSelected(null);
    const s = stateRef.current;
    if (client) client.send({ t: 'move', move: m, ply: s.ply });
    setState(applyMove(ctx, s, m));
  };

  const invalid = () => {
    fx('invalid');
    setShake((x) => x + 1);
  };

  const onPoint = (i: number) => {
    if (!canAct) return;
    const sel = activeSel;
    if (sel !== null) {
      const m = legal.find((x) => (x.kind === 'step' || x.kind === 'jump') && x.from === sel && x.to === i);
      if (m) return commit(m);
      if (i === sel && state.chainFrom === null) {
        setSelected(null);
        return;
      }
    }
    if (state.chainFrom === null && movable.has(i)) {
      fx('select');
      setSelected(i);
      return;
    }
    const place = legal.find((x) => x.kind === 'place' && x.to === i);
    if (place) return commit(place);
    invalid();
  };

  const undo = () => {
    if (thinking || !state.history.length) return;
    let h = [...state.history];
    let s: GameState;
    do {
      h.pop();
      s = replay(ctx, h);
    } while (vsAi && h.length && s.turn !== setup.humanSide);
    if (vsAi && s.turn !== setup.humanSide) return;
    setSelected(null);
    setState(s);
  };

  const getHint = async () => {
    if (!canAct) return;
    const m = await ask(rulesId, state, 'hard');
    setHint(m);
    if (m && (m.kind === 'step' || m.kind === 'jump')) setSelected(m.from);
  };

  const resign = () => {
    setConfirmResign(false);
    if (client) return client.send({ t: 'resign' });
    const loser: Side = setup.mode === 'local' ? state.turn : (mySide ?? state.turn);
    setState((s) => forceResult(s, other(loser), 'resign'));
  };

  const rematch = () => {
    if (client) {
      client.send({ t: 'rematch' });
      setRematchState('asked');
      return;
    }
    const swap = setup.mode === 'ai' && setup.humanSide ? other(setup.humanSide) : setup.humanSide;
    onRematch({
      ...setup,
      humanSide: setup.mode === 'daily' ? setup.humanSide : swap,
      names: setup.mode === 'local' ? { tiger: names.goat, goat: names.tiger } : { tiger: names.goat, goat: names.tiger },
    });
  };

  const exit = () => {
    client?.leave();
    onExit();
  };

  const share = async () => {
    const winnerTxt = state.status === 'draw' ? t('draw') : state.status === 'tiger' ? t('tigerWins') : t('goatWins');
    const text = `${t('appName')} — ${winnerTxt} ${t(`r_${state.reason}`, { n: state.captured, side: '' })} · ${state.ply} ${t('moves')}`;
    try {
      if (navigator.share) await navigator.share({ text, title: t('appName') });
      else {
        await navigator.clipboard.writeText(text);
        flash(t('copied'));
      }
    } catch {
      /* cancelled */
    }
  };

  // ---------- text ----------
  const { goats } = countPieces(state);
  const sideName = (s: Side) => t(s === 'tiger' ? 'tigers' : 'goats');
  let banner: string;
  if (!playing) banner = '';
  else if (setup.mode === 'local') banner = t('turnOf', { side: names[state.turn] || sideName(state.turn) });
  else if (thinking) banner = t('thinking');
  else banner = myTurn ? t('yourTurn') : t('waitingOpp');

  let instr = '';
  if (canAct) {
    if (state.chainFrom !== null) instr = t('chainHint');
    else if (state.turn === 'goat') instr = state.goatsToPlace > 0 ? t('placeGoat') : t('moveGoat');
    else instr = state.tigersToPlace > 0 ? t('placeTiger') : t('moveTiger');
  }

  const labelFor = (i: number) => {
    const c = state.cells[i];
    const what = c === TIGER ? t('tiger') : c === GOAT ? t('goat') : '';
    const tg = targets.find((x) => x.to === i);
    return `${i}${what ? `, ${what}` : ''}${tg ? `, ${tg.kind}` : ''}`;
  };

  const youWon = mySide && state.status === mySide;
  const title =
    state.status === 'draw' ? t('draw') : mySide && setup.mode !== 'local' ? (youWon ? t('youWin') : t('youLose')) : state.status === 'tiger' ? t('tigerWins') : t('goatWins');
  const loserSide: Side = state.status === 'tiger' ? 'goat' : 'tiger';
  const reasonText = state.reason ? t(`r_${state.reason}`, { n: state.captured, side: names[loserSide] || sideName(loserSide) }) : '';

  const playerCard = (side: Side) => {
    const active = playing && state.turn === side;
    const isMe = setup.mode !== 'local' && mySide === side;
    const label = names[side] || (isMe ? t('you') : vsAi ? t('computer') : sideName(side));
    return (
      <div className={`pcard ${side} ${active ? 'active' : ''}`} aria-live="polite">
        <MiniPiece kind={side} size={36} />
        <div className="pmeta">
          <div className="pname">
            {label}
            {isOnline && !isMe && !oppOnline && <span className="dot off" title={t('oppOffline')} />}
          </div>
          {side === 'tiger' ? (
            <div className="pstat">
              {t('captured')} <b>{state.captured}</b> <span className="muted">{t('target', { n: ctx.rules.captureToWin })}</span>
            </div>
          ) : (
            <div className="pstat">
              {state.goatsToPlace > 0 ? (
                <>
                  {t('toPlace')} <b>{state.goatsToPlace}</b> ·{' '}
                </>
              ) : null}
              {t('onBoard')} <b>{goats}</b>
            </div>
          )}
        </div>
        {reaction && reaction.side === side && (
          <span key={reaction.k} className="bubble">
            {reaction.emoji}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="game">
      <div className="players">
        {playerCard('tiger')}
        {playerCard('goat')}
      </div>

      <div className="captured-tray" aria-label={`${t('captured')} ${state.captured}`}>
        {Array.from({ length: ctx.rules.captureToWin }, (_, i) => (
          <span key={i} className={`slot ${i < state.captured ? 'full' : ''}`}>
            {i < state.captured && <MiniPiece kind="goat" size={20} />}
          </span>
        ))}
      </div>

      {banner && (
        <div key={`${state.turn}-${thinking}-${state.ply}`} className={`turn-banner ${state.turn}`}>
          {banner}
        </div>
      )}

      <div className={`board-wrap ${shake % 2 ? 'shake-a' : shake ? 'shake-b' : ''}`}>
        <Board
          ctx={ctx}
          theme={theme}
          pieces={pieces}
          ghost={ghost}
          selected={activeSel}
          targets={targets}
          movable={movable}
          lastMove={lastMove}
          hint={hint}
          interactive={canAct}
          reducedMotion={settings.reducedMotion}
          onPoint={onPoint}
          labelFor={labelFor}
        />
      </div>

      <p className="instr" aria-live="polite">
        {instr || ' '}
      </p>
      {isOnline && awaySecs > 0 && <p className="warn">{t('oppAway', { s: awaySecs })}</p>}

      <div className="actions">
        {!isOnline && setup.mode !== 'daily' && (
          <button className="btn ghost" onClick={undo} disabled={!state.history.length || thinking || !playing}>
            ↶ {t('undo')}
          </button>
        )}
        <button className="btn ghost" onClick={getHint} disabled={!canAct}>
          💡 {t('hint')}
        </button>
        {state.chainFrom !== null && canAct && (
          <button className="btn gold" onClick={() => commit({ kind: 'endChain' })}>
            {t('endTurn')}
          </button>
        )}
        <button className="btn ghost danger" onClick={() => setConfirmResign(true)} disabled={!playing}>
          ⚑ {t('resign')}
        </button>
      </div>

      {isOnline && (
        <div className="reactions" role="toolbar">
          {REACTIONS.map((e) => (
            <button key={e} className="react" onClick={() => client!.send({ t: 'react', emoji: e })} aria-label={e}>
              {e}
            </button>
          ))}
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}

      {confirmResign && (
        <div className="sheet-backdrop" onClick={() => setConfirmResign(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h3>{t('resignQ')}</h3>
            <div className="row">
              <button className="btn ghost" onClick={() => setConfirmResign(false)}>
                {t('no')}
              </button>
              <button className="btn danger" onClick={resign}>
                {t('yes')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showResult && (
        <div className="sheet-backdrop">
          <div className={`result-card ${state.status}`} role="dialog" aria-modal="true">
            {!settings.reducedMotion && <Confetti winner={state.status} />}
            <div className="result-icon">
              {state.status === 'draw' ? (
                <>
                  <MiniPiece kind="tiger" size={56} />
                  <MiniPiece kind="goat" size={56} />
                </>
              ) : (
                <MiniPiece kind={state.status === 'tiger' ? 'tiger' : 'goat'} size={84} />
              )}
            </div>
            <h2>{title}</h2>
            <p className="muted">{reasonText}</p>
            <p className="muted small">
              {state.ply} {t('moves')} · {t('captured')} {state.captured}
            </p>
            {result && (
              <div className="earned">
                <span className="xp">{t('xpEarned', { n: result.xp })}</span>
                {result.unlocked.map((id) => (
                  <span key={id} className="badge-new">
                    {ACHIEVEMENTS.find((a) => a.id === id)?.icon} {t(`ach_${id}`)}
                  </span>
                ))}
              </div>
            )}
            {rematchState === 'offered' && <p className="gold-text">{t('rematchAsk')}</p>}
            <div className="col">
              <button className="btn gold big" onClick={rematch} disabled={rematchState === 'asked'}>
                {rematchState === 'asked' ? t('rematchWait') : t('rematch')}
              </button>
              <div className="row">
                <button className="btn ghost" onClick={share}>
                  ↗ {t('share')}
                </button>
                <button className="btn ghost" onClick={exit}>
                  {t('home2')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


function Confetti({ winner }: { winner: string }) {
  const colors = winner === 'tiger' ? ['#f08a1c', '#1f140c', '#e2572b'] : winner === 'goat' ? ['#fff', '#e9dfc8', '#7CFFB2'] : ['#3fbf8f', '#fff'];
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 28 }, (_, i) => (
        <i
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            background: colors[i % colors.length],
            animationDelay: `${(i % 7) * 0.08}s`,
            animationDuration: `${1.4 + (i % 5) * 0.2}s`,
          }}
        />
      ))}
    </div>
  );
}
