import {
  hasBrokenSinhalaUnicode,
  normalizeSinhalaText,
  normalizeSinhalaWordTokens,
} from '../../shared/sinhalaNormalizer';
import {
  distributeWeightedWordTimes,
  estimateSpokenWordWeight,
} from '../../shared/timingNormalize';
import type { CaptionLine, CaptionWord, TranscriptSegment } from '../types/capify';

/**
 * Resolves the index of the single currently active caption line at `time`,
 * yielding immediately when the next line starts (preventing the +0.15s tail from delaying line N+1).
 */
export function findActiveCaptionLineIndex(
  lines: CaptionLine[],
  time: number
): number {
  if (!lines.length) return -1;

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.words.length) continue;
    const start = l.words[0].start;
    const end = l.words[l.words.length - 1].end;
    let nextStart: number | undefined;
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].words.length > 0) {
        nextStart = lines[j].words[0].start;
        break;
      }
    }
    const tailEnd = end + 0.08;
    const effectiveEnd = nextStart !== undefined ? Math.min(tailEnd, nextStart) : tailEnd;
    if (nextStart !== undefined) {
      if (time >= start && time < nextStart && time <= effectiveEnd) {
        return i;
      }
    } else if (time >= start && time <= effectiveEnd) {
      return i;
    }
  }

  // Fallback for intentionally overlapping lines: prefer the latest line covering `time`
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (!l.words.length) continue;
    const start = l.words[0].start;
    const end = l.words[l.words.length - 1].end;
    if (time >= start && time <= end + 0.08) {
      return i;
    }
  }

  return -1;
}

/**
 * Resolves the single active word index within a line at `time`.
 * Uses exclusive upper bounds at adjacent boundaries so two words never highlight at once,
 * and bridges only tiny (<=0.09s) intra-line frame-step gaps without lingering through speech pauses.
 */
export function resolveActiveWordIndexInLine(
  words: CaptionWord[],
  time: number
): number {
  if (!words.length) return -1;

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const isLast = i === words.length - 1;
    if (isLast) {
      if (time >= w.start && time <= w.end + 0.05) {
        return i;
      }
    } else {
      const nextStart = words[i + 1].start;
      const upper = Math.min(w.end, nextStart);
      if (time >= w.start && time < upper) {
        return i;
      }
      // Hold previous word only across tiny <= 90ms frame-step gaps before next word begins
      if (nextStart > w.end && nextStart - w.end <= 0.09 && time >= w.end && time < nextStart) {
        return i;
      }
    }
  }

  return -1;
}

export function findActiveLineAndWord(
  lines: CaptionLine[],
  time: number
): { line: CaptionLine | null; wordIndex: number } {
  const lineIdx = findActiveCaptionLineIndex(lines, time);
  if (lineIdx < 0) return { line: null, wordIndex: -1 };
  const activeLine = lines[lineIdx];
  const wordIndex = resolveActiveWordIndexInLine(activeLine.words, time);
  return { line: activeLine, wordIndex };
}

export function splitLineAtWord(
  lines: CaptionLine[],
  lineId: string,
  splitIndex?: number
): CaptionLine[] {
  const idx = lines.findIndex((l) => l.id === lineId);
  if (idx < 0) return lines;
  const line = lines[idx];
  if (line.words.length < 2) return lines;

  const mid =
    splitIndex !== undefined
      ? Math.max(1, Math.min(line.words.length - 1, splitIndex))
      : Math.ceil(line.words.length / 2);

  const firstWords = line.words.slice(0, mid);
  const secondWords = line.words.slice(mid);
  const updated = [...lines];
  updated[idx] = { ...line, words: firstWords };
  updated.splice(idx + 1, 0, {
    id: `l_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    behindPerson: line.behindPerson,
    muted: false,
    words: secondWords,
  });
  return updated;
}

export function joinWithNextLine(
  lines: CaptionLine[],
  lineId: string
): CaptionLine[] {
  const idx = lines.findIndex((l) => l.id === lineId);
  if (idx < 0 || idx >= lines.length - 1) return lines;
  const updated = [...lines];
  updated[idx] = {
    ...updated[idx],
    words: [...updated[idx].words, ...updated[idx + 1].words],
  };
  updated.splice(idx + 1, 1);
  return updated;
}

export function nudgeWordTiming(
  lines: CaptionLine[],
  lineId: string,
  wordIdx: number,
  deltaStart: number,
  deltaEnd: number
): CaptionLine[] {
  return lines.map((line) => {
    if (line.id !== lineId) return line;
    const words = line.words.map((w, idx) => {
      if (idx !== wordIdx) return w;
      const nextStart = Math.max(0, Number((w.start + deltaStart).toFixed(2)));
      const nextEnd = Math.max(
        Number((nextStart + 0.1).toFixed(2)),
        Number((w.end + deltaEnd).toFixed(2))
      );
      return { ...w, start: nextStart, end: nextEnd };
    });
    return { ...line, words };
  });
}

export function computeProjectDuration(
  lines: CaptionLine[],
  mediaDuration = 0
): number {
  let maxEnd = 5;
  for (const l of lines) {
    for (const w of l.words) {
      if (w.end > maxEnd) maxEnd = w.end;
    }
  }
  if (Number.isFinite(mediaDuration) && mediaDuration > 0) {
    maxEnd = Math.max(maxEnd, mediaDuration);
  }
  return Number(maxEnd.toFixed(2));
}

export function transcriptTextToLines(
  text: string,
  startSec: number,
  endSec: number,
  wordsPerLine = 5
): CaptionLine[] {
  const cleanedText = normalizeSinhalaText(text || '');
  const rawTokens = cleanedText
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => ({ text: w }));
  const tokens = normalizeSinhalaWordTokens(rawTokens)
    .map((w) => w.text)
    .filter(Boolean);
  if (!tokens.length) return [];

  const safeStart = Math.max(0, Number.isFinite(startSec) ? startSec : 0);
  const totalWeight = tokens.reduce((acc, t) => acc + estimateSpokenWordWeight(t), 0) || tokens.length;
  const minDur = Math.max(0.25, totalWeight * 0.22);
  const safeEnd = Math.max(safeStart + minDur, Number.isFinite(endSec) ? endSec : safeStart + minDur);

  const weightedWords = distributeWeightedWordTimes(
    tokens.map((t) => ({ text: t })),
    safeStart,
    safeEnd
  );

  const lines: CaptionLine[] = [];
  for (let i = 0; i < weightedWords.length; i += wordsPerLine) {
    const chunk: CaptionWord[] = weightedWords.slice(i, i + wordsPerLine);
    lines.push({
      id: `l_live_${lines.length + 1}_${Math.floor(safeStart * 100)}`,
      behindPerson: false,
      muted: false,
      words: chunk,
    });
  }
  return lines;
}

export function segmentsToCaptionLines(
  segments: TranscriptSegment[],
  wordsPerLine = 5
): CaptionLine[] {
  const finals = segments.filter((s) => s.text.trim().length > 0);
  const lines: CaptionLine[] = [];
  let prevEnd = 0;
  finals.forEach((seg) => {
    const clampedStart = Math.max(prevEnd, Math.max(0, seg.startSec));
    const segDur = Math.max(0.35, seg.endSec - seg.startSec);
    const clampedEnd = Math.max(clampedStart + segDur, seg.endSec);
    const segLines = transcriptTextToLines(
      seg.text,
      clampedStart,
      clampedEnd,
      wordsPerLine
    );
    if (segLines.length > 0) {
      const lastWord = segLines[segLines.length - 1].words.slice(-1)[0];
      if (lastWord) prevEnd = lastWord.end;
      lines.push(...segLines);
    }
  });
  return lines;
}

export function isPlayableMediaFile(file: { name: string; type: string }): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('video/') || mime.startsWith('audio/')) return true;
  return /\.(mp4|mov|webm|m4v|mkv|3gp|mp3|wav|m4a|aac|ogg|opus|flac)$/i.test(
    file.name || ''
  );
}

export function canDrawVideoFrame(
  hasVideoFile: boolean,
  readyState: number,
  videoWidth: number,
  videoHeight: number
): boolean {
  return Boolean(hasVideoFile && readyState >= 2 && videoWidth > 0 && videoHeight > 0);
}

export function linesNeedSinhalaNormalization(lines: CaptionLine[]): boolean {
  return lines.some((line) =>
    line.words.some(
      (w) => hasBrokenSinhalaUnicode(w.text) || normalizeSinhalaText(w.text) !== w.text
    )
  );
}

export function normalizeCaptionLines(lines: CaptionLine[]): CaptionLine[] {
  return lines.map((line) => {
    const cleanedWords = normalizeSinhalaWordTokens(line.words).map((w) => ({
      ...w,
      text: normalizeSinhalaText(w.text),
    }));
    return {
      ...line,
      words: cleanedWords.length > 0 ? cleanedWords : line.words,
    };
  });
}

export function reconcileCaptionLineText(
  line: CaptionLine,
  repairedText: string
): CaptionLine {
  const cleanText = normalizeSinhalaText(repairedText).trim();
  if (!cleanText || !line.words.length) return line;

  const newTokens = normalizeSinhalaWordTokens(
    cleanText
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => ({ text: t }))
  ).map((w) => w.text);

  if (!newTokens.length) return line;

  if (newTokens.length === line.words.length) {
    return {
      ...line,
      words: line.words.map((w, idx) => ({
        ...w,
        text: newTokens[idx],
      })),
    };
  }

  const lineStart = line.words[0].start;
  const lineEnd = Math.max(
    lineStart + newTokens.length * 0.14,
    line.words[line.words.length - 1].end
  );
  const distributed = distributeWeightedWordTimes(
    newTokens.map((tok, idx) => {
      const matchedOld =
        line.words[
          Math.min(
            line.words.length - 1,
            Math.floor((idx / newTokens.length) * line.words.length)
          )
        ];
      return {
        text: tok,
        isBigWord: matchedOld?.isBigWord,
        emphasized: matchedOld?.emphasized,
        emphasisScore: matchedOld?.emphasisScore,
        emphasisSource: matchedOld?.emphasisSource,
        emphasisReason: matchedOld?.emphasisReason,
        voicePitchHz: matchedOld?.voicePitchHz,
        voiceEnergyDb: matchedOld?.voiceEnergyDb,
      };
    }),
    lineStart,
    lineEnd
  );

  return {
    ...line,
    words: distributed,
  };
}

