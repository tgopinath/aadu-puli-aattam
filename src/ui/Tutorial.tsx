import { useMemo, useState } from 'react';
import {
  Cell,
  Ctx,
  EMPTY,
  GOAT,
  GameState,
  Move,
  TIGER,
  TRADITIONAL,
  applyMove,
  initialState,
  legalMoves,
  makeCtx,
} from '../engine/rules';
import { Board, Target, trackPieces } from './Board';
import { Lang, useT } from './i18n';
import { fx } from './sound';
import { completeLesson, useStore } from './store';
import { themeById } from './themes';

type L3 = Record<Lang, string>;

interface Practice {
  prompt: L3;
  /** 'tap' lessons only need a point; 'move' lessons need a legal move that passes check. */
  tap?: number;
  check?: (ctx: Ctx, before: GameState, m: Move, after: GameState) => boolean;
  fail?: L3;
}

interface Lesson {
  title: L3;
  body: L3;
  setup: () => { ctx: Ctx; state: GameState };
  highlight?: number[];
  practice?: Practice;
}

const base = makeCtx(TRADITIONAL);

function position(tigers: number[], goats: number[], over: Partial<GameState> = {}): { ctx: Ctx; state: GameState } {
  const s = initialState(base);
  const cells: Cell[] = new Array(23).fill(EMPTY);
  tigers.forEach((p) => (cells[p] = TIGER));
  goats.forEach((p) => (cells[p] = GOAT));
  return { ctx: base, state: { ...s, cells, goatsToPlace: Math.max(0, 15 - goats.length), ...over } };
}

const start = () => ({ ctx: base, state: initialState(base) });

export const LESSONS: Lesson[] = [
  {
    title: { en: 'Welcome to Aadu Puli Aattam', ta: 'ஆடு புலி ஆட்டத்துக்கு வரவேற்பு', hi: 'आडु पुली आट्टम में स्वागत' },
    body: {
      en: '“Aadu” means goat and “Puli” means tiger. One player commands 3 tigers, the other 15 goats. It is a hunt game: tigers try to capture, goats try to corner. The sides play very differently, which is what makes it fun.',
      ta: '“ஆடு” என்றால் ஆடு, “புலி” என்றால் புலி. ஒருவர் 3 புலிகளையும் மற்றவர் 15 ஆடுகளையும் ஆடுவார். இது ஒரு வேட்டை விளையாட்டு: புலிகள் பிடிக்க முயலும், ஆடுகள் சூழ்ந்து முடக்க முயலும். இரு பக்கமும் வெவ்வேறு விதமாக ஆடுவதே இதன் சுவை.',
      hi: '“आडु” का अर्थ बकरी और “पुली” का अर्थ बाघ है। एक खिलाड़ी 3 बाघ और दूसरा 15 बकरियाँ चलाता है। बाघ पकड़ने की कोशिश करते हैं, बकरियाँ घेरने की। दोनों पक्ष अलग तरह से खेलते हैं, यही इसका मज़ा है।',
    },
    setup: start,
  },
  {
    title: { en: 'Understanding the board', ta: 'பலகையைப் புரிந்துகொள்வோம்', hi: 'बोर्ड को समझें' },
    body: {
      en: 'The board is a triangle crossed by a rectangle. Pieces sit only on the 23 points where lines meet, and move only along the lines. Tap the very top point, the apex.',
      ta: 'பலகை ஒரு முக்கோணம், அதன் குறுக்கே ஒரு செவ்வகம். கோடுகள் சந்திக்கும் 23 புள்ளிகளில் மட்டுமே காய்கள் இருக்கும்; கோடுகளின் வழியே மட்டுமே நகரும். மிக மேலே உள்ள உச்சிப் புள்ளியைத் தொடுங்கள்.',
      hi: 'बोर्ड एक त्रिभुज है जिसे एक आयत काटता है। गोटियाँ सिर्फ़ उन 23 बिंदुओं पर रहती हैं जहाँ रेखाएँ मिलती हैं, और रेखाओं पर ही चलती हैं। सबसे ऊपर वाला शिखर बिंदु छुएँ।',
    },
    setup: () => position([], [], { goatsToPlace: 15 }),
    highlight: Array.from({ length: 23 }, (_, i) => i),
    practice: { prompt: { en: 'Tap the apex', ta: 'உச்சியைத் தொடுங்கள்', hi: 'शिखर छुएँ' }, tap: 0 },
  },
  {
    title: { en: 'The three tigers', ta: 'மூன்று புலிகள்', hi: 'तीन बाघ' },
    body: {
      en: 'The tigers begin on the apex and the two points just below it. They are powerful: they move first along lines and are the only pieces that can capture.',
      ta: 'புலிகள் உச்சியிலும் அதன் கீழே உள்ள இரண்டு புள்ளிகளிலும் தொடங்கும். அவை வலிமையானவை: பிடிக்கக்கூடிய காய்கள் அவை மட்டுமே.',
      hi: 'बाघ शिखर और उसके ठीक नीचे के दो बिंदुओं से शुरू करते हैं। वे ताक़तवर हैं: केवल वही पकड़ सकते हैं।',
    },
    setup: start,
    highlight: [0, 3, 4],
  },
  {
    title: { en: 'The fifteen goats', ta: 'பதினைந்து ஆடுகள்', hi: 'पंद्रह बकरियाँ' },
    body: {
      en: 'Goats start off the board, waiting in hand. Alone a goat is helpless, but together they form walls the tigers cannot cross. Losing goats weakens the wall.',
      ta: 'ஆடுகள் பலகைக்கு வெளியே கையில் காத்திருக்கும். தனியாக ஓர் ஆடு பலவீனம்; ஒன்றுசேர்ந்தால் புலிகள் கடக்க முடியாத சுவராகும். ஆடுகளை இழந்தால் சுவர் தளரும்.',
      hi: 'बकरियाँ बोर्ड के बाहर हाथ में इंतज़ार करती हैं। अकेली बकरी असहाय है, पर साथ मिलकर वे ऐसी दीवार बनाती हैं जिसे बाघ पार नहीं कर सकते।',
    },
    setup: start,
  },
  {
    title: { en: 'Placing goats', ta: 'ஆடுகளை வைத்தல்', hi: 'बकरियाँ रखना' },
    body: {
      en: 'Goats move first. On each turn the goat player places one goat on any empty point. Goats cannot move until all 15 are on the board.',
      ta: 'ஆடுகள் முதலில் ஆடும். ஒவ்வொரு முறையும் ஓர் ஆட்டை ஏதேனும் காலியான புள்ளியில் வைக்க வேண்டும். 15 ஆடுகளும் வைக்கப்படும் வரை ஆடுகள் நகர முடியாது.',
      hi: 'बकरियाँ पहले चलती हैं। हर बारी में एक बकरी किसी खाली बिंदु पर रखी जाती है। सभी 15 रखे जाने तक बकरियाँ चल नहीं सकतीं।',
    },
    setup: start,
    practice: {
      prompt: { en: 'Place a goat on any empty point', ta: 'காலியான ஏதேனும் புள்ளியில் ஓர் ஆட்டை வையுங்கள்', hi: 'किसी खाली बिंदु पर बकरी रखें' },
      check: (_c, _b, m) => m.kind === 'place',
    },
  },
  {
    title: { en: 'How tigers move', ta: 'புலிகள் எப்படி நகரும்', hi: 'बाघ कैसे चलते हैं' },
    body: {
      en: 'A tiger moves one step along any line to the next empty point. Select the tiger, then tap one of the glowing points.',
      ta: 'புலி எந்தக் கோட்டின் வழியேயும் அடுத்த காலியான புள்ளிக்கு ஒரு படி நகரும். புலியைத் தேர்ந்து, ஒளிரும் புள்ளியைத் தொடுங்கள்.',
      hi: 'बाघ किसी भी रेखा पर अगले खाली बिंदु तक एक कदम चलता है। बाघ चुनें, फिर चमकते बिंदु को छुएँ।',
    },
    setup: () => position([9], [19, 22], { turn: 'tiger', goatsToPlace: 0 }),
    highlight: [9],
    practice: {
      prompt: { en: 'Move the tiger one step', ta: 'புலியை ஒரு படி நகர்த்துங்கள்', hi: 'बाघ को एक कदम चलाएँ' },
      check: (_c, _b, m) => m.kind === 'step',
    },
  },
  {
    title: { en: 'How tigers capture', ta: 'புலிகள் எப்படிப் பிடிக்கும்', hi: 'बाघ कैसे पकड़ते हैं' },
    body: {
      en: 'If a goat stands next to a tiger and the point straight behind it on the same line is empty, the tiger can jump over and capture it. The goat leaves the board.',
      ta: 'புலிக்கு அருகில் ஓர் ஆடு நின்று, அதே கோட்டில் அதன் பின்னால் உள்ள புள்ளி காலியாக இருந்தால், புலி தாவி அதைப் பிடிக்கலாம். அந்த ஆடு பலகையிலிருந்து நீக்கப்படும்.',
      hi: 'अगर बाघ के पास बकरी हो और उसी रेखा पर उसके ठीक पीछे का बिंदु खाली हो, तो बाघ कूदकर उसे पकड़ सकता है। बकरी बोर्ड से हट जाती है।',
    },
    setup: () => position([3], [9, 8, 19], { turn: 'tiger', goatsToPlace: 0 }),
    highlight: [3, 9, 15],
    practice: {
      prompt: { en: 'Capture the goat below the tiger', ta: 'புலிக்குக் கீழே உள்ள ஆட்டைப் பிடியுங்கள்', hi: 'बाघ के नीचे वाली बकरी पकड़ें' },
      check: (_c, _b, m) => m.kind === 'jump' && m.over === 9,
      fail: { en: 'That was a step. Jump over the goat instead.', ta: 'அது ஒரு படி நகர்வு. ஆட்டைத் தாண்டுங்கள்.', hi: 'यह सिर्फ़ कदम था। बकरी के ऊपर से कूदें।' },
    },
  },
  {
    title: { en: 'How goats trap tigers', ta: 'ஆடுகள் புலிகளை எப்படி முடக்கும்', hi: 'बकरियाँ बाघों को कैसे घेरती हैं' },
    body: {
      en: 'A tiger is trapped when every neighbouring point is filled and it has no jump. This tiger has one escape left. Move the goat on the far right into the gap to close the trap.',
      ta: 'அருகிலுள்ள எல்லாப் புள்ளிகளும் நிரம்பி, தாவவும் வழியில்லாவிட்டால் புலி முடங்கும். இந்தப் புலிக்கு ஒரே ஒரு வழி மட்டும் உள்ளது. வலது ஓரத்து ஆட்டை அந்த இடைவெளிக்கு நகர்த்தி வலையை மூடுங்கள்.',
      hi: 'जब बाघ के सारे पड़ोसी बिंदु भरे हों और कूदने का रास्ता न हो, तो वह घिर जाता है। इस बाघ के पास एक ही रास्ता बचा है। सबसे दाईं बकरी को उस जगह ले जाकर फंदा बंद करें।',
    },
    setup: () => {
      const ctx = makeCtx({ ...TRADITIONAL, tigerCount: 1, tigerStart: [0], goatCount: 8 });
      const p = position([0], [2, 3, 4, 8, 9, 10, 11, 6], { turn: 'goat', goatsToPlace: 0 });
      return { ctx, state: p.state };
    },
    highlight: [5],
    practice: {
      prompt: { en: 'Close the last gap', ta: 'கடைசி இடைவெளியை மூடுங்கள்', hi: 'आख़िरी रास्ता बंद करें' },
      check: (_c, _b, _m, a) => a.status === 'goat',
      fail: { en: 'The tiger can still escape through the open point.', ta: 'திறந்த புள்ளி வழியே புலி இன்னும் தப்பலாம்.', hi: 'बाघ अब भी खुले बिंदु से निकल सकता है।' },
    },
  },
  {
    title: { en: 'Winning the game', ta: 'வெற்றி பெறுவது எப்படி', hi: 'खेल कैसे जीतें' },
    body: {
      en: 'Goats win when all three tigers are trapped at once. Tigers win after capturing 5 goats, because the rest are too few to build a full wall. If the same position repeats three times, or many moves pass with no capture, the game is a draw.',
      ta: 'மூன்று புலிகளும் ஒரே நேரத்தில் முடங்கினால் ஆடுகள் வெற்றி. 5 ஆடுகளைப் பிடித்தால் புலிகள் வெற்றி, ஏனெனில் மீதமுள்ளவை முழுச் சுவர் கட்டப் போதாது. அதே நிலை மூன்று முறை வந்தாலோ, நீண்ட நேரம் பிடிப்பே இல்லாவிட்டாலோ ஆட்டம் சமநிலை.',
      hi: 'तीनों बाघ एक साथ घिर जाएँ तो बकरियाँ जीतती हैं। 5 बकरियाँ पकड़ लें तो बाघ जीतते हैं, क्योंकि बाकी पूरी दीवार नहीं बना पातीं। एक ही स्थिति तीन बार आए या बहुत देर कोई पकड़ न हो, तो खेल बराबर।',
    },
    setup: () => position([0, 19, 22], [2, 3, 4, 5, 8, 9, 10, 11, 14, 20, 21, 17, 13, 18], { turn: 'tiger', goatsToPlace: 0 }),
    highlight: [0, 19, 22],
  },
  {
    title: { en: 'Advanced strategy', ta: 'மேம்பட்ட உத்திகள்', hi: 'उन्नत रणनीति' },
    body: {
      en: 'Goats: never leave a goat with an empty point behind it in line with a tiger. Fill edges and the bottom first, keep goats touching, and advance as a wall. Tigers: stay spread out, keep the centre, and threaten two goats at once so one must fall. Try it: place a goat where no tiger can capture it.',
      ta: 'ஆடுகள்: புலிக்கு நேர்கோட்டில், பின்னால் காலியான புள்ளி உள்ள இடத்தில் ஆட்டை விடாதீர்கள். ஓரங்களையும் கீழ்ப்பகுதியையும் முதலில் நிரப்பி, ஒன்றோடொன்று ஒட்டியபடி சுவராக முன்னேறுங்கள். புலிகள்: பரவி நில்லுங்கள், நடுவைப் பிடியுங்கள், ஒரே நேரத்தில் இரண்டு ஆடுகளை அச்சுறுத்துங்கள். இப்போது முயலுங்கள்: எந்தப் புலியும் பிடிக்க முடியாத இடத்தில் ஓர் ஆட்டை வையுங்கள்.',
      hi: 'बकरियाँ: बाघ की सीध में ऐसी बकरी न छोड़ें जिसके पीछे खाली बिंदु हो। पहले किनारे और नीचे भरें, बकरियों को सटाकर दीवार की तरह बढ़ें। बाघ: फैले रहें, बीच पर कब्ज़ा रखें, और एक साथ दो बकरियों को धमकाएँ। आज़माएँ: ऐसी जगह बकरी रखें जहाँ कोई बाघ उसे पकड़ न सके।',
    },
    setup: start,
    practice: {
      prompt: { en: 'Place a goat safely', ta: 'ஆட்டைப் பாதுகாப்பாக வையுங்கள்', hi: 'बकरी सुरक्षित रखें' },
      check: (c, _b, _m, a) => !legalMoves(c, a).some((x) => x.kind === 'jump'),
      fail: { en: 'A tiger could jump that goat. Look for a point with no empty space behind it.', ta: 'அந்த ஆட்டைப் புலி தாண்டலாம். பின்னால் காலி இடம் இல்லாத புள்ளியைத் தேடுங்கள்.', hi: 'बाघ उस बकरी को कूदकर पकड़ सकता है। ऐसा बिंदु खोजें जिसके पीछे जगह खाली न हो।' },
    },
  },
];

export function TutorialList({ onOpen }: { onOpen: (i: number) => void }) {
  const { t, lang } = useT();
  const done = useStore((d) => d.progress.tutorial);
  return (
    <div className="list">
      {LESSONS.map((l, i) => (
        <button key={i} className="list-item" onClick={() => onOpen(i)}>
          <span className={`num ${done.includes(i) ? 'done' : ''}`}>{done.includes(i) ? '✓' : i + 1}</span>
          <span className="grow">
            <span className="li-title">{l.title[lang]}</span>
            <span className="li-sub">
              {t('lesson')} {i + 1}
              {l.practice ? ` · ${t('practice')}` : ''}
            </span>
          </span>
          <span className="chev">›</span>
        </button>
      ))}
    </div>
  );
}

export function LessonView({ index, onNext, onDone }: { index: number; onNext: (i: number) => void; onDone: () => void }) {
  const { t, lang } = useT();
  const settings = useStore((d) => d.settings);
  const lesson = LESSONS[index];
  const initial = useMemo(() => lesson.setup(), [index]); // eslint-disable-line react-hooks/exhaustive-deps
  const [state, setState] = useState(initial.state);
  const [selected, setSelected] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [passed, setPassed] = useState(!lesson.practice);
  const ctx = initial.ctx;

  const legal = useMemo(() => legalMoves(ctx, state), [ctx, state]);
  const { pieces, ghost } = useMemo(() => trackPieces(ctx, initial.state, state.history), [ctx, initial.state, state.history]);
  const interactive = !!lesson.practice && !passed;
  const movable = useMemo(() => new Set(interactive ? legal.flatMap((m) => (m.kind === 'step' || m.kind === 'jump' ? [m.from] : [])) : []), [legal, interactive]);
  const targets: Target[] = useMemo(() => {
    if (!interactive || lesson.practice?.tap !== undefined) return [];
    if (selected !== null)
      return legal.flatMap((m) => ((m.kind === 'step' || m.kind === 'jump') && m.from === selected ? [{ to: m.to, kind: m.kind }] : []));
    return legal.flatMap((m) => (m.kind === 'place' ? [{ to: m.to, kind: 'place' as const }] : []));
  }, [legal, selected, interactive]); // eslint-disable-line react-hooks/exhaustive-deps

  const succeed = () => {
    fx('win');
    setPassed(true);
    setFeedback({ ok: true, text: t('correct') });
    completeLesson(index);
  };
  const fail = (msg?: string) => {
    fx('invalid');
    setFeedback({ ok: false, text: msg ?? t('tryAgain') });
    setTimeout(() => {
      setState(initial.state);
      setSelected(null);
    }, 1100);
  };

  const onPoint = (i: number) => {
    const pr = lesson.practice;
    if (!pr || passed) return;
    if (pr.tap !== undefined) return i === pr.tap ? succeed() : fail();
    if (selected !== null) {
      const m = legal.find((x) => (x.kind === 'step' || x.kind === 'jump') && x.from === selected && x.to === i);
      if (m) return tryMove(m);
    }
    if (movable.has(i)) {
      fx('select');
      setSelected(i);
      return;
    }
    const place = legal.find((x) => x.kind === 'place' && x.to === i);
    if (place) return tryMove(place);
    fx('invalid');
  };

  const tryMove = (m: Move) => {
    const after = applyMove(ctx, state, m);
    setState(after);
    setSelected(null);
    if (m.kind === 'jump') fx('capture');
    else fx('place');
    if (lesson.practice!.check!(ctx, state, m, after)) succeed();
    else fail(lesson.practice!.fail?.[lang]);
  };

  const finishLesson = () => {
    if (!lesson.practice) completeLesson(index);
    if (index + 1 < LESSONS.length) onNext(index + 1);
    else onDone();
  };

  return (
    <div className="lesson">
      <div className="lesson-progress">
        {LESSONS.map((_, i) => (
          <span key={i} className={i <= index ? 'on' : ''} />
        ))}
      </div>
      <h2>{lesson.title[lang]}</h2>
      <p className="lesson-body">{lesson.body[lang]}</p>
      <div className="board-wrap small">
        <Board
          ctx={ctx}
          theme={themeById(settings.theme)}
          pieces={pieces}
          ghost={ghost}
          selected={selected}
          targets={targets}
          movable={movable}
          lastMove={state.history[state.history.length - 1] ?? null}
          hint={null}
          highlight={passed ? [] : lesson.highlight}
          interactive={interactive}
          reducedMotion={settings.reducedMotion}
          onPoint={onPoint}
          labelFor={(i) => `${i}`}
        />
      </div>
      {lesson.practice && !passed && <p className="gold-text center">👉 {lesson.practice.prompt[lang]}</p>}
      {feedback && <p className={`feedback ${feedback.ok ? 'ok' : 'bad'}`}>{feedback.text}</p>}
      <button className="btn gold big" disabled={!passed} onClick={finishLesson}>
        {index + 1 < LESSONS.length ? t('next') : t('finish')}
      </button>
    </div>
  );
}
