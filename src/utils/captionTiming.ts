import {
  distributeWeightedWordTimes,
  estimateSpokenWordWeight,
} from '../../shared/timingNormalize';
import type { CaptionLine, CaptionWord } from '../types/capify';

export { distributeWeightedWordTimes, estimateSpokenWordWeight };

export interface RmsEnvelope {
  frameDurationSec: number;
  rms: Float32Array;
  noiseFloor: number;
  peakSpeech: number;
  speechThreshold: number;
  speechMask: Uint8Array;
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
 * Extracts a 10ms RMS energy envelope and an adaptive noise-floor VAD mask
 * from mono PCM samples. Pure DSP — zero DOM or WebAudio dependencies.
 */
export function extractRmsEnvelope(
  samples: Float32Array,
  sampleRate: number,
  frameMs = 10
): RmsEnvelope | null {
  if (!samples.length || sampleRate <= 0) return null;
  const frameDurationSec = frameMs / 1000;
  const hopSamples = Math.max(32, Math.round(sampleRate * frameDurationSec));
  const winSamples = Math.max(hopSamples, Math.round(sampleRate * 0.025));
  const frameCount = Math.max(1, Math.ceil(samples.length / hopSamples));
  const rms = new Float32Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    const start = f * hopSamples;
    const end = Math.min(samples.length, start + winSamples);
    const len = Math.max(1, end - start);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i];
      sumSq += s * s;
    }
    rms[f] = Math.sqrt(sumSq / len);
  }

  const sorted = new Float32Array(rms).sort();
  const noiseFloor = percentile(sorted, 0.2);
  const peakSpeech = percentile(sorted, 0.94);

  // Quiet or completely silent audio guard
  if (peakSpeech < 0.006) {
    return {
      frameDurationSec,
      rms,
      noiseFloor,
      peakSpeech,
      speechThreshold: 1,
      speechMask: new Uint8Array(frameCount),
    };
  }

  const speechThreshold = Math.max(
    noiseFloor * 2.2,
    noiseFloor + (peakSpeech - noiseFloor) * 0.13,
    0.011
  );

  // Build smoothed speech activity mask with slight pre-roll (40ms) and hangover (80ms)
  const rawActive = new Uint8Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    if (rms[f] >= speechThreshold) {
      rawActive[f] = 1;
    }
  }

  const preFrames = Math.max(1, Math.round(0.04 / frameDurationSec));
  const postFrames = Math.max(2, Math.round(0.08 / frameDurationSec));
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
    noiseFloor,
    peakSpeech,
    speechThreshold,
    speechMask,
  };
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

  // Build cumulative acoustic speech energy across [startFrame, endFrame]
  const cumEnergy = new Float64Array(spanFrames + 1);
  for (let i = 0; i < spanFrames; i++) {
    const f = startFrame + i;
    const activeWeight = env.speechMask[f]
      ? Math.max(env.rms[f], env.speechThreshold)
      : env.speechThreshold * 0.12;
    cumEnergy[i + 1] = cumEnergy[i] + activeWeight;
  }

  const totalEnergy = cumEnergy[spanFrames];
  if (totalEnergy <= 1e-9) {
    return distributeWeightedWordTimes(words, safeStart, safeEnd);
  }

  // Check if input words had meaningful non-uniform timing inside [windowStart, windowEnd]
  const rawDurations = words.map((w) => Math.max(0.05, w.end - w.start));
  const meanDur = rawDurations.reduce((a, b) => a + b, 0) / words.length;
  const maxRelDev = rawDurations.reduce(
    (mx, d) => Math.max(mx, Math.abs(d - meanDur) / Math.max(0.08, meanDur)),
    0
  );
  const hasMeaningfulAiBoundaries = words.length >= 2 && maxRelDev > 0.14;
  const aiSpan = Math.max(0.1, (words[words.length - 1].end || safeEnd) - (words[0].start || safeStart));

  const weights = words.map((w) => estimateSpokenWordWeight(w.text));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || words.length;

  const acousticBoundaries: number[] = [safeStart];
  let cumW = 0;

  for (let idx = 0; idx < words.length - 1; idx++) {
    cumW += weights[idx];
    const targetFrac = cumW / totalWeight;
    const targetEnergy = targetFrac * totalEnergy;

    // Interpolate frame index matching targetEnergy
    let frameOffset = spanFrames;
    for (let k = 1; k <= spanFrames; k++) {
      if (cumEnergy[k] >= targetEnergy) {
        const prev = cumEnergy[k - 1];
        const diff = Math.max(1e-9, cumEnergy[k] - prev);
        const sub = (targetEnergy - prev) / diff;
        frameOffset = k - 1 + sub;
        break;
      }
    }

    const acousticTime = safeStart + (frameOffset / spanFrames) * (safeEnd - safeStart);
    let blended = acousticTime;

    if (hasMeaningfulAiBoundaries) {
      const origFrac = clamp((words[idx].end - words[0].start) / aiSpan, 0, 1);
      const origScaled = safeStart + origFrac * (safeEnd - safeStart);
      blended = acousticTime * 0.65 + origScaled * 0.35;
    }

    acousticBoundaries.push(blended);
  }
  acousticBoundaries.push(safeEnd);

  // Enforce strict monotonicity & minimum readable word duration
  const minWordDur = Math.min(0.12, (safeEnd - safeStart) / (words.length * 1.4));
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
 * Aligns caption lines and word boundaries to real acoustic voice activity (PCM waveform)
 * combined with Sinhala/English syllable weights:
 *  - Trims leading/trailing dead-air silence around phrases
 *  - Snaps line start/end to nearby voice onsets within +/-0.35s without overlapping neighbors
 *  - Maps internal word boundaries via active acoustic speech energy + syllable weights
 *  - Guarantees strictly monotonic, clamped timestamps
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

  // First pass: sanitize rough windows so we know safe neighbor bounds
  const cleanRanges = lines.map((line) => {
    if (!line.words.length) return { start: 0, end: 0 };
    const s = Math.max(0, Math.min(maxDur === Infinity ? Infinity : maxDur - 0.15, line.words[0].start));
    const e = Math.min(maxDur, Math.max(s + 0.18, line.words[line.words.length - 1].end));
    return { start: s, end: e };
  });

  // Resolve any pre-existing line overlaps cleanly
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

  const frameDur = env.frameDurationSec;
  const alignedRanges: { start: number; end: number }[] = cleanRanges.map((r) => ({ ...r }));

  // Second pass: snap line onset/offset against real voice mask
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (!line.words.length) continue;

    const prevEnd = idx > 0 ? alignedRanges[idx - 1].end : 0;
    const nextStart =
      idx < lines.length - 1 && lines[idx + 1].words.length
        ? cleanRanges[idx + 1].start
        : maxDur;

    const origStart = Math.max(prevEnd, cleanRanges[idx].start);
    const origEnd = Math.min(nextStart, cleanRanges[idx].end);
    const minLineDur = Math.min(
      Math.max(0.22, origEnd - origStart),
      Math.max(0.22, line.words.length * 0.11)
    );

    const searchStart = Math.max(prevEnd, origStart - 0.35);
    const searchEnd = Math.min(nextStart, origEnd + 0.35);

    const sfStart = clamp(Math.floor(searchStart / frameDur), 0, env.speechMask.length - 1);
    const sfEnd = clamp(Math.ceil(searchEnd / frameDur), sfStart + 1, env.speechMask.length);

    let firstActiveFrame = -1;
    let lastActiveFrame = -1;
    let activeCount = 0;

    // Prefer voice activity within or immediately adjacent to original line range
    const origFStart = clamp(Math.floor(origStart / frameDur), sfStart, sfEnd - 1);
    const origFEnd = clamp(Math.ceil(origEnd / frameDur), origFStart + 1, sfEnd);

    for (let f = sfStart; f < sfEnd; f++) {
      if (env.speechMask[f]) {
        activeCount++;
        if (firstActiveFrame === -1) firstActiveFrame = f;
        lastActiveFrame = f;
      }
    }

    if (activeCount >= 3 && firstActiveFrame >= 0 && lastActiveFrame > firstActiveFrame) {
      let snappedStart = firstActiveFrame * frameDur;
      let snappedEnd = (lastActiveFrame + 1) * frameDur;

      // Keep snapped bounds realistic (don't pull across wide empty margins into unrelated words)
      if (snappedStart < origStart - 0.25) {
        // Look inside [origStart - 0.25, origFEnd] specifically
        const tightStartF = clamp(Math.floor((origStart - 0.25) / frameDur), sfStart, sfEnd - 1);
        let localFirst = -1;
        for (let f = tightStartF; f < origFEnd; f++) {
          if (env.speechMask[f]) {
            localFirst = f;
            break;
          }
        }
        if (localFirst >= 0) snappedStart = localFirst * frameDur;
      }

      if (snappedEnd > origEnd + 0.25) {
        const tightEndF = clamp(Math.ceil((origEnd + 0.25) / frameDur), origFStart + 1, sfEnd);
        let localLast = -1;
        for (let f = tightEndF - 1; f >= origFStart; f--) {
          if (env.speechMask[f]) {
            localLast = f;
            break;
          }
        }
        if (localLast >= 0) snappedEnd = (localLast + 1) * frameDur;
      }

      snappedStart = clamp(snappedStart, prevEnd, Math.max(prevEnd, origEnd - minLineDur));
      snappedEnd = clamp(snappedEnd, snappedStart + minLineDur, nextStart);

      if (snappedEnd - snappedStart >= minLineDur) {
        alignedRanges[idx] = {
          start: Number(snappedStart.toFixed(2)),
          end: Number(snappedEnd.toFixed(2)),
        };
      }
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
