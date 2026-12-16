import {
  distributeWeightedWordTimes,
  estimateSpokenWordWeight,
} from '../../shared/timingNormalize';
import type { CaptionLine, CaptionWord } from '../types/capify';

export { distributeWeightedWordTimes, estimateSpokenWordWeight };

export interface RmsEnvelope {
  frameDurationSec: number;
  rms: Float32Array;
  onsetFlux: Float32Array;
  noiseFloor: number;
  peakSpeech: number;
  speechThreshold: number;
  speechMask: Uint8Array;
}

interface VoiceIsland {
  startFrame: number;
  endFrame: number; // exclusive
  energySum: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function percentile(sorted: Float32Array, p: number): number {
  if (!sorted.length) return 0;
  const idx = clamp(Math.floor((sorted.length - 1) * p), 0, sorted.length - 1);
  return sorted[idx];
}

/**
 * Extracts a zero-phase centered 10ms RMS + high-frequency consonant-onset flux envelope
 * and a tight symmetric VAD mask from mono PCM samples. Pure DSP — zero DOM dependencies.
 */
export function extractRmsEnvelope(
  samples: Float32Array,
  sampleRate: number,
  frameMs = 10
): RmsEnvelope | null {
  if (!samples.length || sampleRate <= 0) return null;
  const frameDurationSec = frameMs / 1000;
  const hopSamples = Math.max(32, Math.round(sampleRate * frameDurationSec));
  const halfWin = Math.max(Math.floor(hopSamples / 2), Math.round(sampleRate * 0.01));
  const frameCount = Math.max(1, Math.ceil(samples.length / hopSamples));
  const rms = new Float32Array(frameCount);
  const hfFlux = new Float32Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    const center = f * hopSamples;
    const start = Math.max(0, center - halfWin);
    const end = Math.min(samples.length, center + halfWin);
    const len = Math.max(1, end - start);
    let sumSq = 0;
    let diffSq = 0;
    let prev = samples[start] ?? 0;
    for (let i = start; i < end; i++) {
      const s = samples[i];
      sumSq += s * s;
      const d = s - prev;
      diffSq += d * d;
      prev = s;
    }
    rms[f] = Math.sqrt(sumSq / len);
    hfFlux[f] = Math.sqrt(diffSq / len);
  }

  // Forward onset strength: positive rise across 20ms lookahead in energy & consonant flux
  const onsetFlux = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const prevRms = f >= 2 ? (rms[f - 1] + rms[f - 2]) * 0.5 : rms[0];
    const nextRms = f + 1 < frameCount ? (rms[f] + rms[f + 1]) * 0.5 : rms[f];
    const prevHf = f >= 1 ? hfFlux[f - 1] : hfFlux[0];
    const rmsRise = Math.max(0, nextRms - prevRms);
    const hfRise = Math.max(0, hfFlux[f] - prevHf);
    onsetFlux[f] = rmsRise + hfRise * 0.85;
  }

  const sorted = new Float32Array(rms).sort();
  const noiseFloor = percentile(sorted, 0.2);
  const peakSpeech = percentile(sorted, 0.94);

  if (peakSpeech < 0.006) {
    return {
      frameDurationSec,
      rms,
      onsetFlux,
      noiseFloor,
      peakSpeech,
      speechThreshold: 1,
      speechMask: new Uint8Array(frameCount),
    };
  }

  const speechThreshold = Math.max(
    noiseFloor * 2.15,
    noiseFloor + (peakSpeech - noiseFloor) * 0.125,
    0.011
  );

  // Also allow clear sharp consonant bursts (high hfFlux) when amplitude is near threshold
  const rawActive = new Uint8Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    if (rms[f] >= speechThreshold || (rms[f] >= speechThreshold * 0.72 && hfFlux[f] >= speechThreshold * 0.65)) {
      rawActive[f] = 1;
    }
  }

  // Symmetric tight smoothing: 10ms attack pre-roll and 20ms release hangover so ends never drag late
  const preFrames = Math.max(1, Math.round(0.01 / frameDurationSec));
  const postFrames = Math.max(1, Math.round(0.02 / frameDurationSec));
  const speechMask = new Uint8Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    if (!rawActive[f]) continue;
    const from = Math.max(0, f - preFrames);
    const to = Math.min(frameCount - 1, f + postFrames);
    for (let k = from; k <= to; k++) {
      speechMask[k] = 1;
    }
  }

  return {
    frameDurationSec,
    rms,
    onsetFlux,
    noiseFloor,
    peakSpeech,
    speechThreshold,
    speechMask,
  };
}

/**
 * Estimates whether the AI-predicted caption timeline has a systematic global latency/offset
 * (or linear drift on multi-line clips) compared to real VAD voice activity, and compensates it.
 */
function compensateGlobalAudioDrift(
  ranges: { start: number; end: number }[],
  lines: CaptionLine[],
  env: RmsEnvelope,
  maxDur: number
): { start: number; end: number }[] {
  const nonEmpty = ranges
    .map((r, i) => ({ r, i }))
    .filter(({ i }) => lines[i]?.words.length > 0);
  if (!nonEmpty.length || env.peakSpeech < 0.006) return ranges;

  const totalFrames = env.rms.length;
  const frameDur = env.frameDurationSec;

  // Voice frame score: positive inside active speech, mild penalty in silence
  const voiceScore = new Float32Array(totalFrames);
  const thr = Math.max(0.008, env.speechThreshold);
  for (let f = 0; f < totalFrames; f++) {
    voiceScore[f] = env.speechMask[f]
      ? Math.min(2.2, env.rms[f] / thr)
      : -0.42;
  }

  const scoreTransform = (shiftSec: number, scale = 1, pivot = 0): number => {
    let score = 0;
    for (const { r } of nonEmpty) {
      const s = pivot + (r.start - pivot) * scale + shiftSec;
      const e = pivot + (r.end - pivot) * scale + shiftSec;
      const sf = clamp(Math.floor(s / frameDur), 0, totalFrames - 1);
      const ef = clamp(Math.ceil(e / frameDur), sf + 1, totalFrames);
      for (let f = sf; f < ef; f++) {
        score += voiceScore[f];
      }
    }
    return score;
  };

  const baselineScore = scoreTransform(0, 1, 0);
  let bestShift = 0;
  let bestScore = baselineScore;

  // Coarse-to-fine global shift search across [-1.5s, +1.5s]
  for (let ms = -1500; ms <= 1500; ms += 20) {
    const shift = ms / 1000;
    const raw = scoreTransform(shift, 1, 0);
    // Tiny tie-breaker favoring smaller shifts only when overlap is equal
    const adjusted = raw - Math.abs(shift) * 0.15;
    if (adjusted > bestScore) {
      bestScore = adjusted;
      bestShift = shift;
    }
  }

  // Refine shift in 10ms steps around bestShift
  for (let ms = Math.round(bestShift * 1000) - 30; ms <= Math.round(bestShift * 1000) + 30; ms += 10) {
    const shift = ms / 1000;
    const raw = scoreTransform(shift, 1, 0);
    const adjusted = raw - Math.abs(shift) * 0.15;
    if (adjusted > bestScore) {
      bestScore = adjusted;
      bestShift = shift;
    }
  }

  let bestScale = 1;
  const firstStart = nonEmpty[0].r.start;
  const lastEnd = nonEmpty[nonEmpty.length - 1].r.end;
  const span = lastEnd - firstStart;
  const pivot = (firstStart + lastEnd) * 0.5;

  if (nonEmpty.length >= 4 && span >= 8) {
    let bestScaledScore = bestScore;
    for (const sc of [0.97, 0.985, 1.0, 1.015, 1.03]) {
      if (sc === 1.0) continue;
      const raw = scoreTransform(bestShift, sc, pivot);
      if (raw > bestScaledScore * 1.05 && raw > bestScaledScore + 4) {
        bestScaledScore = raw;
        bestScale = sc;
      }
    }
  }

  const activeAiFrames = nonEmpty.reduce(
    (sum, { r }) => sum + Math.max(1, Math.round((r.end - r.start) / frameDur)),
    0
  );
  const meaningfulGain = bestScore > baselineScore + Math.max(2.5, activeAiFrames * 0.06);
  if (!meaningfulGain || (Math.abs(bestShift) < 0.03 && bestScale === 1)) {
    return ranges;
  }

  const shifted = ranges.map((r, i) => {
    if (!lines[i]?.words.length) return r;
    const s = Math.max(0, pivot + (r.start - pivot) * bestScale + bestShift);
    const e = Math.min(maxDur, Math.max(s + 0.18, pivot + (r.end - pivot) * bestScale + bestShift));
    return { start: s, end: e };
  });

  // Maintain strict non-overlapping monotonicity
  for (let i = 1; i < shifted.length; i++) {
    if (!lines[i].words.length) continue;
    if (shifted[i].start < shifted[i - 1].end) {
      shifted[i].start = shifted[i - 1].end;
      shifted[i].end = Math.min(maxDur, Math.max(shifted[i].start + 0.18, shifted[i].end));
    }
  }

  return shifted;
}

/**
 * Extracts contiguous voiced islands inside [sfStart, sfEnd), bridging tiny <= 80ms intra-word dips.
 */
function extractVoiceIslands(
  env: RmsEnvelope,
  sfStart: number,
  sfEnd: number,
  bridgeGapFrames = 8
): VoiceIsland[] {
  const raw: VoiceIsland[] = [];
  let runStart = -1;
  let energySum = 0;

  for (let f = sfStart; f < sfEnd; f++) {
    if (env.speechMask[f]) {
      if (runStart === -1) {
        runStart = f;
        energySum = 0;
      }
      energySum += env.rms[f];
    } else if (runStart !== -1) {
      raw.push({ startFrame: runStart, endFrame: f, energySum });
      runStart = -1;
    }
  }
  if (runStart !== -1) {
    raw.push({ startFrame: runStart, endFrame: sfEnd, energySum });
  }

  if (raw.length <= 1) return raw;

  const merged: VoiceIsland[] = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = raw[i];
    if (curr.startFrame - prev.endFrame <= bridgeGapFrames) {
      prev.endFrame = curr.endFrame;
      prev.energySum += curr.energySum;
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

function redistributeWordsOverAcousticWindow(
  words: CaptionWord[],
  windowStart: number,
  windowEnd: number,
  env: RmsEnvelope | null
): CaptionWord[] {
  if (!words.length) return words;
  const safeStart = Math.max(0, windowStart);
  const safeEnd = Math.max(safeStart + words.length * 0.1, windowEnd);

  if (!env || env.peakSpeech < 0.006) {
    return distributeWeightedWordTimes(words, safeStart, safeEnd);
  }

  const frameDur = env.frameDurationSec;
  const startFrame = clamp(Math.floor(safeStart / frameDur), 0, env.rms.length - 1);
  const endFrame = clamp(Math.ceil(safeEnd / frameDur), startFrame + 1, env.rms.length);
  const spanFrames = endFrame - startFrame;

  if (spanFrames < 4) {
    return distributeWeightedWordTimes(words, safeStart, safeEnd);
  }

  // Fast 1:1 voiced sub-island match when distinct acoustic speech bursts equal word count
  const subIslands = extractVoiceIslands(env, startFrame, endFrame, 2).filter(
    (isl) => isl.endFrame - isl.startFrame >= 3
  );
  if (words.length >= 2 && subIslands.length === words.length) {
    const mapped: CaptionWord[] = words.map((w, idx) => {
      const isl = subIslands[idx];
      const nextIsl = subIslands[idx + 1];
      const st = idx === 0 ? Math.min(safeStart, isl.startFrame * frameDur) : isl.startFrame * frameDur;
      const en = nextIsl
        ? nextIsl.startFrame * frameDur
        : Math.max(st + 0.08, isl.endFrame * frameDur);
      return {
        ...w,
        start: Number(Math.max(safeStart, st).toFixed(2)),
        end: Number(Math.min(safeEnd, Math.max(st + 0.08, en)).toFixed(2)),
      };
    });
    // Ensure strict monotonicity
    for (let i = 1; i < mapped.length; i++) {
      if (mapped[i].start < mapped[i - 1].end) {
        mapped[i].start = mapped[i - 1].end;
      }
      if (mapped[i].end < mapped[i].start + 0.08) {
        mapped[i].end = Number((mapped[i].start + 0.08).toFixed(2));
      }
    }
    return mapped;
  }

  // Integrate compressed voiced activity (prevents loud syllables from hogging duration and shifting boundaries late)
  const cumVoiced = new Float64Array(spanFrames + 1);
  const normPeak = Math.max(0.015, env.peakSpeech);
  for (let i = 0; i < spanFrames; i++) {
    const f = startFrame + i;
    const activeWeight = env.speechMask[f]
      ? 1.0 + 0.25 * Math.sqrt(clamp(env.rms[f] / normPeak, 0, 1.5))
      : 0.015;
    cumVoiced[i + 1] = cumVoiced[i] + activeWeight;
  }

  const totalVoiced = cumVoiced[spanFrames];
  if (totalVoiced <= 1e-9) {
    return distributeWeightedWordTimes(words, safeStart, safeEnd);
  }

  const rawDurations = words.map((w) => Math.max(0.05, w.end - w.start));
  const meanDur = rawDurations.reduce((a, b) => a + b, 0) / words.length;
  const maxRelDev = rawDurations.reduce(
    (mx, d) => Math.max(mx, Math.abs(d - meanDur) / Math.max(0.08, meanDur)),
    0
  );
  const hasMeaningfulAiBoundaries = words.length >= 2 && maxRelDev > 0.16;
  const aiSpan = Math.max(0.1, (words[words.length - 1].end || safeEnd) - (words[0].start || safeStart));

  const weights = words.map((w) => estimateSpokenWordWeight(w.text));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || words.length;

  const avgWordDur = (safeEnd - safeStart) / words.length;
  const valleySearchRadiusSec = clamp(avgWordDur * 0.45, 0.08, 0.24);
  const valleyRadiusFrames = Math.max(3, Math.round(valleySearchRadiusSec / frameDur));

  const acousticBoundaries: number[] = [safeStart];
  let cumW = 0;

  for (let idx = 0; idx < words.length - 1; idx++) {
    cumW += weights[idx];
    const targetFrac = cumW / totalWeight;
    const targetVoiced = targetFrac * totalVoiced;

    let frameOffset = spanFrames;
    for (let k = 1; k <= spanFrames; k++) {
      if (cumVoiced[k] >= targetVoiced) {
        const prev = cumVoiced[k - 1];
        const diff = Math.max(1e-9, cumVoiced[k] - prev);
        const sub = (targetVoiced - prev) / diff;
        frameOffset = k - 1 + sub;
        break;
      }
    }

    const acousticTime = safeStart + (frameOffset / spanFrames) * (safeEnd - safeStart);
    let guideTime = acousticTime;

    if (hasMeaningfulAiBoundaries) {
      const origFrac = clamp((words[idx].end - words[0].start) / aiSpan, 0, 1);
      const origScaled = safeStart + origFrac * (safeEnd - safeStart);
      guideTime = acousticTime * 0.85 + origScaled * 0.15;
    }

    // Snap boundary onto sharpest inter-word silence dip / acoustic valley + consonant onset peak
    const guideFrame = clamp(
      Math.round(guideTime / frameDur),
      startFrame + 1,
      Math.max(startFrame + 1, endFrame - 1)
    );
    const localFrom = clamp(guideFrame - valleyRadiusFrames, startFrame + 1, endFrame - 1);
    const localTo = clamp(guideFrame + valleyRadiusFrames, startFrame + 1, endFrame - 1);

    let bestFrame = guideFrame;
    let bestBoundaryScore = -Infinity;

    for (let f = localFrom; f <= localTo; f++) {
      const dip = 1 - env.rms[f] / normPeak;
      const nextOnset =
        (env.onsetFlux[f] + (f + 1 < env.rms.length ? env.onsetFlux[f + 1] * 0.65 : 0)) /
        normPeak;
      const silenceBonus = env.speechMask[f] === 0 ? 0.65 : 0;
      const distFrac = Math.abs(f - guideFrame) / Math.max(1, valleyRadiusFrames);
      const score = dip * 0.8 + nextOnset * 0.75 + silenceBonus - distFrac * 0.25;
      if (score > bestBoundaryScore) {
        bestBoundaryScore = score;
        bestFrame = f;
      }
    }

    const snappedTime = clamp(bestFrame * frameDur, safeStart + 0.08, safeEnd - 0.08);
    acousticBoundaries.push(snappedTime);
  }
  acousticBoundaries.push(safeEnd);

  // Enforce strict monotonicity & readable minimum word duration
  const minWordDur = Math.min(0.11, (safeEnd - safeStart) / (words.length * 1.4));
  const finalBounds: number[] = [Number(safeStart.toFixed(2))];
  for (let i = 1; i < acousticBoundaries.length - 1; i++) {
    const earliest = finalBounds[i - 1] + minWordDur;
    const latest = safeEnd - (words.length - i) * minWordDur;
    const t = clamp(acousticBoundaries[i], earliest, Math.max(earliest, latest));
    finalBounds.push(Number(t.toFixed(2)));
  }
  finalBounds.push(Number(Math.max(finalBounds[finalBounds.length - 1] + 0.08, safeEnd).toFixed(2)));

  return words.map((w, idx) => ({
    ...w,
    start: finalBounds[idx],
    end: finalBounds[idx + 1],
  }));
}

/**
 * Forced-aligns caption lines and word boundaries to real PCM acoustic voice activity:
 *  1. Detects & corrects systematic AI latency offset / linear drift via VAD cross-correlation
 *  2. Matches each line onto nearby real voiced islands within +/-0.85s (trimming leading & trailing dead air)
 *  3. Places every internal word boundary on voiced-energy weighted inter-word valleys + consonant onset peaks
 *  4. Guarantees strictly monotonic, non-overlapping timestamps
 */
export function alignCaptionLinesToAudioPcm(
  lines: CaptionLine[],
  samples: Float32Array,
  sampleRate: number,
  totalDurationSec = 0
): CaptionLine[] {
  if (!lines.length) return lines;
  const maxDur =
    Number.isFinite(totalDurationSec) && totalDurationSec > 0.25
      ? totalDurationSec
      : samples.length && sampleRate > 0
        ? samples.length / sampleRate
        : Infinity;

  const env = extractRmsEnvelope(samples, sampleRate, 10);
  const nonEmptyIndices = lines
    .map((l, idx) => (l.words.length > 0 ? idx : -1))
    .filter((i) => i >= 0);

  if (!nonEmptyIndices.length) return lines;

  // Pass 1: sanitize input spans
  const cleanRanges = lines.map((line) => {
    if (!line.words.length) return { start: 0, end: 0 };
    const s = Math.max(0, Math.min(maxDur === Infinity ? Infinity : maxDur - 0.15, line.words[0].start));
    const e = Math.min(maxDur, Math.max(s + 0.18, line.words[line.words.length - 1].end));
    return { start: s, end: e };
  });

  for (let i = 1; i < cleanRanges.length; i++) {
    if (!lines[i].words.length) continue;
    if (cleanRanges[i].start < cleanRanges[i - 1].end) {
      cleanRanges[i].start = cleanRanges[i - 1].end;
      cleanRanges[i].end = Math.min(
        maxDur,
        Math.max(cleanRanges[i].start + 0.18, cleanRanges[i].end)
      );
    }
  }

  if (!env || env.peakSpeech < 0.006) {
    return lines.map((line, i) => {
      if (!line.words.length) return line;
      return {
        ...line,
        words: distributeWeightedWordTimes(line.words, cleanRanges[i].start, cleanRanges[i].end),
      };
    });
  }

  // Pass 2: Compensate any global latency offset / linear drift between AI predictions and real voice
  const compensatedRanges = compensateGlobalAudioDrift(cleanRanges, lines, env, maxDur);

  const frameDur = env.frameDurationSec;
  const alignedRanges: { start: number; end: number }[] = compensatedRanges.map((r) => ({ ...r }));

  // Pass 3: Snap each phrase tightly onto its actual voiced speech island(s)
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (!line.words.length) continue;

    const prevEnd = idx > 0 ? alignedRanges[idx - 1].end : 0;
    const nextStart =
      idx < lines.length - 1 && lines[idx + 1].words.length
        ? compensatedRanges[idx + 1].start
        : maxDur;

    const origStart = Math.max(prevEnd, compensatedRanges[idx].start);
    const origEnd = Math.min(nextStart, compensatedRanges[idx].end);
    const expectedLineDur = Math.max(
      0.22,
      Math.min(
        Math.max(0.28, origEnd - origStart),
        line.words.reduce((acc, w) => acc + estimateSpokenWordWeight(w.text) * 0.25, 0) + 0.25
      )
    );
    const minLineDur = Math.min(
      Math.max(0.2, origEnd - origStart),
      Math.max(0.2, line.words.length * 0.1)
    );

    const searchStart = Math.max(prevEnd, origStart - 0.85);
    const searchEnd = Math.min(nextStart, origEnd + 0.85);

    const sfStart = clamp(Math.floor(searchStart / frameDur), 0, env.speechMask.length - 1);
    const sfEnd = clamp(Math.ceil(searchEnd / frameDur), sfStart + 1, env.speechMask.length);

    const islands = extractVoiceIslands(env, sfStart, sfEnd, 8).filter(
      (isl) => isl.endFrame - isl.startFrame >= 3
    );

    if (!islands.length) continue;

    const origMid = (origStart + origEnd) * 0.5;

    // Pick islands that overlap the line's original speech window; if none overlap directly, pick nearest island
    let overlapping = islands.filter((isl) => {
      const s = isl.startFrame * frameDur;
      const e = isl.endFrame * frameDur;
      return e >= origStart - 0.22 && s <= origEnd + 0.22;
    });

    if (!overlapping.length) {
      let nearest = islands[0];
      let bestDist = Infinity;
      for (const isl of islands) {
        const mid = ((isl.startFrame + isl.endFrame) * 0.5) * frameDur;
        const d = Math.abs(mid - origMid);
        if (d < bestDist) {
          bestDist = d;
          nearest = isl;
        }
      }
      overlapping = [nearest];
    }

    // If AI window stretched far past real voice, filter out stray islands far outside expected speech cluster
    const spanCovered =
      overlapping[overlapping.length - 1].endFrame * frameDur -
      overlapping[0].startFrame * frameDur;
    if (
      overlapping.length > 1 &&
      spanCovered > Math.max(expectedLineDur * 2.1, origEnd - origStart + 0.75)
    ) {
      overlapping.sort((a, b) => b.energySum - a.energySum);
      overlapping = [overlapping[0]];
    }

    let snappedStart = overlapping[0].startFrame * frameDur;
    let snappedEnd = overlapping[overlapping.length - 1].endFrame * frameDur;

    // If next word line collides closely (< 0.15s away) and pulled overlapping past midpoint, keep margin clean
    snappedStart = clamp(snappedStart, prevEnd, Math.max(prevEnd, nextStart - minLineDur));
    snappedEnd = clamp(snappedEnd, snappedStart + minLineDur, nextStart);

    if (snappedEnd - snappedStart >= minLineDur) {
      alignedRanges[idx] = {
        start: Number(snappedStart.toFixed(2)),
        end: Number(snappedEnd.toFixed(2)),
      };
    }
  }

  return lines.map((line, idx) => {
    if (!line.words.length) return line;
    const range = alignedRanges[idx];
    return {
      ...line,
      words: redistributeWordsOverAcousticWindow(
        line.words,
        range.start,
        range.end,
        env
      ),
    };
  });
}

/**
 * Re-balances existing caption lines using syllable weight while preserving each line's
 * overall [start, end] span and guaranteeing monotonic, non-overlapping timestamps.
 */
export function retimeCaptionLinesByWeight(
  lines: CaptionLine[],
  totalDurationSec = 0
): CaptionLine[] {
  if (!lines.length) return lines;
  const maxDur = Number.isFinite(totalDurationSec) && totalDurationSec > 0.25 ? totalDurationSec : Infinity;
  let prevEnd = 0;

  return lines.map((line) => {
    if (!line.words.length) return line;
    const rawStart = Math.max(prevEnd, line.words[0].start);
    const minSpan = Math.max(0.2, line.words.length * 0.12);
    const clampedStart = Math.min(maxDur === Infinity ? rawStart : Math.max(0, maxDur - minSpan), rawStart);
    const rawEnd = Math.max(clampedStart + minSpan, line.words[line.words.length - 1].end);
    const clampedEnd = Math.min(maxDur, rawEnd);
    const timed = distributeWeightedWordTimes(line.words, clampedStart, clampedEnd);
    prevEnd = timed[timed.length - 1].end;
    return {
      ...line,
      words: timed,
    };
  });
}
