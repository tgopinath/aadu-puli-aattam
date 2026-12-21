import { memo, useMemo } from 'react';
import type React from 'react';
import { Ctx, GOAT, GameState, Move, TIGER, applyMove } from '../engine/rules';
import { GoatToken, PieceDefs, TigerToken } from './Pieces';
import { Theme } from './themes';

export interface Piece {
  id: string;
  kind: 'tiger' | 'goat';
  at: number;
  /** ply on which this piece last moved, used to replay hop / drop animations */
  movedAt: number;
  lastKind: Move['kind'] | 'start';
}

export interface Ghost {
  id: string;
  at: number;
}

/** Replay moves from a start position, giving every piece a stable id so moves animate. */
export function trackPieces(ctx: Ctx, start: GameState, moves: Move[]): { pieces: Piece[]; ghost: Ghost | null } {
  let s = start;
  const byCell = new Map<number, Piece>();
  let nT = 0;
  let nG = 0;
  s.cells.forEach((c, i) => {
    if (c === TIGER) byCell.set(i, { id: `t${nT++}`, kind: 'tiger', at: i, movedAt: -1, lastKind: 'start' });
    else if (c === GOAT) byCell.set(i, { id: `g${nG++}`, kind: 'goat', at: i, movedAt: -1, lastKind: 'start' });
  });
  let ghost: Ghost | null = null;
  moves.forEach((m, ply) => {
    ghost = null;
    if (m.kind === 'place') {
      const kind = s.turn;
      byCell.set(m.to, { id: kind === 'tiger' ? `t${nT++}` : `g${nG++}`, kind, at: m.to, movedAt: ply, lastKind: 'place' });
    } else if (m.kind === 'step' || m.kind === 'jump') {
      const p = byCell.get(m.from);
      if (p) {
        byCell.delete(m.from);
        byCell.set(m.to, { ...p, at: m.to, movedAt: ply, lastKind: m.kind });
      }
      if (m.kind === 'jump') {
        const g = byCell.get(m.over);
        byCell.delete(m.over);
        if (g) ghost = { id: `${g.id}-x${ply}`, at: m.over };
      }
    }
    s = applyMove(ctx, s, m, { validate: false, track: false });
  });
  // stable order by id keeps DOM nodes in place so CSS transitions run
  return { pieces: [...byCell.values()].sort((a, b) => a.id.localeCompare(b.id)), ghost };
}

export interface Target {
  to: number;
  kind: 'place' | 'step' | 'jump';
  over?: number;
}

interface Props {
  ctx: Ctx;
  theme: Theme;
  pieces: Piece[];
  ghost: Ghost | null;
  selected: number | null;
  targets: Target[];
  movable: Set<number>;
  lastMove: Move | null;
  hint: Move | null;
  highlight?: number[];
  interactive: boolean;
  reducedMotion: boolean;
  onPoint: (i: number) => void;
  labelFor: (i: number) => string;
}

function BoardSurface({ ctx, theme }: { ctx: Ctx; theme: Theme }) {
  const { w, h } = ctx.board.viewBox;
  const P = ctx.board.points;
  // Outline of the drawn figure for a subtle inlay.
  // the triangular boards get a faint inlay; Bagh Chal has none
  const tri =
    ctx.board.id === 'traditional-23'
      ? `${P[0].x},${P[0].y} ${P[19].x},${P[19].y} ${P[22].x},${P[22].y}`
      : ctx.board.id === 'triangle-10'
        ? `${P[0].x},${P[0].y} ${P[7].x},${P[7].y} ${P[9].x},${P[9].y}`
        : '';
  return (
    <g>
      <defs>
        <linearGradient id={`bg-${theme.id}`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor={theme.base} />
          <stop offset="100%" stopColor={theme.base2} />
        </linearGradient>
        <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <radialGradient id={`vig-${theme.id}`} cx="50%" cy="42%" r="72%">
          <stop offset="55%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity={theme.id === 'minimal' ? 0.1 : 0.42} />
        </radialGradient>
        <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.1" />
          <stop offset="35%" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`stud-${theme.id}`} cx="38%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#fff" />
          <stop offset="55%" stopColor={theme.point} />
          <stop offset="100%" stopColor={theme.pointRing} />
        </radialGradient>
        <pattern id={`grain-${theme.id}`} width="120" height="40" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="#000" strokeWidth="0.8" opacity={theme.id === 'minimal' ? 0.03 : 0.12}>
            <path d="M0 6 C 30 2, 60 10, 120 5" />
            <path d="M0 17 C 40 21, 80 13, 120 18" />
            <path d="M0 29 C 25 26, 70 33, 120 28" />
          </g>
          <path d="M0 36 C 50 33, 70 39, 120 35" fill="none" stroke="#fff" strokeWidth="0.6" opacity="0.05" />
        </pattern>
        <pattern id="kolam" width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="9" cy="9" r="1.3" fill={theme.motifColor} opacity="0.5" />
          <path d="M0 9 Q 4.5 4.5 9 9 T 18 9" fill="none" stroke={theme.motifColor} strokeWidth="0.6" opacity="0.35" />
        </pattern>
      </defs>
      <rect x={-14} y={-14} width={w + 28} height={h + 28} rx={22} fill={theme.frame} />
      {/* frame bevel: lit top edge and a darker lip */}
      <rect x={-13} y={-13} width={w + 26} height={h + 26} rx={21} fill="url(#sheen)" stroke="#fff" strokeOpacity={0.12} strokeWidth={1} />
      <rect x={-6} y={-6} width={w + 12} height={h + 12} rx={16} fill={`url(#bg-${theme.id})`} />
      {theme.motif !== 'neon' && <rect x={-6} y={-6} width={w + 12} height={h + 12} rx={16} fill={`url(#grain-${theme.id})`} />}
      <rect x={-6} y={-6} width={w + 12} height={h + 12} rx={16} fill={`url(#vig-${theme.id})`} />
      {/* inset shadow under the frame lip */}
      <rect x={-4.5} y={-4.5} width={w + 9} height={h + 9} rx={14.5} fill="none" stroke="#000" strokeOpacity={0.3} strokeWidth={3} />
      <rect x={-6} y={-6} width={w + 12} height={h + 12} rx={16} fill="none" stroke={theme.frameInner} strokeWidth={2} />
      {theme.motif === 'kolam' && <rect x={-6} y={-6} width={w + 12} height={h + 12} rx={16} fill="url(#kolam)" />}
      {theme.motif === 'temple' && <TempleMotif w={w} h={h} color={theme.motifColor} />}
      {theme.motif === 'gold' && <GoldCorners w={w} h={h} color={theme.motifColor} />}
      {theme.motif === 'neon' && (
        <rect x={2} y={2} width={w - 4} height={h - 4} rx={12} fill="none" stroke={theme.motifColor} strokeWidth={1.2} filter="url(#glow)" opacity={0.7} />
      )}
      {tri && <polygon points={tri} fill={theme.line} opacity={0.05} />}
    </g>
  );
}

function GoldCorners({ w, h, color }: { w: number; h: number; color: string }) {
  const c = (x: number, y: number, sx: number, sy: number) => (
    <g transform={`translate(${x} ${y}) scale(${sx} ${sy})`} fill="none" stroke={color} strokeWidth="1.4" opacity="0.8">
      <path d="M0 26 L0 0 L26 0" />
      <path d="M6 22 Q 6 6 22 6" />
      <circle cx="10" cy="10" r="2.2" fill={color} />
    </g>
  );
  return (
    <g>
      {c(4, 4, 1, 1)}
      {c(w - 4, 4, -1, 1)}
      {c(4, h - 4, 1, -1)}
      {c(w - 4, h - 4, -1, -1)}
    </g>
  );
}

function TempleMotif({ w, h, color }: { w: number; h: number; color: string }) {
  // Stepped gopuram silhouettes in the lower corners plus a lotus border.
  const gopuram = (x: number) => (
    <g transform={`translate(${x} ${h - 8})`} fill={color} opacity="0.28">
      <rect x="-20" y="-10" width="40" height="10" />
      <rect x="-16" y="-20" width="32" height="10" />
      <rect x="-12" y="-30" width="24" height="10" />
      <rect x="-8" y="-40" width="16" height="10" />
      <path d="M-6 -40 Q 0 -52 6 -40 Z" />
    </g>
  );
  const petals = [];
  for (let x = 16; x < w - 8; x += 24) petals.push(<path key={x} d={`M${x - 8} 6 Q ${x} -4 ${x + 8} 6 Q ${x} 12 ${x - 8} 6 Z`} />);
  return (
    <g>
      <g fill={color} opacity="0.35">{petals}</g>
      {gopuram(28)}
      {gopuram(w - 28)}
    </g>
  );
}

const MemoSurface = memo(BoardSurface);

/** Eight burst directions for the capture sparks. */
const SPARKS = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2 + 0.3);

export function Board(p: Props) {
  const { ctx, theme } = p;
  const P = ctx.board.points;
  const targetMap = useMemo(() => new Map(p.targets.map((t) => [t.to, t])), [p.targets]);
  const lastTo = p.lastMove && p.lastMove.kind !== 'endChain' ? p.lastMove.to : null;
  const lastFrom = p.lastMove && (p.lastMove.kind === 'step' || p.lastMove.kind === 'jump') ? p.lastMove.from : null;
  const hintFrom = p.hint && (p.hint.kind === 'step' || p.hint.kind === 'jump') ? p.hint.from : null;
  const hintTo = p.hint && p.hint.kind !== 'endChain' ? p.hint.to : null;
  const { w, h } = ctx.board.viewBox;

  return (
    <svg
      className={`board ${p.reducedMotion ? 'still' : ''}`}
      viewBox={`-16 -16 ${w + 32} ${h + 32}`}
      role="group"
      aria-label="Game board"
    >
      <PieceDefs />
      <MemoSurface ctx={ctx} theme={theme} />

      {/* carved groove under the movement lines */}
      {!theme.lineGlow && (
        <g stroke="#000" strokeOpacity={theme.id === 'minimal' ? 0.12 : 0.38} strokeWidth={theme.lineWidth + 2.4} strokeLinecap="round" transform="translate(0 1.4)">
          {ctx.board.edges.map(([a, b]) => (
            <line key={`g${a}-${b}`} x1={P[a].x} y1={P[a].y} x2={P[b].x} y2={P[b].y} />
          ))}
        </g>
      )}

      {/* movement lines */}
      <g stroke={theme.line} strokeWidth={theme.lineWidth} strokeLinecap="round" filter={theme.lineGlow ? 'url(#glow)' : undefined}>
        {ctx.board.edges.map(([a, b]) => (
          <line key={`${a}-${b}`} x1={P[a].x} y1={P[a].y} x2={P[b].x} y2={P[b].y} />
        ))}
      </g>

      {/* last-move trail */}
      {lastFrom !== null && lastTo !== null && (
        <line className="trail" x1={P[lastFrom].x} y1={P[lastFrom].y} x2={P[lastTo].x} y2={P[lastTo].y} stroke={theme.select} strokeWidth={5} strokeLinecap="round" opacity={0.35} />
      )}

      {/* intersections */}
      {P.map((pt) => {
        const tgt = targetMap.get(pt.id);
        const hl = p.highlight?.includes(pt.id);
        return (
          <g key={pt.id} transform={`translate(${pt.x} ${pt.y})`}>
            <circle r={6.5} fill={`url(#stud-${theme.id})`} stroke={theme.pointRing} strokeWidth={2} />
            {lastTo === pt.id && <circle r={22} fill="none" stroke={theme.select} strokeWidth={2} opacity={0.5} />}
            {hl && <circle className="pulse" r={21} fill="none" stroke={theme.target} strokeWidth={3} />}
            {tgt && (
              <circle
                className="target-wave"
                r={tgt.kind === 'jump' ? 13 : 10}
                fill="none"
                stroke={tgt.kind === 'jump' ? theme.capture : theme.target}
                strokeWidth={2}
              />
            )}
            {tgt && (
              <circle
                className="target"
                r={tgt.kind === 'jump' ? 13 : 10}
                fill={tgt.kind === 'jump' ? theme.capture : theme.target}
                fillOpacity={0.55}
                stroke={tgt.kind === 'jump' ? theme.capture : theme.target}
                strokeWidth={2}
              />
            )}
            {hintTo === pt.id && <circle className="pulse" r={19} fill="none" stroke="#7CFFB2" strokeWidth={3} strokeDasharray="5 4" />}
          </g>
        );
      })}

      {/* capture ghost */}
      {p.ghost && (
        <g key={p.ghost.id} className="capture-ghost" style={{ transform: `translate(${P[p.ghost.at].x}px, ${P[p.ghost.at].y}px)` }}>
          <g className="ghost-inner">
            <GoatToken />
          </g>
          <g className="sparks">
            {SPARKS.map((a, i) => (
              <circle key={i} r={i % 2 ? 2 : 2.8} fill={i % 3 ? theme.capture : '#ffe3a3'} style={{ '--dx': `${Math.cos(a) * 30}px`, '--dy': `${Math.sin(a) * 30}px` } as React.CSSProperties} />
            ))}
          </g>
        </g>
      )}

      {/* pieces */}
      {p.pieces.map((pc) => {
        const pt = P[pc.at];
        const sel = p.selected === pc.at;
        const movable = p.movable.has(pc.at);
        const hinted = hintFrom === pc.at;
        const anim = pc.movedAt >= 0 ? `${pc.lastKind}-${pc.movedAt}` : 'idle';
        return (
          <g
            key={pc.id}
            className={`piece ${pc.kind} ${sel ? 'sel' : ''} ${movable && p.interactive ? 'movable' : ''}`}
            style={{ transform: `translate(${pt.x}px, ${pt.y}px)` }}
          >
            {movable && p.interactive && !sel && <circle r={19} className="movable-ring" fill={theme.target} fillOpacity={0.14} stroke={theme.target} strokeOpacity={0.6} strokeWidth={1.5} />}
            {(sel || hinted) && <circle r={21} fill="none" stroke={hinted ? '#7CFFB2' : theme.select} strokeWidth={3} className="sel-ring" />}
            <g key={anim} className={`anim-${pc.lastKind}`}>
              {pc.kind === 'tiger' ? <TigerToken /> : <GoatToken />}
            </g>
          </g>
        );
      })}

      {/* hit areas on top, large touch targets */}
      {P.map((pt) => (
        <circle
          key={`hit${pt.id}`}
          cx={pt.x}
          cy={pt.y}
          r={21}
          fill="transparent"
          className={`hit ${p.interactive ? '' : 'off'}`}
          role="button"
          tabIndex={p.interactive ? 0 : -1}
          aria-label={p.labelFor(pt.id)}
          onClick={() => p.interactive && p.onPoint(pt.id)}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && p.interactive) {
              e.preventDefault();
              p.onPoint(pt.id);
            }
          }}
        />
      ))}
    </svg>
  );
}
