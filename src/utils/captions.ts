import {
  hasBrokenSinhalaUnicode,
  normalizeSinhalaText,
  normalizeSinhalaWordTokens,
} from '../../shared/sinhalaNormalizer';
import type { CaptionLine, CaptionWord, TranscriptSegment } from '../types/capify';

export function findActiveLineAndWord(
  lines: CaptionLine[],
  time: number
): { line: CaptionLine | null; wordIndex: number } {
  const activeLine =
    lines.find((l) => {
      if (!l.words.length) return false;
      const start = l.words[0].start;
      const end = l.words[l.words.length - 1].end;
      return time >= start && time <= end + 0.15;
    }) ?? null;

  if (!activeLine) return { line: null, wordIndex: -1 };
  const wordIndex = activeLine.words.findIndex(
    (w) => time >= w.start && time <= w.end
  );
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
  const safeStart = Math.max(0, startSec);
  const safeEnd = Math.max(safeStart + tokens.length * 0.28, endSec);
  const step = (safeEnd - safeStart) / tokens.length;

  const lines: CaptionLine[] = [];
  for (let i = 0; i < tokens.length; i += wordsPerLine) {
    const chunk = tokens.slice(i, i + wordsPerLine);
    const words: CaptionWord[] = chunk.map((w, j) => {
      const globalIdx = i + j;
      return {
        text: w,
        start: Number((safeStart + globalIdx * step).toFixed(2)),
        end: Number((safeStart + (globalIdx + 1) * step).toFixed(2)),
      };
    });
    lines.push({
      id: `l_live_${lines.length + 1}_${Math.floor(safeStart * 100)}`,
      behindPerson: false,
      muted: false,
      words,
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
  finals.forEach((seg) => {
    const segLines = transcriptTextToLines(
      seg.text,
      seg.startSec,
      seg.endSec,
      wordsPerLine
    );
    lines.push(...segLines);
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
  const lineEnd = Math.max(lineStart + newTokens.length * 0.16, line.words[line.words.length - 1].end);
  const span = Math.max(0.25, lineEnd - lineStart);
  const step = span / newTokens.length;

  return {
    ...line,
    words: newTokens.map((tok, idx) => {
      const matchedOld =
        line.words[Math.min(line.words.length - 1, Math.floor((idx / newTokens.length) * line.words.length))];
      return {
        text: tok,
        start: Number((lineStart + idx * step).toFixed(2)),
        end: Number((lineStart + (idx + 1) * step).toFixed(2)),
        isBigWord: matchedOld?.isBigWord,
        emphasized: matchedOld?.emphasized,
        emphasisScore: matchedOld?.emphasisScore,
        emphasisSource: matchedOld?.emphasisSource,
        emphasisReason: matchedOld?.emphasisReason,
        voicePitchHz: matchedOld?.voicePitchHz,
        voiceEnergyDb: matchedOld?.voiceEnergyDb,
      };
    }),
  };
}

