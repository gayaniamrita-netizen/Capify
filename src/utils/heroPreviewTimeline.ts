import type { CaptionLine, CaptionWord } from '../types/capify';

export const HERO_PREVIEW_DURATION_SEC = 13.5;

export type HeroLookId =
  | 'lime-star-pop'
  | 'gradient-type-box'
  | 'one-word-zoom'
  | 'hot-letter-type'
  | 'peach-word-pill';

export interface HeroLookPreset {
  id: HeroLookId;
  name: string;
  textColor: string;
  activeColor: string;
  pill: boolean;
  pillBg: string;
  glowColor: string;
  strokeColor: string;
  anim: 'pop' | 'slide' | 'slam';
  sparkle: boolean;
  gradientPill?: boolean;
}

export const HERO_LOOK_PRESETS: HeroLookPreset[] = [
  {
    id: 'lime-star-pop',
    name: 'Lime Star Pop',
    textColor: '#ffffff',
    activeColor: '#c8f53b',
    pill: false,
    pillBg: 'transparent',
    glowColor: 'rgba(200,245,59,0.75)',
    strokeColor: '#090a0d',
    anim: 'pop',
    sparkle: true,
  },
  {
    id: 'gradient-type-box',
    name: 'Gradient Type Box',
    textColor: '#ffffff',
    activeColor: '#ffffff',
    pill: true,
    pillBg: '#c026d3',
    glowColor: 'rgba(236,72,153,0.65)',
    strokeColor: 'none',
    anim: 'slide',
    sparkle: false,
    gradientPill: true,
  },
  {
    id: 'one-word-zoom',
    name: 'Electric Blue Zoom',
    textColor: '#e0f2fe',
    activeColor: '#38bdf8',
    pill: false,
    pillBg: 'transparent',
    glowColor: 'rgba(56,189,248,0.85)',
    strokeColor: '#082f49',
    anim: 'slam',
    sparkle: false,
  },
  {
    id: 'hot-letter-type',
    name: 'Hot Letter Type',
    textColor: '#ffffff',
    activeColor: '#ef4444',
    pill: false,
    pillBg: 'transparent',
    glowColor: 'rgba(239,68,68,0.78)',
    strokeColor: '#090a0d',
    anim: 'pop',
    sparkle: false,
  },
  {
    id: 'peach-word-pill',
    name: 'Peach Word Pill',
    textColor: '#ffffff',
    activeColor: '#18181b',
    pill: true,
    pillBg: '#fdba74',
    glowColor: 'rgba(253,186,116,0.55)',
    strokeColor: 'none',
    anim: 'pop',
    sparkle: false,
  },
];

export const HERO_CAPTION_LINES: CaptionLine[] = [
  {
    id: 'hero-l1',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'ආයුබෝවන්', start: 0.4, end: 1.1 },
      { text: 'ඔයාලට', start: 1.15, end: 1.9 },
    ],
  },
  {
    id: 'hero-l2',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'අද', start: 2.1, end: 2.35 },
      { text: 'අපි', start: 2.36, end: 2.62 },
      { text: 'අලුත්', start: 2.63, end: 3.0 },
      { text: 'recipe', start: 3.01, end: 3.43 },
      { text: 'එකක්', start: 3.44, end: 3.76 },
      { text: 'හදමු', start: 3.77, end: 4.35 },
    ],
  },
  {
    id: 'hero-l3',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'ගෙදර', start: 4.5, end: 4.86 },
      { text: 'තියෙන', start: 4.87, end: 5.29 },
      { text: 'දේවල්', start: 5.3, end: 5.76 },
      { text: 'විතරයි', start: 5.77, end: 6.35 },
    ],
  },
  {
    id: 'hero-l4',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'එහෙනම්', start: 6.5, end: 7.15 },
      { text: 'බලමු', start: 7.16, end: 7.75 },
      { text: 'කොහොමද', start: 7.76, end: 8.35 },
      { text: 'හදන්නේ', start: 8.36, end: 9.05 },
    ],
  },
  {
    id: 'hero-l5',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'මුලින්ම', start: 9.1, end: 9.45 },
      { text: 'ලූනු', start: 9.46, end: 9.72 },
      { text: 'ටිකක්', start: 9.73, end: 9.89 },
      { text: 'කපාගමු', start: 9.9, end: 10.45 },
    ],
  },
  {
    id: 'hero-l6',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'ඊට', start: 10.65, end: 11.0 },
      { text: 'පස්සේ', start: 11.04, end: 11.45 },
      { text: 'pan', start: 11.46, end: 11.75 },
      { text: 'එක', start: 11.76, end: 11.97 },
      { text: 'රත්', start: 11.98, end: 12.25 },
      { text: 'කරගන්න', start: 12.26, end: 13.35 },
    ],
  },
];

export const HERO_STRIP_WORDS: CaptionWord[] = HERO_CAPTION_LINES[1].words;

export interface HeroPreviewState {
  timeSec: number;
  activeLine: CaptionLine;
  visibleWords: CaptionWord[];
  activeWord: CaptionWord;
  activeWordIndex: number;
  wordProgress: number;
  stripActiveWordText: string | null;
}

export function formatHeroRangeTime(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const hundredths = Math.round((rem - whole) * 100)
    .toString()
    .padStart(2, '0');
  return `${mins}:${whole.toString().padStart(2, '0')}.${hundredths}`;
}

export function formatHeroClock(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

export function getHeroPreviewState(rawTimeSec: number): HeroPreviewState {
  const t =
    ((rawTimeSec % HERO_PREVIEW_DURATION_SEC) + HERO_PREVIEW_DURATION_SEC) %
    HERO_PREVIEW_DURATION_SEC;

  let activeLine = HERO_CAPTION_LINES[0];
  for (let i = HERO_CAPTION_LINES.length - 1; i >= 0; i--) {
    const firstWordStart = HERO_CAPTION_LINES[i].words[0].start;
    if (t >= firstWordStart - 0.15) {
      activeLine = HERO_CAPTION_LINES[i];
      break;
    }
  }

  let activeWordIndex = 0;
  for (let i = activeLine.words.length - 1; i >= 0; i--) {
    if (t >= activeLine.words[i].start) {
      activeWordIndex = i;
      break;
    }
  }

  const activeWord = activeLine.words[activeWordIndex] || activeLine.words[0];
  const visibleWords = activeLine.words.filter((_, idx) => idx <= activeWordIndex);

  const dur = Math.max(0.15, activeWord.end - activeWord.start);
  const wordProgress = Math.max(0, Math.min(1, (t - activeWord.start) / dur));

  const isLine2 = activeLine.id === 'hero-l2';
  const stripActiveWordText = isLine2 ? activeWord.text : null;

  return {
    timeSec: t,
    activeLine,
    visibleWords,
    activeWord,
    activeWordIndex,
    wordProgress,
    stripActiveWordText,
  };
}
