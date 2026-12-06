import {
  normalizeSinhalaText,
  normalizeSinhalaWordTokens,
} from './sinhalaNormalizer';

export interface TimedWordLike {
  text: string;
  start?: number;
  end?: number;
  emphasized?: boolean;
  emphasisReason?: string;
}

export interface TimedSegmentLike {
  startSec: number;
  endSec: number;
  text: string;
  translation?: string;
  words?: TimedWordLike[];
}

const SINHALA_CONSONANT_RE = /[\u0D9A-\u0DC6]/;
const SINHALA_INDEP_VOWEL_RE = /[\u0D85-\u0D96]/;
const SINHALA_LONG_VOWEL_MARK_RE = /[\u0DCF\u0DD1\u0DD3\u0DD6\u0DDA\u0DDD\u0DDE\u0DF3]/;
const SINHALA_SHORT_VOWEL_MARK_RE = /[\u0DD0\u0DD2\u0DD4\u0DD8\u0DD9\u0DDC\u0DDF\u0DF2]/;
const SINHALA_VIRAMA = '\u0DCA';

/**
 * Estimates the spoken relative duration weight of a Sinhala, English, or mixed token.
 * Properly counts Sinhala akshara syllables (ignoring hal-kirima inflation) and
 * English vowel clusters plus natural breath hold on trailing punctuation.
 */
export function estimateSpokenWordWeight(rawWord: string): number {
  const trimmed = normalizeSinhalaText(rawWord || '').trim();
  if (!trimmed) return 0.75;

  const hasMajorPausePunct = /[.!?।]$/.test(trimmed);
  const hasMinorPausePunct = /[,;:…]$/.test(trimmed);
  const clean = trimmed.replace(/^[\s.,!?'"“”‘’()[\]—–…;:-]+|[\s.,!?'"“”‘’()[\]—–…;:-]+$/g, '');
  if (!clean) return 0.75;

  let weight = 0;

  if (/[\u0D80-\u0DFF]/.test(clean)) {
    const chars = Array.from(clean);
    let syllables = 0;
    let extraMora = 0;

    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const next = chars[i + 1];

      if (SINHALA_INDEP_VOWEL_RE.test(ch)) {
        syllables += 1;
        if (ch === 'ආ' || ch === 'ඈ' || ch === 'ඊ' || ch === 'ඌ' || ch === 'ඒ' || ch === 'ඕ') {
          extraMora += 0.25;
        }
      } else if (SINHALA_CONSONANT_RE.test(ch)) {
        // Consonants with hal-kirima (්) don't add a full syllable vowel
        if (next === SINHALA_VIRAMA) {
          extraMora += 0.35;
          i += 1; // consume virama
        } else {
          syllables += 1;
        }
      } else if (SINHALA_LONG_VOWEL_MARK_RE.test(ch)) {
        extraMora += 0.28;
      } else if (SINHALA_SHORT_VOWEL_MARK_RE.test(ch)) {
        extraMora += 0.08;
      } else if (ch === '\u0D82' || ch === '\u0D83') {
        extraMora += 0.2;
      }
    }

    weight += Math.max(0.9, syllables * 0.92 + extraMora);
  }

  const latinChunks = clean.match(/[A-Za-z0-9]+/g);
  if (latinChunks) {
    for (const chunk of latinChunks) {
      if (/^\d+$/.test(chunk)) {
        weight += Math.max(1.0, chunk.length * 0.7);
        continue;
      }
      const lower = chunk.toLowerCase();
      const strippedE = lower.length > 3 && lower.endsWith('e') ? lower.slice(0, -1) : lower;
      const vowelGroups = strippedE.match(/[aeiouy]+/g);
      const sylCount = Math.max(1, vowelGroups ? vowelGroups.length : 1);
      const lengthBonus = Math.max(0, chunk.length - sylCount * 2) * 0.08;
      weight += sylCount * 0.9 + lengthBonus;
    }
  }

  if (weight <= 0) {
    weight = Math.max(0.85, Math.min(3.5, clean.length * 0.35));
  }

  if (hasMajorPausePunct) weight += 0.32;
  else if (hasMinorPausePunct) weight += 0.16;

  return Number(Math.max(0.75, weight).toFixed(3));
}

/**
 * Distributes [startSec, endSec] proportionally across tokens by spoken syllable weight,
 * guaranteeing strictly monotonic contiguous boundaries rounded cleanly to 2 decimals.
 */
export function distributeWeightedWordTimes<T extends { text: string }>(
  tokens: T[],
  startSec: number,
  endSec: number
): (T & { start: number; end: number })[] {
  if (!tokens.length) return [];
  const safeStart = Math.max(0, Number.isFinite(startSec) ? startSec : 0);
  const minPerWord = tokens.length > 1 ? 0.1 : 0.15;
  const minSpan = Math.max(0.15, tokens.length * minPerWord);
  const safeEnd = Math.max(safeStart + minSpan, Number.isFinite(endSec) ? endSec : safeStart + minSpan);
  const totalSpan = safeEnd - safeStart;

  const weights = tokens.map((t) => estimateSpokenWordWeight(t.text));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0) || tokens.length;

  let cursor = safeStart;
  return tokens.map((tok, idx) => {
    const start = Number(cursor.toFixed(2));
    const share = (weights[idx] / totalWeight) * totalSpan;
    const rawNext = idx === tokens.length - 1 ? safeEnd : cursor + share;
    const remainingWords = tokens.length - 1 - idx;
    const maxAllowed = safeEnd - remainingWords * 0.08;
    const end =
      idx === tokens.length - 1
        ? Number(safeEnd.toFixed(2))
        : Number(Math.max(start + 0.08, Math.min(maxAllowed, rawNext)).toFixed(2));
    cursor = end;
    return {
      ...tok,
      start,
      end: Math.max(Number((start + 0.08).toFixed(2)), end),
    };
  });
}

/**
 * Repairs inverted/overlapping/out-of-bounds timestamps in AI transcription segments
 * and splits over-long or pause-spanning word groups so captions track natural speech.
 */
export function repairAndSplitParsedSegments<T extends TimedSegmentLike>(
  segments: T[],
  totalDurationSec = 0,
  maxWordsPerGroup = 4,
  pauseSplitThresholdSec = 0.4
): T[] {
  if (!segments.length) return [];
  const maxDur = Number.isFinite(totalDurationSec) && totalDurationSec > 0.3 ? totalDurationSec : Infinity;

  // Flatten segments that carry word-level timestamps so we can split on pauses cleanly,
  // while keeping segments without words intact & strictly monotonic.
  const out: T[] = [];
  let prevEnd = 0;

  for (const seg of segments) {
    const rawWords = Array.isArray(seg.words) && seg.words.length > 0 ? seg.words : null;
    if (rawWords) {
      const cleaned = normalizeSinhalaWordTokens(
        rawWords
          .filter((w) => (w.text || '').trim().length > 0)
          .map((w) => ({
            ...w,
            text: normalizeSinhalaText(w.text).trim(),
          }))
      );
      if (!cleaned.length) continue;

      // Ensure monotonic word bounds inside this segment
      const fixedWords: (TimedWordLike & { start: number; end: number })[] = [];
      let wCursor = Math.max(0, prevEnd);
      for (const w of cleaned) {
        const rawStart = Number.isFinite(w.start) ? (w.start as number) : wCursor;
        const clampedStart = Math.min(maxDur === Infinity ? rawStart : Math.max(0, maxDur - 0.12), Math.max(wCursor, rawStart));
        const defaultDur = Math.max(0.14, estimateSpokenWordWeight(w.text) * 0.24);
        const rawEnd = Number.isFinite(w.end) ? (w.end as number) : clampedStart + defaultDur;
        const clampedEnd = Math.min(
          maxDur,
          Math.max(clampedStart + 0.1, rawEnd)
        );
        const st = Number(clampedStart.toFixed(2));
        const en = Number(Math.max(st + 0.08, clampedEnd).toFixed(2));
        fixedWords.push({ ...w, start: st, end: en });
        wCursor = en;
      }

      // Chunk cleanly across speech pauses (>= pauseSplitThresholdSec), sentence endings, or maxWordsPerGroup
      let group: (TimedWordLike & { start: number; end: number })[] = [];
      const flushGroup = () => {
        if (!group.length) return;
        const gStart = group[0].start;
        const gEnd = group[group.length - 1].end;
        out.push({
          ...seg,
          startSec: gStart,
          endSec: gEnd,
          text: group.map((w) => w.text).join(' '),
          words: group,
        });
        prevEnd = gEnd;
        group = [];
      };

      for (const fw of fixedWords) {
        if (group.length > 0) {
          const lastInGroup = group[group.length - 1];
          const gap = fw.start - lastInGroup.end;
          const prevEndedSentence = /[.!?।]$/.test(lastInGroup.text);
          if (
            gap >= pauseSplitThresholdSec ||
            prevEndedSentence ||
            group.length >= maxWordsPerGroup
          ) {
            flushGroup();
          }
        }
        group.push(fw);
      }
      flushGroup();
    } else {
      const text = normalizeSinhalaText((seg.text || '').trim());
      if (!text) continue;
      const rawStart = Number.isFinite(seg.startSec) ? seg.startSec : prevEnd;
      const startSec = Number(
        Math.min(maxDur === Infinity ? rawStart : Math.max(0, maxDur - 0.2), Math.max(prevEnd, rawStart)).toFixed(2)
      );
      const tokenCount = text.split(/\s+/).filter(Boolean).length;
      const fallbackDur = Math.max(0.5, tokenCount * 0.36);
      const rawEnd = Number.isFinite(seg.endSec) ? seg.endSec : startSec + fallbackDur;
      const endSec = Number(
        Math.min(maxDur, Math.max(startSec + 0.25, rawEnd)).toFixed(2)
      );
      out.push({
        ...seg,
        startSec,
        endSec,
        text,
      });
      prevEnd = endSec;
    }
  }

  return out;
}
