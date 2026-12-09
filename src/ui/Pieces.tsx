/** Original illustrated tokens, drawn centred on (0,0) with radius ~17. */

export function PieceDefs() {
  return (
    <defs>
      <radialGradient id="tigerFur" cx="40%" cy="35%" r="70%">
        <stop offset="0%" stopColor="#ffb547" />
        <stop offset="55%" stopColor="#f08a1c" />
        <stop offset="100%" stopColor="#b9540b" />
      </radialGradient>
      <radialGradient id="goatFur" cx="40%" cy="35%" r="70%">
        <stop offset="0%" stopColor="#ffffff" />
        <stop offset="65%" stopColor="#f1ead9" />
        <stop offset="100%" stopColor="#c9bc9f" />
      </radialGradient>
      <radialGradient id="tokenShadow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#000" stopOpacity="0.45" />
        <stop offset="100%" stopColor="#000" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="horn" x1="0" x2="1">
        <stop offset="0%" stopColor="#8a6a45" />
        <stop offset="100%" stopColor="#d7bf95" />
      </linearGradient>
    </defs>
  );
}

export function TigerToken() {
  return (
    <g className="tiger-token">
      <ellipse cx="1.5" cy="15" rx="17" ry="6" fill="url(#tokenShadow)" />
      {/* tail, behind the head */}
      <g className="tail">
        <path d="M12 9 C 22 10, 25 2, 22 -6" fill="none" stroke="#b9540b" strokeWidth="4.2" strokeLinecap="round" />
        <path d="M12 9 C 22 10, 25 2, 22 -6" fill="none" stroke="#1f140c" strokeWidth="4.2" strokeLinecap="round" strokeDasharray="2 4" />
      </g>
      <g className="breathe">
        {/* ears */}
        <circle cx="-10.5" cy="-11" r="5.2" fill="#e07a14" stroke="#1f140c" strokeWidth="1.2" />
        <circle cx="10.5" cy="-11" r="5.2" fill="#e07a14" stroke="#1f140c" strokeWidth="1.2" />
        <circle cx="-10.5" cy="-11" r="2.4" fill="#f9e3c3" />
        <circle cx="10.5" cy="-11" r="2.4" fill="#f9e3c3" />
        {/* head */}
        <circle r="15.5" fill="url(#tigerFur)" stroke="#1f140c" strokeWidth="1.4" />
        {/* soft top-left gloss */}
        <ellipse cx="-5" cy="-9" rx="7.5" ry="3.6" fill="#fff" opacity="0.22" transform="rotate(-20 -5 -9)" />
        {/* stripes */}
        <g fill="#1f140c">
          <path d="M-2.6 -15 L0 -8 L2.6 -15 Z" />
          <path d="M-7.5 -13.3 L-4.4 -8.6 L-5.8 -14.4 Z" />
          <path d="M7.5 -13.3 L4.4 -8.6 L5.8 -14.4 Z" />
          <path d="M-15.3 -2 L-9 -1 L-15 1.6 Z" />
          <path d="M15.3 -2 L9 -1 L15 1.6 Z" />
          <path d="M-14 5 L-8.5 3.6 L-12.6 7.6 Z" />
          <path d="M14 5 L8.5 3.6 L12.6 7.6 Z" />
        </g>
        {/* muzzle */}
        <ellipse cx="-4.2" cy="5.2" rx="5.4" ry="4.4" fill="#fff6e6" />
        <ellipse cx="4.2" cy="5.2" rx="5.4" ry="4.4" fill="#fff6e6" />
        <ellipse cy="9.5" rx="4" ry="2.4" fill="#fff6e6" />
        {/* eyes */}
        <path d="M-9 -3.5 Q -5.5 -6.8 -2.4 -3.6 Q -5.6 -1.6 -9 -3.5 Z" fill="#ffe26b" stroke="#1f140c" strokeWidth="0.9" />
        <path d="M9 -3.5 Q 5.5 -6.8 2.4 -3.6 Q 5.6 -1.6 9 -3.5 Z" fill="#ffe26b" stroke="#1f140c" strokeWidth="0.9" />
        <ellipse cx="-5.6" cy="-3.8" rx="0.9" ry="1.7" fill="#1f140c" />
        <ellipse cx="5.6" cy="-3.8" rx="0.9" ry="1.7" fill="#1f140c" />
        {/* nose and mouth */}
        <path d="M-2.8 2 L2.8 2 L0 5 Z" fill="#c2405a" stroke="#1f140c" strokeWidth="0.8" />
        <path d="M0 5 L0 7 M0 7 Q -2.4 9 -4 7.4 M0 7 Q 2.4 9 4 7.4" stroke="#1f140c" strokeWidth="0.9" fill="none" strokeLinecap="round" />
        {/* whiskers */}
        <g stroke="#1f140c" strokeWidth="0.55" opacity="0.7">
          <path d="M-7 6 L-14 4.5 M-7 7.5 L-14 8.5" />
          <path d="M7 6 L14 4.5 M7 7.5 L14 8.5" />
        </g>
      </g>
    </g>
  );
}

export function GoatToken() {
  return (
    <g className="goat-token">
      <ellipse cx="1" cy="14" rx="15" ry="5.5" fill="url(#tokenShadow)" />
      <g className="bob">
        {/* horns */}
        <path d="M-5 -10 C -9 -19, -15 -17, -14 -11" fill="none" stroke="url(#horn)" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M5 -10 C 9 -19, 15 -17, 14 -11" fill="none" stroke="url(#horn)" strokeWidth="3.2" strokeLinecap="round" />
        {/* floppy ears */}
        <g className="ear-l">
          <ellipse cx="-14" cy="-3" rx="6.4" ry="3" fill="#e9dfc8" stroke="#5c4a33" strokeWidth="1" transform="rotate(-25 -14 -3)" />
        </g>
        <g className="ear-r">
          <ellipse cx="14" cy="-3" rx="6.4" ry="3" fill="#e9dfc8" stroke="#5c4a33" strokeWidth="1" transform="rotate(25 14 -3)" />
        </g>
        {/* head */}
        <path d="M0 -13 C 10 -13, 12 -4, 9.5 4 C 7.5 11, 3.5 14, 0 14 C -3.5 14, -7.5 11, -9.5 4 C -12 -4, -10 -13, 0 -13 Z" fill="url(#goatFur)" stroke="#5c4a33" strokeWidth="1.3" />
        <ellipse cx="-3.5" cy="-8" rx="4.5" ry="2.6" fill="#fff" opacity="0.55" transform="rotate(-18 -3.5 -8)" />
        {/* forehead tuft */}
        <path d="M-3 -12 Q 0 -8 3 -12 Q 0 -15 -3 -12 Z" fill="#fff" stroke="#5c4a33" strokeWidth="0.6" />
        {/* eyes */}
        <ellipse cx="-4.6" cy="-2" rx="2.1" ry="2.4" fill="#2b2118" />
        <ellipse cx="4.6" cy="-2" rx="2.1" ry="2.4" fill="#2b2118" />
        <circle cx="-4" cy="-2.8" r="0.7" fill="#fff" />
        <circle cx="5.2" cy="-2.8" r="0.7" fill="#fff" />
        {/* muzzle */}
        <ellipse cy="7.5" rx="5.2" ry="4.4" fill="#f3c9c0" stroke="#5c4a33" strokeWidth="0.8" />
        <circle cx="-1.8" cy="6.8" r="0.9" fill="#5c4a33" />
        <circle cx="1.8" cy="6.8" r="0.9" fill="#5c4a33" />
        <path d="M-1.8 9.6 Q 0 11 1.8 9.6" stroke="#5c4a33" strokeWidth="0.8" fill="none" strokeLinecap="round" />
        {/* beard */}
        <path d="M-2 13 Q 0 19 2 13" fill="#f6f0e2" stroke="#5c4a33" strokeWidth="0.7" />
        {/* cheeks */}
        <circle cx="-7" cy="3.5" r="1.8" fill="#f2a7a0" opacity="0.5" />
        <circle cx="7" cy="3.5" r="1.8" fill="#f2a7a0" opacity="0.5" />
      </g>
    </g>
  );
}

/** Small icons for HUD and lists. */
export function MiniPiece({ kind, size = 28 }: { kind: 'tiger' | 'goat'; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-22 -22 44 44" aria-hidden="true" className="mini-piece">
      <PieceDefs />
      {kind === 'tiger' ? <TigerToken /> : <GoatToken />}
    </svg>
  );
}
