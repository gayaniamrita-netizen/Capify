import { sanitizeLiveSinhalaTranscript } from '../../shared/sinhalaNormalizer';
import { estimateSpokenWordWeight } from './captionTiming';
import type { CaptionLine, LiveEngine, TranscriptSegment } from '../types/capify';

export function concatInt16Chunks(chunks: Int16Array[]): Int16Array {
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  const out = new Int16Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function buildTimedTranscriptSegment(
  rawText: string,
  segEngine: LiveEngine,
  prevEndSec: number,
  nowSec: number,
  observedOnsetSec: number | null,
  observedOffsetSec: number | null,
  translation?: string
): TranscriptSegment | null {
  const cleaned = sanitizeLiveSinhalaTranscript(rawText).trim();
  if (!cleaned) return null;

  const words = cleaned.split(/\s+/).filter(Boolean);
  const totalWeight = words.reduce((acc, w) => acc + estimateSpokenWordWeight(w), 0);
  const estDur = Math.max(0.45, Math.min(5.5, totalWeight * 0.24));

  const candidateEnd =
    observedOffsetSec !== null && observedOffsetSec > 0.1
      ? Math.min(nowSec, observedOffsetSec + 0.08)
      : nowSec;
  const candidateStart =
    observedOnsetSec !== null
      ? Math.max(observedOnsetSec, candidateEnd - Math.max(estDur * 1.4, 2.8))
      : candidateEnd - estDur;

  const startSec = Number(
    Math.max(prevEndSec, Math.min(candidateEnd - 0.3, candidateStart)).toFixed(2)
  );
  const maxReasonableEnd = Math.max(
    startSec + 0.45,
    Math.min(candidateEnd, startSec + estDur * 1.35)
  );
  const endSec = Number(
    (observedOffsetSec !== null
      ? Math.min(candidateEnd, maxReasonableEnd)
      : Math.max(startSec + 0.45, candidateEnd)
    ).toFixed(2)
  );

  return {
    id: `seg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    text: cleaned,
    ...(translation ? { translation: sanitizeLiveSinhalaTranscript(translation) } : {}),
    startSec,
    endSec: Math.max(Number((startSec + 0.35).toFixed(2)), endSec),
    isFinal: true,
    engine: segEngine,
  };
}

export function mergeTranscriptLinesIntoProject(
  existingLines: CaptionLine[],
  newLines: CaptionLine[],
  insertAtSec?: number
): CaptionLine[] {
  if (!newLines.length) return existingLines;
  const hasRealContent = existingLines.some(
    (l) => !l.id.startsWith('sample_') && l.words.length > 0
  );
  if (!hasRealContent && existingLines.length <= 1) {
    return newLines;
  }
  const prevEnd =
    existingLines[existingLines.length - 1]?.words.slice(-1)[0]?.end ?? 0;
  const anchorStart =
    typeof insertAtSec === 'number' && insertAtSec > prevEnd + 0.1
      ? insertAtSec
      : prevEnd + 0.25;
  const firstNewStart = newLines[0]?.words[0]?.start ?? 0;
  const offset = Math.max(0, anchorStart - firstNewStart);

  const shifted = newLines.map((line, idx) => ({
    ...line,
    id: `mic_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
    words: line.words.map((w) => ({
      ...w,
      start: Number((w.start + offset).toFixed(2)),
      end: Number((w.end + offset).toFixed(2)),
    })),
  }));

  return [...existingLines, ...shifted];
}
