import type { CaptionLine } from '../types/capify';

export interface ExportDurationInput {
  projectDurationSec: number;
  videoElementDurationSec?: number;
  lines?: CaptionLine[];
  hasVideoFile?: boolean;
}

export interface ExportPlaybackStateInput {
  hasVideoEl: boolean;
  videoPlaying: boolean;
  videoEnded: boolean;
  videoCurrentTime: number;
  elapsedMs: number;
  targetDurationSec: number;
}

export interface ExportPlaybackState {
  currentTimeSec: number;
  progress: number;
  shouldStop: boolean;
}

export function getLinesMaxEndSec(lines: CaptionLine[] = []): number {
  let maxEnd = 0;
  for (const line of lines) {
    for (const word of line.words) {
      if (Number.isFinite(word.end) && word.end > maxEnd) {
        maxEnd = word.end;
      }
    }
  }
  return maxEnd;
}

export function computeExportTargetDurationSec({
  projectDurationSec,
  videoElementDurationSec = 0,
  lines = [],
  hasVideoFile = false,
}: ExportDurationInput): number {
  const safeVideoDur =
    Number.isFinite(videoElementDurationSec) && videoElementDurationSec > 0
      ? videoElementDurationSec
      : 0;
  const safeProjectDur =
    Number.isFinite(projectDurationSec) && projectDurationSec > 0
      ? projectDurationSec
      : 0;
  const linesEnd = getLinesMaxEndSec(lines);

  if (hasVideoFile && safeVideoDur > 0) {
    // Always preserve the full uploaded video length (never cap at 4.5s or 45s)
    return Number(Math.max(0.5, safeVideoDur, linesEnd).toFixed(3));
  }

  return Number(Math.max(1, safeVideoDur, safeProjectDur, linesEnd).toFixed(3));
}

export function computeExportPlaybackState({
  hasVideoEl,
  videoPlaying,
  videoEnded,
  videoCurrentTime,
  elapsedMs,
  targetDurationSec,
}: ExportPlaybackStateInput): ExportPlaybackState {
  const safeTarget = Math.max(0.5, targetDurationSec);
  const safeElapsedSec = Math.max(0, elapsedMs / 1000);
  const safeVideoTime = Number.isFinite(videoCurrentTime)
    ? Math.max(0, videoCurrentTime)
    : 0;

  const rawTime =
    hasVideoEl && videoPlaying && !videoEnded
      ? safeVideoTime
      : hasVideoEl && videoEnded
        ? Math.max(safeVideoTime, safeTarget)
        : safeElapsedSec;

  const currentTimeSec = Math.min(safeTarget, rawTime);
  const progress = Math.min(1, Math.max(0, currentTimeSec / safeTarget));

  const reachedEndByTime =
    currentTimeSec >= safeTarget - 0.025 && safeElapsedSec >= safeTarget - 0.15;
  const reachedEndByVideo =
    hasVideoEl && videoEnded && safeVideoTime >= Math.max(0, safeTarget - 0.5);
  const safetyTimeoutReached = elapsedMs >= safeTarget * 1000 + 1200;

  const shouldStop = reachedEndByTime || reachedEndByVideo || safetyTimeoutReached;

  return {
    currentTimeSec,
    progress,
    shouldStop,
  };
}

export function formatExportSeconds(sec: number): string {
  const safe = Number.isFinite(sec) ? Math.max(0, sec) : 0;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}
