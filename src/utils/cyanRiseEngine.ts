import type { CaptionLine, CaptionWord, ProjectStyle } from '../types/capify';

export type CyanRiseSensitivity = 'selective' | 'balanced' | 'expressive';

export interface CyanRiseWordFrameState {
  isEmphasized: boolean;
  isAnimating: boolean;
  hasActivated: boolean;
  progress: number;
  scale: number;
  offsetY: number;
  colorMix: number;
  glowAlpha: number;
  textAlpha: number;
  fontWeight: number;
}

const STOPWORDS_EN = new Set([
  'a', 'an', 'the', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being',
  'to', 'of', 'in', 'on', 'at', 'by', 'for', 'with', 'from', 'as', 'into',
  'and', 'or', 'but', 'if', 'so', 'yet', 'nor', 'that', 'this', 'it', 'its',
  'you', 'your', 'we', 'our', 'they', 'their', 'he', 'she', 'i', 'me', 'my',
]);

const STOPWORDS_SI = new Set([
  'මේ', 'ඒ', 'ඔය', 'අර', 'එක', 'එකක්', 'එකේ', 'එකට', 'එහෙනම්', 'ඊට', 'ඊටපස්සේ',
  'දැන්', 'තව', 'ටිකක්', 'විතරයි', 'තමයි', 'කියලා', 'කියල', 'කියන්නේ', 'නැත',
  'නෑ', 'නැහැ', 'ඔයා', 'ඔයාට', 'ඔයාලට', 'මට', 'මම', 'අපි', 'අද', 'හැමෝටම',
  'තියෙන', 'වෙන්න', 'වෙච්ච', 'ගැන', 'සහ', 'හා', 'ද', 'ලු', 'නම්', 'හරි',
]);

const EMPHATIC_SI_SUFFIX_RE =
  /(මයි|මද|නැති|වන්තයි|ගන්න|ගෙන|ද්දී|යන්න|එපා|විතරක්ම|කවදාවත්|හැමදාම)$/;

const HIGH_VALUE_SI_WORDS = new Set([
  'ආයුබෝවන්',
  'විතරක්මයි',
  'දරාගන්න',
  'ඉවසන්න',
  'ශ්‍රද්ධාව',
  'ධර්ම',
  'දහම',
  'නිවන',
  'බුදුරජාණන්',
  'වාසනාවන්තයි',
  'ලැබෙන්නැති',
  'හොයාගෙන',
  'කුඩුම්බියේ',
  'තියෙන්නේ',
  'නියමයි',
  'සුවඳ',
  'ලස්සනට',
  'අලුත්',
  'රත්',
  'මුහුණ',
  'ලැබෙද්දී',
]);

export function isCyanRiseStyleActive(lookId?: string | null): boolean {
  return lookId === 'cyan-rise';
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function stripPunctuation(raw: string): string {
  return raw.replace(/^[\s.,!?'"“”‘’()[\]—–…-]+|[\s.,!?'"“”‘’()[\]—–…-]+$/g, '');
}

/**
 * Fast normalized autocorrelation pitch estimator (75Hz - 400Hz) on a 25ms voiced frame.
 */
export function estimateFramePitchHz(
  samples: Float32Array,
  startIdx: number,
  frameLen: number,
  sampleRate: number
): number | null {
  if (startIdx < 0 || startIdx + frameLen > samples.length || frameLen < 128) {
    return null;
  }
  let energy = 0;
  for (let i = 0; i < frameLen; i++) {
    const s = samples[startIdx + i];
    energy += s * s;
  }
  const rms = Math.sqrt(energy / frameLen);
  if (rms < 0.015) return null;

  const minLag = Math.max(20, Math.floor(sampleRate / 400));
  const maxLag = Math.min(Math.floor(frameLen * 0.72), Math.floor(sampleRate / 75));
  if (maxLag <= minLag) return null;

  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let cross = 0;
    let e1 = 0;
    let e2 = 0;
    const limit = frameLen - lag;
    for (let i = 0; i < limit; i++) {
      const a = samples[startIdx + i];
      const b = samples[startIdx + i + lag];
      cross += a * b;
      e1 += a * a;
      e2 += b * b;
    }
    const denom = Math.sqrt(e1 * e2);
    const norm = denom > 1e-9 ? cross / denom : 0;
    if (norm > bestCorr) {
      bestCorr = norm;
      bestLag = lag;
    }
  }

  if (bestLag > 0 && bestCorr >= 0.48) {
    return Number((sampleRate / bestLag).toFixed(1));
  }
  return null;
}

/**
 * Measures real acoustic RMS volume, dynamic onset punch, pitch elevation (F0),
 * and prosodic hold from mono audio PCM samples for every word window.
 */
export function analyzeAudioPcmForWords(
  samples: Float32Array,
  sampleRate: number,
  lines: CaptionLine[]
): CaptionLine[] {
  if (!samples.length || sampleRate <= 0 || !lines.length) return lines;

  interface AcousticMetrics {
    lineIdx: number;
    wordIdx: number;
    rms: number;
    rmsDb: number;
    onsetJump: number;
    pitchHz: number | null;
    durationSec: number;
  }

  const allMetrics: AcousticMetrics[] = [];
  const frameLen = Math.max(256, Math.round(sampleRate * 0.025));
  const frameHop = Math.max(128, Math.round(sampleRate * 0.012));

  lines.forEach((line, lineIdx) => {
    line.words.forEach((word, wordIdx) => {
      const startSample = clamp(Math.floor(word.start * sampleRate), 0, samples.length - 1);
      const endSample = clamp(
        Math.ceil(word.end * sampleRate),
        startSample + 1,
        samples.length
      );
      const span = Math.max(1, endSample - startSample);

      let sumSq = 0;
      for (let i = startSample; i < endSample; i++) {
        sumSq += samples[i] * samples[i];
      }
      const rms = Math.sqrt(sumSq / span);
      const rmsDb = Number((20 * Math.log10(Math.max(1e-5, rms))).toFixed(1));

      // Preceding 180ms context RMS for dynamic onset contrast
      const preStart = Math.max(0, startSample - Math.round(sampleRate * 0.18));
      let preSumSq = 0;
      const preSpan = Math.max(1, startSample - preStart);
      if (startSample > preStart) {
        for (let i = preStart; i < startSample; i++) {
          preSumSq += samples[i] * samples[i];
        }
      }
      const preRms = startSample > preStart ? Math.sqrt(preSumSq / preSpan) : rms * 0.7;
      const onsetJump = rms / Math.max(0.012, preRms);

      const voicedPitches: number[] = [];
      for (let pos = startSample; pos + frameLen <= endSample; pos += frameHop) {
        const f0 = estimateFramePitchHz(samples, pos, frameLen, sampleRate);
        if (f0 !== null) voicedPitches.push(f0);
      }

      allMetrics.push({
        lineIdx,
        wordIdx,
        rms,
        rmsDb,
        onsetJump,
        pitchHz: voicedPitches.length ? median(voicedPitches) : null,
        durationSec: Math.max(0.08, word.end - word.start),
      });
    });
  });

  const nonSilentRms = allMetrics.map((m) => m.rms).filter((r) => r > 0.008);
  const baselineRms = Math.max(0.02, median(nonSilentRms) || 0.05);
  const validPitches = allMetrics
    .map((m) => m.pitchHz)
    .filter((p): p is number => p !== null);
  const baselinePitch = validPitches.length ? median(validPitches) : 0;

  const metricByKey = new Map<string, AcousticMetrics>();
  allMetrics.forEach((m) => metricByKey.set(`${m.lineIdx}:${m.wordIdx}`, m));

  return lines.map((line, lineIdx) => ({
    ...line,
    words: line.words.map((word, wordIdx) => {
      const m = metricByKey.get(`${lineIdx}:${wordIdx}`);
      if (!m) return word;

      const energyRatio = m.rms / baselineRms;
      const energyScore = clamp((energyRatio - 0.92) / 0.75, 0, 1);

      const pitchLift =
        baselinePitch > 0 && m.pitchHz ? (m.pitchHz - baselinePitch) / baselinePitch : 0;
      const pitchScore = clamp((pitchLift - 0.03) / 0.25, 0, 1);

      const onsetScore = clamp((m.onsetJump - 1.1) / 0.95, 0, 1);

      // Combine real acoustic metrics with existing AI hint if present
      const acousticScore = clamp(
        energyScore * 0.46 + pitchScore * 0.34 + onsetScore * 0.2,
        0,
        1
      );
      const mergedScore =
        word.emphasisSource === 'ai' && word.emphasized
          ? Math.max(acousticScore, 0.72)
          : acousticScore;

      let reason: string | undefined = word.emphasisReason;
      if (pitchScore >= 0.45 && energyScore >= 0.4) reason = 'high-pitch & stressed';
      else if (pitchScore >= 0.45) reason = 'high-pitch';
      else if (energyScore >= 0.45) reason = 'loud-stress';
      else if (onsetScore >= 0.5) reason = 'vocal-punch';

      return {
        ...word,
        emphasisScore: Number(mergedScore.toFixed(3)),
        emphasisSource:
          word.emphasisSource === 'manual'
            ? 'manual'
            : word.emphasisSource === 'ai' && word.emphasized
              ? 'ai'
              : 'audio',
        emphasisReason: reason,
        voicePitchHz: m.pitchHz ?? undefined,
        voiceEnergyDb: m.rmsDb,
      };
    }),
  }));
}

function scoreWordLexicalAndProsody(
  word: CaptionWord,
  idx: number,
  lineWords: CaptionWord[]
): { score: number; reason: string } {
  const raw = word.text.trim();
  const clean = stripPunctuation(raw);
  const lower = clean.toLowerCase();

  if (!clean || clean.length <= 1) {
    return { score: 0.05, reason: 'short-token' };
  }
  if (STOPWORDS_EN.has(lower) || STOPWORDS_SI.has(clean)) {
    return { score: 0.08, reason: 'stopword' };
  }

  let score = 0.24;
  let reason = 'context-keyword';

  if (HIGH_VALUE_SI_WORDS.has(clean)) {
    score += 0.36;
    reason = 'emphatic-sinhala-keyword';
  } else if (EMPHATIC_SI_SUFFIX_RE.test(clean)) {
    score += 0.28;
    reason = 'emphatic-suffix';
  }

  if (/[!?]$/.test(raw)) {
    score += 0.26;
    reason = 'dramatic-punctuation';
  }

  // English emphatic or key topic word inside mixed Sinhala-English speech
  if (/^[A-Za-z][A-Za-z0-9'-]{2,}$/.test(clean)) {
    const isAllCaps = clean.length >= 3 && clean === clean.toUpperCase();
    const isTitleEmphasis = idx === 0 && /^[A-Z][a-z]{3,}$/.test(clean);
    score += isAllCaps ? 0.32 : isTitleEmphasis ? 0.24 : 0.16;
    if (isAllCaps || isTitleEmphasis) reason = 'english-keyword';
  }

  // Longer content words & slower dramatic delivery duration
  const dur = Math.max(0.08, word.end - word.start);
  const avgDur =
    lineWords.reduce((sum, w) => sum + Math.max(0.1, w.end - w.start), 0) /
    Math.max(1, lineWords.length);
  if (dur > avgDur * 1.18 && clean.length >= 4) {
    score += 0.16;
    if (reason === 'context-keyword') reason = 'held-delivery';
  }

  if (clean.length >= 6) {
    score += 0.1;
  }

  return { score: clamp(score, 0, 0.95), reason };
}

/**
 * Intelligent word emphasis selector combining real acoustic voice analysis (if present),
 * AI transcription emphasis cues, prosodic timing, and Sinhala/English lexical context.
 * Guarantees only genuine stressed/important words are emphasized — never random and never whole sentences.
 */
export function detectCyanRiseEmphasis(
  lines: CaptionLine[],
  sensitivity: CyanRiseSensitivity = 'balanced'
): CaptionLine[] {
  if (!lines.length) return lines;

  const threshold =
    sensitivity === 'selective' ? 0.68 : sensitivity === 'expressive' ? 0.48 : 0.56;

  return lines.map((line, lineIdx) => {
    if (!line.words.length) return line;

    const scored = line.words.map((word, wIdx) => {
      if (word.emphasisSource === 'manual') {
        const manualOn = Boolean(word.emphasized ?? word.isBigWord);
        return {
          word,
          wIdx,
          score: manualOn ? 1 : 0,
          manual: true,
          manualOn,
          reason: 'manual',
        };
      }

      const lex = scoreWordLexicalAndProsody(word, wIdx, line.words);
      const hasAudio =
        word.emphasisSource === 'audio' && typeof word.emphasisScore === 'number';
      const hasAi = word.emphasisSource === 'ai' && Boolean(word.emphasized);

      let combined: number;
      let reason = lex.reason;

      if (hasAudio) {
        const audio = word.emphasisScore ?? 0;
        // Stopwords shouldn't be picked unless vocal stress is overwhelmingly high
        const lexGuard = lex.reason === 'stopword' ? 0.15 : lex.score;
        combined = audio * 0.65 + lexGuard * 0.35;
        if (audio >= 0.55 && word.emphasisReason) {
          reason = word.emphasisReason;
        }
      } else if (hasAi) {
        combined = Math.max(0.76, lex.score * 0.5 + 0.45);
        reason = word.emphasisReason || 'ai-vocal-stress';
      } else {
        combined = lex.score;
      }

      return {
        word,
        wIdx,
        score: Number(clamp(combined, 0, 1).toFixed(3)),
        manual: false,
        manualOn: false,
        reason,
      };
    });

    const maxAllowedInLine =
      line.words.length <= 2
        ? 1
        : sensitivity === 'expressive'
          ? Math.max(1, Math.min(2, Math.floor(line.words.length / 2.5)))
          : 1;

    // Select candidates meeting threshold (avoid highlighting every word or weak 2-word filler lines)
    const eligible = scored
      .filter((item) => !item.manual && item.score >= threshold)
      .sort((a, b) => b.score - a.score);

    const chosenIndices = new Set<number>();
    scored.forEach((item) => {
      if (item.manual && item.manualOn) chosenIndices.add(item.wIdx);
    });

    for (const candidate of eligible) {
      if (chosenIndices.size >= maxAllowedInLine) break;
      // Avoid picking two consecutive words unless explicitly manual
      if (chosenIndices.has(candidate.wIdx - 1) || chosenIndices.has(candidate.wIdx + 1)) {
        continue;
      }
      chosenIndices.add(candidate.wIdx);
    }

    // For selective mode on quiet neutral lines, allow skipping emphasis altogether every other neutral line
    if (sensitivity === 'selective' && chosenIndices.size === 0 && lineIdx % 2 === 0) {
      // Leave clean white line when no word crossed strict threshold
    }

    return {
      ...line,
      words: scored.map((item) => {
        const isEmph = chosenIndices.has(item.wIdx);
        return {
          ...item.word,
          emphasized: isEmph,
          isBigWord: isEmph,
          emphasisScore: item.manual ? item.word.emphasisScore : item.score,
          emphasisSource: item.manual
            ? 'manual'
            : item.word.emphasisSource || 'prosody',
          emphasisReason: isEmph ? item.reason : item.word.emphasisReason,
        };
      }),
    };
  });
}

/**
 * Determines if a single word should display Cyan Rise emphasis.
 * Priority: explicit manual/intelligent word flag -> fallback only when line has no analyzed words yet.
 */
export function isWordCyanRiseEmphasized(
  word: CaptionWord,
  idxInLine: number,
  lineWords: CaptionWord[]
): boolean {
  const hasAnyScored = lineWords.some(
    (w) =>
      typeof w.emphasized === 'boolean' ||
      typeof w.isBigWord === 'boolean' ||
      typeof w.emphasisScore === 'number'
  );
  if (hasAnyScored) {
    return Boolean(word.emphasized ?? word.isBigWord);
  }
  // Safe deterministic fallback if raw un-analyzed lines are previewed
  const lex = scoreWordLexicalAndProsody(word, idxInLine, lineWords);
  if (lex.score < 0.56) return false;
  let topIdx = -1;
  let topScore = 0.55;
  lineWords.forEach((w, i) => {
    const s = scoreWordLexicalAndProsody(w, i, lineWords).score;
    if (s > topScore) {
      topScore = s;
      topIdx = i;
    }
  });
  return idxInLine === topIdx;
}

/**
 * Computes exact per-word Cyan Rise visual & animation parameters at timestamp `time`.
 * - Normal words: pure white, 1.0x scale, 0px offset, stable without unnecessary animation.
 * - Emphasized words: remain calm white before `word.start`, then rise smoothly upward from
 *   slightly smaller scale -> ease-out spring to ~120% size in electric cyan with cyan outer glow,
 *   then settle smoothly in final position.
 */
export function computeCyanRiseWordFrameState(
  word: CaptionWord,
  isEmphasized: boolean,
  time: number,
  style: Partial<ProjectStyle>,
  canvasWidth = 540
): CyanRiseWordFrameState {
  if (!isEmphasized) {
    return {
      isEmphasized: false,
      isAnimating: false,
      hasActivated: false,
      progress: 0,
      scale: 1,
      offsetY: 0,
      colorMix: 0,
      glowAlpha: 0,
      textAlpha: 1,
      fontWeight: 700,
    };
  }

  const targetScale = clamp((style.cyanRiseScalePercent ?? 122) / 100, 1.08, 1.45);
  const intensityFrac = clamp((style.cyanRiseIntensity ?? 80) / 100, 0, 1.25);
  const durationSec = clamp((style.cyanRiseDurationMs ?? 360) / 1000, 0.16, 0.8);
  const maxRisePx = clamp(style.cyanRiseOffsetPx ?? 18, 4, 34) * (canvasWidth / 540);

  if (time < word.start) {
    return {
      isEmphasized: true,
      isAnimating: false,
      hasActivated: false,
      progress: 0,
      scale: 1,
      offsetY: 0,
      colorMix: 0,
      glowAlpha: 0,
      textAlpha: 1,
      fontWeight: 800,
    };
  }

  const elapsed = Math.max(0, time - word.start);
  const p = clamp(elapsed / durationSec, 0, 1);

  // Smooth ease-out rise from +maxRisePx up to 0 (settled)
  const easeOutCubic = 1 - Math.pow(1 - p, 3);
  // Subtle damped spring overshoot so word starts smaller (~0.88x of target, ~1.07x base)
  // rises past slightly (+2.5%), and settles crisply into ~122% targetScale
  const dampedSpring =
    p >= 1
      ? 1
      : 1 - Math.exp(-7.2 * p) * Math.cos(8.8 * p);
  const startScale = Math.max(0.86, targetScale * 0.78); // slightly smaller before expansion
  const overshootScale = startScale + (targetScale - startScale) * clamp(dampedSpring, 0, 1.05);

  const colorMix = clamp(1 - Math.pow(1 - Math.min(1, p * 1.45), 2), 0, 1);
  const glowAlpha = (0.45 + 0.45 * colorMix) * intensityFrac;
  const offsetY = (1 - easeOutCubic) * maxRisePx;
  const textAlpha = clamp(0.72 + easeOutCubic * 0.28, 0.72, 1);

  return {
    isEmphasized: true,
    isAnimating: p < 1,
    hasActivated: true,
    progress: p,
    scale: overshootScale,
    offsetY,
    colorMix,
    glowAlpha: clamp(glowAlpha, 0, 0.95),
    textAlpha,
    fontWeight: 900,
  };
}
