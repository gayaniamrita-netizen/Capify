import {
  normalizeSinhalaText,
  normalizeSinhalaWordTokens,
} from '../../shared/sinhalaNormalizer';
import {
  distributeWeightedWordTimes,
  estimateSpokenWordWeight,
} from '../../shared/timingNormalize';
import type { CaptionLine } from '../types/capify';

export const SINGLISH_DICT: Record<string, string[]> = {
  ayubowan: ['ආයුබෝවන්', 'ආයුබොවන්', 'ආයුබෝවන්!'],
  oyala: ['ඔයාලා', 'ඔයාල', 'ඔයාලට'],
  oyalata: ['ඔයාලට', 'ඔයාලාට', 'ඔයාලට!'],
  niyamai: ['නියමයි', 'නියමෛ', 'ණියමෛ'],
  kohomada: ['කොහොමද', 'කොහොමද?', 'කොහොමඳ'],
  gedara: ['ගෙදර', 'ගෙදරට', 'ගෙදරින්'],
  aluth: ['අලුත්', 'අළුත්', 'අලුත්ම'],
  hadamu: ['හදමු', 'හදමුද', 'හදන්න'],
  ada: ['අද', 'අදත්', 'අදට'],
  api: ['අපි', 'අපිත්', 'අපිට'],
  ekak: ['එකක්', 'එකක්ම', 'එක'],
  eka: ['එක', 'ඒක', 'එකට'],
  thiyena: ['තියෙන', 'තියන', 'තියෙනවා'],
  dewal: ['දේවල්', 'දෙවල්', 'දේ'],
  witharai: ['විතරයි', 'විතරෛ', 'විතරක්'],
  ehenam: ['එහෙනම්', 'එහෙනං', 'එහෙමනම්'],
  balamu: ['බලමු', 'බලමුද', 'බලන්න'],
  kiyala: ['කියලා', 'කියල', 'කියලාද'],
  hodai: ['හොඳයි', 'හොදයි', 'හොඳෛ'],
  hondai: ['හොඳයි', 'හොදයි'],
  lassanai: ['ලස්සනයි', 'ලස්සන', 'ලස්සනට'],
  tikak: ['ටිකක්', 'ටිකක්ම', 'ටික'],
  danna: ['දාන්න', 'දන්න', 'දැන්න'],
  karanna: ['කරන්න', 'කරන්නේ', 'කරමු'],
  karamu: ['කරමු', 'කරමුද', 'කරන්න'],
  epa: ['එපා', 'එපා!', 'එපාද'],
  dan: ['දැන්', 'දන්', 'දැන්ම'],
  suwanda: ['සුවඳ', 'සුවද', 'සුවඳයි'],
  mulimma: ['මුලින්ම', 'මුලින්', 'මුළින්ම'],
  mulinma: ['මුලින්ම', 'මුලින්', 'මුළින්ම'],
  sira: ['සිරා', 'සිරාවට', 'සිරාම'],
  patta: ['පට්ට', 'පට්ටම', 'පට්ටයි'],
  machan: ['මචන්', 'මචං', 'මචෝ'],
  ow: ['ඔව්', 'ඔව්!', 'ඔව්නේ'],
  na: ['නෑ', 'නැහැ', 'නා'],
  naha: ['නැහැ', 'නෑ', 'නැත'],
  subha: ['සුභ', 'සුබ'],
  dawasa: ['දවස', 'දවසක්'],
  obata: ['ඔබට', 'ඔබටත්'],
  mama: ['මම', 'මමත්'],
  oyata: ['ඔයාට', 'ඔයාටත්'],
  yanawa: ['යනවා', 'යනවද'],
  enawa: ['එනවා', 'එනවද'],
  balanna: ['බලන්න', 'බලන්නකෝ'],
  ahanna: ['අහන්න', 'අහන්නකෝ'],
  kiyanna: ['කියන්න', 'කියන්නකෝ'],
  sthuthi: ['ස්තුතියි', 'ස්තූතියි'],
  sthuthiyi: ['ස්තුතියි', 'ස්තූතියි'],
};

const CONSONANTS: Record<string, string> = {
  kh: 'ඛ',
  gh: 'ඝ',
  ch: 'ච',
  jh: 'ඣ',
  th: 'ත',
  dh: 'ද',
  ph: 'ප',
  bh: 'භ',
  sh: 'ශ',
  gn: 'ඥ',
  ng: 'ඟ',
  nd: 'ඳ',
  mb: 'ඹ',
  k: 'ක',
  g: 'ග',
  c: 'ච',
  j: 'ජ',
  t: 'ට',
  d: 'ඩ',
  n: 'න',
  p: 'ප',
  b: 'බ',
  m: 'ම',
  y: 'ය',
  r: 'ර',
  l: 'ල',
  v: 'ව',
  w: 'ව',
  s: 'ස',
  h: 'හ',
  f: 'ෆ',
};

const MEDIAL_VOWELS: Record<string, string> = {
  aa: 'ා',
  ae: 'ැ',
  ee: 'ී',
  ii: 'ී',
  oo: 'ූ',
  uu: 'ූ',
  ai: 'ෛ',
  au: 'ෞ',
  a: '',
  e: 'ෙ',
  i: 'ි',
  o: 'ො',
  u: 'ු',
};

const INITIAL_VOWELS: Record<string, string> = {
  aa: 'ආ',
  ae: 'ඇ',
  ee: 'ඊ',
  ii: 'ඊ',
  oo: 'ඌ',
  uu: 'ඌ',
  ai: 'ඓ',
  au: 'ඖ',
  a: 'අ',
  e: 'එ',
  i: 'ඉ',
  o: 'ඔ',
  u: 'උ',
};

export function transliterateSinglish(input: string): string[] {
  const clean = normalizeSinhalaText(input || '').trim();
  if (!clean) return [];
  if (/[\u0D80-\u0DFF]/.test(clean)) {
    return [clean];
  }
  const lower = clean.toLowerCase().replace(/[^a-z]/g, '');
  if (!lower) return [clean];
  if (SINGLISH_DICT[lower]) {
    return Array.from(new Set([...SINGLISH_DICT[lower], clean]));
  }

  let out = '';
  let i = 0;
  while (i < lower.length) {
    let matchedCons = '';
    for (const len of [2, 1]) {
      const sub = lower.slice(i, i + len);
      if (CONSONANTS[sub]) {
        matchedCons = sub;
        break;
      }
    }
    if (matchedCons) {
      out += CONSONANTS[matchedCons];
      i += matchedCons.length;
      let matchedV = '';
      for (const len of [2, 1]) {
        const sub = lower.slice(i, i + len);
        if (MEDIAL_VOWELS[sub] !== undefined) {
          matchedV = sub;
          break;
        }
      }
      if (matchedV) {
        out += MEDIAL_VOWELS[matchedV];
        i += matchedV.length;
      } else if (i < lower.length || matchedCons !== 'n') {
        out += '්';
      } else {
        out += 'ං';
      }
    } else {
      let matchedIV = '';
      for (const len of [2, 1]) {
        const sub = lower.slice(i, i + len);
        if (INITIAL_VOWELS[sub]) {
          matchedIV = sub;
          break;
        }
      }
      if (matchedIV) {
        out += INITIAL_VOWELS[matchedIV];
        i += matchedIV.length;
      } else {
        out += lower[i];
        i++;
      }
    }
  }
  return Array.from(new Set([out, clean])).filter(Boolean);
}

const FM_BASE_MAP: Record<string, string> = {
  'අ': 'w',
  'ආ': 'wd',
  'ඇ': 'we',
  'ඈ': 'wE',
  'ඉ': 'b',
  'ඊ': 'B',
  'උ': 'W',
  'ඌ': 'W!',
  'එ': 't',
  'ඒ': 'ta',
  'ඔ': 'T',
  'ඕ': 'Ta',
  'ක': 'l',
  'ඛ': 'L',
  'ග': 'K',
  'ඝ': 'Z',
  'ඟ': 'Õ',
  'ච': 'p',
  'ඡ': 'P',
  'ජ': 'c',
  'ඣ': 'C',
  'ට': 'g',
  'ඨ': 'G',
  'ඩ': 'v',
  'ඪ': 'V',
  'ණ': 'K',
  'ඬ': 'Ë',
  'ත': ';',
  'ථ': ':',
  'ද': 'o',
  'ධ': 'O',
  'න': 'k',
  'ඳ': '÷',
  'ප': 'm',
  'ෆ': 'M',
  'බ': 'n',
  'භ': 'N',
  'ම': 'u',
  'ඹ': 'U',
  'ය': 'h',
  'ර': 'r',
  'ල': 'f',
  'ළ': 'F',
  'ව': 'j',
  'ශ': 'Y',
  'ෂ': 'I',
  'ස': 'i',
  'හ': 'y',
  'ං': 'x',
  'ඃ': 'H',
};

const FM_SIGN_MAP: Record<string, string> = {
  'ා': 'd',
  'ැ': 'e',
  'ෑ': 'E',
  'ි': 's',
  'ී': 'S',
  'ු': 'q',
  'ූ': 'Q',
  '්': 'a',
};

/**
 * Converts Unicode Sinhala to legacy FM-Abhaya font encoding, including
 * pre-base kombuwa reordering (ෙ, ේ, ො, ෝ, ෛ).
 */
export function toFMAbhaya(text: string): string {
  const chars = Array.from(normalizeSinhalaText(text || ''));
  let result = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];
    if (FM_BASE_MAP[ch]) {
      const baseGlyph = FM_BASE_MAP[ch];
      if (next === 'ෙ') {
        result += 'f' + baseGlyph;
        i++;
      } else if (next === 'ේ') {
        result += 'f' + baseGlyph + 'a';
        i++;
      } else if (next === 'ො') {
        result += 'f' + baseGlyph + 'd';
        i++;
      } else if (next === 'ෝ') {
        result += 'f' + baseGlyph + 'da';
        i++;
      } else if (next === 'ෛ') {
        result += 'ff' + baseGlyph;
        i++;
      } else {
        result += baseGlyph;
      }
    } else if (FM_SIGN_MAP[ch]) {
      result += FM_SIGN_MAP[ch];
    } else {
      result += ch;
    }
  }
  return result;
}

export function formatTime(sec: number): string {
  const s = Math.max(0, sec || 0);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

export function formatSRTTime(sec: number): string {
  const s = Math.max(0, sec || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const ms = Math.round((s - Math.floor(s)) * 1000) % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function formatVTTTime(sec: number): string {
  return formatSRTTime(sec).replace(',', '.');
}

function parseTimestampToSeconds(ts: string): number {
  const normalized = ts.trim().replace(',', '.');
  const parts = normalized.split(':').map(Number);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return Number(normalized) || 0;
}

export function parseScriptOrSubtitles(
  raw: string,
  wordsPerLine = 4,
  pace = 0.42
): CaptionLine[] {
  const trimmed = (raw || '').replace(/^\uFEFF/, '').trim();
  if (!trimmed) return [];

  const cleanedVtt = trimmed.replace(/^WEBVTT[^\r\n]*\r?\n+/i, '');
  const cueRegex =
    /((?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{3})\s*-->\s*((?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{3})[^\r\n]*[\r\n]+([\s\S]*?)(?=\r?\n\r?\n|\s*$)/g;

  const parsedLines: CaptionLine[] = [];
  let match: RegExpExecArray | null;
  let prevCueEnd = 0;
  while ((match = cueRegex.exec(cleanedVtt)) !== null) {
    const start = Math.max(prevCueEnd, parseTimestampToSeconds(match[1]));
    const end = Math.max(start + 0.25, parseTimestampToSeconds(match[2]));
    const txt = normalizeSinhalaText(
      match[3]
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    );
    const ws = normalizeSinhalaWordTokens(
      txt
        .split(' ')
        .filter(Boolean)
        .map((w) => ({ text: w }))
    ).map((w) => w.text);
    if (!ws.length) continue;

    const timedWords = distributeWeightedWordTimes(
      ws.map((text) => ({ text })),
      start,
      end
    );
    prevCueEnd = timedWords[timedWords.length - 1].end;

    parsedLines.push({
      id: `l_${parsedLines.length + 1}`,
      behindPerson: false,
      muted: false,
      words: timedWords,
    });
  }
  if (parsedLines.length > 0) return parsedLines;

  // Preserve explicit line breaks and natural sentence boundaries in plain scripts
  const rawParagraphLines = normalizeSinhalaText(trimmed)
    .split(/\r?\n+|(?<=[.!?।])\s+/)
    .map((segment) => segment.trim())
    .filter(Boolean);

  let cursor = 0.25;
  const safeWpl = Math.max(1, wordsPerLine);

  for (const segmentText of rawParagraphLines) {
    const tokens = normalizeSinhalaWordTokens(
      segmentText
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => ({ text: w }))
    ).map((w) => w.text);
    if (!tokens.length) continue;

    for (let i = 0; i < tokens.length; i += safeWpl) {
      const chunk = tokens.slice(i, i + safeWpl);
      const words = chunk.map((w, idx) => {
        const sylWeight = estimateSpokenWordWeight(w);
        const dur = Math.max(0.2, Math.min(1.35, pace * 0.62 * sylWeight));
        const obj = {
          text: w,
          start: Number(cursor.toFixed(2)),
          end: Number((cursor + dur).toFixed(2)),
        };
        const gap = idx === chunk.length - 1 ? 0 : 0.03;
        cursor += dur + gap;
        return obj;
      });
      const lastWordText = chunk[chunk.length - 1] || '';
      const isSentenceEnd = /[.!?।]$/.test(lastWordText);
      cursor += isSentenceEnd ? 0.34 : 0.18;

      parsedLines.push({
        id: `l_${parsedLines.length + 1}`,
        behindPerson: false,
        muted: false,
        words,
      });
    }
  }
  return parsedLines;
}

export function buildSubtitleFile(
  lines: CaptionLine[],
  format: 'srt' | 'fm' | 'vtt' | 'txt',
  offsetSec = 0
): string {
  if (format === 'txt') {
    return lines.map((l) => l.words.map((w) => w.text).join(' ')).join('\n');
  }
  const body = lines
    .map((l, i) => {
      const s = Math.max(0, (l.words[0]?.start ?? 0) + offsetSec);
      const e = Math.max(s + 0.2, (l.words[l.words.length - 1]?.end ?? 0) + offsetSec);
      const txt = l.words.map((w) => w.text).join(' ');
      const rendered = format === 'fm' ? toFMAbhaya(txt) : txt;
      if (format === 'vtt') {
        return `${formatVTTTime(s)} --> ${formatVTTTime(e)}\n${rendered}\n`;
      }
      return `${i + 1}\n${formatSRTTime(s)} --> ${formatSRTTime(e)}\n${rendered}\n`;
    })
    .join('\n');

  return format === 'vtt' ? `WEBVTT\n\n${body}` : body;
}
