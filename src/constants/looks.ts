import { applyCaptionStyleToProjectStyle } from '../utils/captionStyleSchema';
import type { CaptionLine, CaptionLook, Project, ProjectStyle } from '../types/capify';

export const CAPTION_LOOKS: CaptionLook[] = [
  { id: 'lime-star-pop', name: 'Lime Star Pop', category: 'Trending', text: '#ffffff', active: '#c8f53b', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#000000', glow: 'rgba(200,245,59,0.55)', anim: 'pop', tilt: 0 },
  { id: 'premium-glow', name: 'Premium Glow', category: 'Glow', text: '#ffffff', active: '#ffffff', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#000000', glow: 'rgba(255,255,255,0.75)', anim: 'glow', tilt: 0 },
  { id: 'sliding-violet-box', name: 'Sliding Violet Box', category: 'Bold', text: '#ffffff', active: '#ffffff', bg: '#7c3aed', pill: true, stroke: 'none', glow: 'rgba(124,58,237,0.5)', anim: 'slide', tilt: 0 },
  { id: 'cyan-rise', name: 'Cyan Rise', category: 'Trending', text: '#ffffff', active: '#00d4ff', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#000000', glow: 'rgba(0,212,255,0.82)', anim: 'rise', tilt: 0 },
  { id: 'impact-slam', name: 'Impact Slam', category: 'Bold', text: '#ffffff', active: '#facc15', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#000000', glow: 'rgba(0,0,0,0.8)', anim: 'slam', tilt: -2 },
  { id: 'ember-wipe', name: 'Ember Wipe', category: 'Trending', text: '#fde68a', active: '#f97316', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#431407', glow: 'rgba(249,115,22,0.65)', anim: 'pop', tilt: 0 },
  { id: 'tilted-sticker', name: 'Tilted Sticker', category: 'Bold', text: '#111111', active: '#111111', bg: '#c8f53b', pill: true, stroke: 'none', glow: 'rgba(0,0,0,0.4)', anim: 'pop', tilt: -4 },
  { id: 'glow-stack', name: 'Glow Stack', category: 'Glow', text: '#d4d4d8', active: '#c8f53b', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#000000', glow: 'rgba(200,245,59,0.8)', anim: 'glow', tilt: 0 },
  { id: 'gradient-type-box', name: 'Gradient Type Box', category: 'Motion', text: '#ffffff', active: '#ffffff', bg: '#ec4899', pill: true, stroke: 'none', glow: 'rgba(236,72,153,0.5)', anim: 'slide', tilt: 0 },
  { id: 'lime-burst', name: 'Lime Burst', category: 'Trending', text: '#ffffff', active: '#c8f53b', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#000000', glow: 'rgba(200,245,59,0.7)', anim: 'slam', tilt: 0 },
  { id: 'lime-blue-box', name: 'Lime Blue Box', category: 'Bold', text: '#ffffff', active: '#c8f53b', bg: '#2563eb', pill: true, stroke: 'none', glow: 'rgba(37,99,235,0.5)', anim: 'pop', tilt: 0 },
  { id: 'ruby-tilt', name: 'Ruby Tilt', category: 'Bold', text: '#ffffff', active: '#fb7185', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#4c0519', glow: 'rgba(244,63,94,0.6)', anim: 'pop', tilt: 3 },
  { id: 'one-word-zoom', name: 'One Word Zoom', category: 'Motion', text: '#ffffff', active: '#c8f53b', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#000000', glow: 'rgba(200,245,59,0.5)', anim: 'slam', tilt: 0 },
  { id: 'ocean-lift', name: 'Ocean Lift', category: 'Clean', text: '#f8fafc', active: '#38bdf8', bg: 'rgba(15,23,42,0.75)', pill: true, stroke: 'none', glow: 'rgba(56,189,248,0.35)', anim: 'rise', tilt: 0 },
  { id: 'hot-letter-type', name: 'Hot Letter Type', category: 'Motion', text: '#ffffff', active: '#ef4444', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#000000', glow: 'rgba(239,68,68,0.6)', anim: 'pop', tilt: 0 },
  { id: 'gold-glow', name: 'Gold Glow', category: 'Cinematic', text: '#fef3c7', active: '#fbbf24', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#451a03', glow: 'rgba(251,191,36,0.75)', anim: 'glow', tilt: 0 },
  { id: 'overlay-shine', name: 'Overlay Shine', category: 'Cinematic', text: '#e4e4e7', active: '#ffffff', bg: 'rgba(0,0,0,0.45)', pill: true, stroke: 'none', glow: 'rgba(255,255,255,0.4)', anim: 'rise', tilt: 0 },
  { id: 'chrome-shine', name: 'Chrome Shine', category: 'Cinematic', text: '#cbd5e1', active: '#f8fafc', bg: 'rgba(0,0,0,0)', pill: false, stroke: '#0f172a', glow: 'rgba(255,255,255,0.7)', anim: 'glow', tilt: 0 },
  { id: 'peach-word-pill', name: 'Peach Word Pill', category: 'Social', text: '#18181b', active: '#000000', bg: '#fdba74', pill: true, stroke: 'none', glow: 'rgba(253,186,116,0.45)', anim: 'pop', tilt: 0 },
  { id: 'yellow-highlighter', name: 'Yellow Highlighter', category: 'Social', text: '#ffffff', active: '#000000', bg: '#fde047', pill: true, stroke: '#000000', glow: 'rgba(253,224,71,0.4)', anim: 'slide', tilt: 0 },
];

export const SAMPLE_LINES: CaptionLine[] = [
  {
    id: 'l1',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'ආයුබෝවන්', start: 0.2, end: 0.9 },
      { text: 'ඔයාලට!', start: 0.9, end: 1.6 },
    ],
  },
  {
    id: 'l2',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'අද', start: 1.8, end: 2.2 },
      { text: 'අපි', start: 2.2, end: 2.6 },
      { text: 'අලුත්', start: 2.6, end: 3.1 },
      { text: 'recipe', start: 3.1, end: 3.7 },
      { text: 'එකක්', start: 3.7, end: 4.1 },
      { text: 'හදමු.', start: 4.1, end: 4.8 },
    ],
  },
  {
    id: 'l3',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'ගෙදර', start: 5.0, end: 5.5 },
      { text: 'තියෙන', start: 5.5, end: 6.0 },
      { text: 'දේවල්', start: 6.0, end: 6.5 },
      { text: 'විතරයි.', start: 6.5, end: 7.2 },
    ],
  },
  {
    id: 'l4',
    behindPerson: true,
    muted: false,
    words: [
      { text: 'එහෙනම්', start: 7.4, end: 8.1 },
      { text: 'බලමු', start: 8.1, end: 8.7 },
      { text: 'කොහොමද', start: 8.7, end: 9.4 },
      { text: 'හදන්නේ', start: 9.4, end: 10.1 },
      { text: 'කියලා.', start: 10.1, end: 10.8 },
    ],
  },
  {
    id: 'l5',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'මුලින්ම', start: 11.2, end: 11.9 },
      { text: 'pan', start: 11.9, end: 12.3 },
      { text: 'එක', start: 12.3, end: 12.7 },
      { text: 'රත්', start: 12.7, end: 13.1 },
      { text: 'කරගන්න.', start: 13.1, end: 13.9 },
    ],
  },
  {
    id: 'l6',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'ඊටපස්සේ', start: 14.3, end: 15.1 },
      { text: 'coconut', start: 15.1, end: 15.7 },
      { text: 'oil', start: 15.7, end: 16.1 },
      { text: 'ටිකක්', start: 16.1, end: 16.6 },
      { text: 'දාන්න.', start: 16.6, end: 17.3 },
    ],
  },
  {
    id: 'l7',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'සුවඳ', start: 17.8, end: 18.4 },
      { text: 'එනකන්', start: 18.4, end: 19.1 },
      { text: 'හොඳට', start: 19.1, end: 19.7 },
      { text: 'mix', start: 19.7, end: 20.1 },
      { text: 'කරන්න.', start: 20.1, end: 20.9 },
    ],
  },
  {
    id: 'l8',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'නියමයි!', start: 21.4, end: 22.2 },
      { text: 'දැන්', start: 22.2, end: 22.7 },
      { text: 'ලස්සනට', start: 22.7, end: 23.4 },
      { text: 'serve', start: 23.4, end: 23.9 },
      { text: 'කරමු.', start: 23.9, end: 24.8 },
    ],
  },
  {
    id: 'l9',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'Subscribe', start: 25.2, end: 26.0 },
      { text: 'කරන්න', start: 26.0, end: 26.7 },
      { text: 'අමතක', start: 26.7, end: 27.3 },
      { text: 'කරන්න', start: 27.3, end: 27.7 },
      { text: 'එපා!', start: 27.7, end: 28.1 },
    ],
  },
];

export const LEADERBOARD_DATA = [
  { rank: 1, name: 'Kavindu Perera', handle: '@kavinducooks', videos: 48, hours: 21.4 },
  { rank: 2, name: 'Dilani Silva', handle: '@dilanivlogs', videos: 39, hours: 18.2 },
  { rank: 3, name: 'Tharindu Jayawardena', handle: '@tharindutech', videos: 34, hours: 15.8 },
  { rank: 4, name: 'Nethmi Fernando', handle: '@nethmistyle', videos: 27, hours: 12.1 },
  { rank: 5, name: 'Shehan Bandara', handle: '@shehanreels', videos: 22, hours: 9.6 },
];

export const FAQ_DATA = [
  {
    q: 'How does real-time Sinhala audio transcription work?',
    a: 'Open Live Transcribe, tap Start Microphone, and speak naturally in Sinhala or mixed Sinhala and English. Capify streams your mic audio over a real-time connection and writes Unicode Sinhala words as you speak—on both desktop and mobile browsers.',
  },
  {
    q: 'Does it work on iPhone, Android, and Desktop browsers?',
    a: 'Yes. Capify automatically resamples microphone audio from your device sample rate to 16kHz PCM so Gemini Live transcription works on iOS Safari, Android Chrome, and Desktop browsers. Android and Desktop Chrome also support local browser speech recognition.',
  },
  {
    q: 'Can I upload a recorded video or audio file?',
    a: 'Yes. Drop in any MP4, MOV, WebM, MP3, WAV, or M4A file. Capify transcribes the Sinhala and English dialogue into word-timed caption lines that you can style, edit with Singlish typing, and export.',
  },
  {
    q: 'Can I download Sinhala subtitles (SRT/VTT) for CapCut or YouTube?',
    a: 'Yes. Export Unicode SRT, legacy FM-Abhaya SRT for older CapCut setups, WebVTT (.vtt), or plain text (.txt) with global time-offset adjustment, or burn captions directly into video up to 4K.',
  },
  {
    q: 'Which languages does it handle?',
    a: 'Sinhala, English, and both mixed in the same sentence, the way people really talk. In Studio mode you can also add a translated English or Sinhala caption layer.',
  },
];

export const DEFAULT_STYLE: ProjectStyle = {
  fontFamily: 'Noto Sans Sinhala',
  latinFontFamily: 'Montserrat',
  fontSize: 34,
  fontSizePercent: 100,
  lineHeight: 1.35,
  letterSpacing: 0,
  fontWeight: 'bold',
  wordSpacing: 10,
  verticalPos: 70,
  horizontalPos: 50,
  positionAnchor: 'bottom-center',
  rotateDeg: 0,
  opacity: 100,
  behindPersonSoftness: 35,
  textColor: '#ffffff',
  textColorMode: 'solid',
  textGradientTop: '#fff7d6',
  textGradientBottom: '#d4d4d8',
  bigWordColor: '#c8f53b',
  bigWordColorMode: 'colour',
  activeColor: '#c8f53b',
  highlightMode: 'colour',
  bgColor: '#7c3aed',
  bgEnabled: false,
  bgRadius: 12,
  glowEnabled: true,
  glowIntensity: 18,
  strokeWidth: 4,
  outlineColor: '#000000',
  shadowMode: 'drop',
  shadowColor: '#000000',
  shadowOpacity: 88,
  shadowSoftness: 100,
  wordsAppear: 'whole',
  comesIn: 'fade',
  bigWordFrequency: 'some',
  bigWordComesIn: 'from-line',
  bigWordPosition: 'low',
  lineLengthMode: 'balanced',
  exactWordsPerLine: 'auto',
  removeFillerWords: false,
  behindPerson: false,
  wordTiming: true,
  customText: '',
  customTextPos: 14,
  soundFx: 'none',
  musicTrack: 'none',
};

export const DEFAULT_SAMPLE_PROJECT_NAME = 'Sinhala Recipe Sample';

export function createDefaultProject(
  name = DEFAULT_SAMPLE_PROJECT_NAME,
  lines?: CaptionLine[]
): Project {
  const clonedLines: CaptionLine[] = JSON.parse(JSON.stringify(lines ?? SAMPLE_LINES));
  return {
    id: `proj_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    name,
    updatedAt: new Date().toISOString(),
    lookId: 'lime-star-pop',
    aspectRatio: '9:16',
    style: { ...DEFAULT_STYLE },
    lines: clonedLines,
    layers: [
      {
        id: 'layer_1',
        name: 'Primary Sinhala',
        offsetY: 0,
        visible: true,
        lines: clonedLines,
      },
    ],
    videoEffects: [],
    lineOverrides: {},
    wordOverrides: {},
    savedCustomLooks: [],
    trackPrefs: {
      videoVisible: true,
      soundFxMuted: false,
      soundMuted: false,
      musicMuted: false,
    },
  };
}

export function applyLookToProjectStyle(
  look: CaptionLook,
  currentStyle: ProjectStyle
): ProjectStyle {
  if (look.customStyle) {
    return applyCaptionStyleToProjectStyle(look.customStyle, {
      ...DEFAULT_STYLE,
      ...currentStyle,
    });
  }

  const resetCustomOverrides: Partial<ProjectStyle> = {
    textCase: 'normal',
    numericFontWeight: undefined,
    glowColor: undefined,
    shadowOffsetX: 0,
    shadowOffsetY: 3,
    shadowBlur: undefined,
    bgPaddingX: 10,
    bgPaddingY: 6,
    bgOpacity: 100,
    maxWidthPercent: 84,
    styleAnimation: undefined,
    activeWordScale: undefined,
  };

  if (look.id === 'cyan-rise') {
    return {
      ...DEFAULT_STYLE,
      ...currentStyle,
      ...resetCustomOverrides,
      textColor: '#ffffff',
      textColorMode: 'solid',
      activeColor: '#00d4ff',
      bigWordColor: '#00d4ff',
      bigWordColorMode: 'colour',
      bgColor: '#7c3aed',
      bgEnabled: false,
      highlightMode: 'colour',
      glowEnabled: true,
      glowIntensity: 24,
      strokeWidth: 4,
      outlineColor: '#000000',
      shadowMode: 'drop',
      shadowColor: '#000000',
      shadowOpacity: 92,
      shadowSoftness: 85,
      wordTiming: true,
      cyanRiseScalePercent: currentStyle.cyanRiseScalePercent ?? 122,
      cyanRiseIntensity: currentStyle.cyanRiseIntensity ?? 80,
      cyanRiseDurationMs: currentStyle.cyanRiseDurationMs ?? 360,
      cyanRiseOffsetPx: currentStyle.cyanRiseOffsetPx ?? 18,
      cyanRiseSensitivity: currentStyle.cyanRiseSensitivity ?? 'balanced',
    };
  }

  const hasVisibleBg =
    Boolean(look.bg) && look.bg !== 'rgba(0,0,0,0)' && look.bg !== 'transparent';

  return {
    ...DEFAULT_STYLE,
    ...currentStyle,
    ...resetCustomOverrides,
    textColor: look.text,
    textColorMode: 'solid',
    activeColor: look.active,
    bigWordColor: look.active,
    bigWordColorMode: 'colour',
    bgColor: look.pill && hasVisibleBg ? look.bg : '#7c3aed',
    bgEnabled: look.pill,
    highlightMode: look.pill ? 'fill' : look.anim === 'glow' ? 'glow' : 'colour',
    glowEnabled: true,
    glowIntensity: DEFAULT_STYLE.glowIntensity,
    strokeWidth: look.stroke === 'none' ? 0 : 4,
    outlineColor: look.stroke === 'none' ? DEFAULT_STYLE.outlineColor : look.stroke,
    shadowOpacity: DEFAULT_STYLE.shadowOpacity,
    shadowSoftness: DEFAULT_STYLE.shadowSoftness,
  };
}

