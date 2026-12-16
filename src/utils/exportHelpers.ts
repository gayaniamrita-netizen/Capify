import type { CaptionLine } from '../types/capify';

export interface ExportDurationInput {
  projectDurationSec: number;
  videoElementDurationSec?: number;
  audioElementDurationSec?: number;
  lines?: CaptionLine[];
  hasVideoFile?: boolean;
  hasAudioFile?: boolean;
}

export interface ExportPlaybackStateInput {
  hasVideoEl: boolean;
  videoPlaying: boolean;
  videoEnded: boolean;
  videoCurrentTime: number;
  hasAudioEl?: boolean;
  audioPlaying?: boolean;
  audioEnded?: boolean;
  audioCurrentTime?: number;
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
  audioElementDurationSec = 0,
  lines = [],
  hasVideoFile = false,
  hasAudioFile = false,
}: ExportDurationInput): number {
  const safeVideoDur =
    Number.isFinite(videoElementDurationSec) && videoElementDurationSec > 0
      ? videoElementDurationSec
      : 0;
  const safeAudioDur =
    Number.isFinite(audioElementDurationSec) && audioElementDurationSec > 0
      ? audioElementDurationSec
      : 0;
  const safeProjectDur =
    Number.isFinite(projectDurationSec) && projectDurationSec > 0
      ? projectDurationSec
      : 0;
  const linesEnd = getLinesMaxEndSec(lines);

  if ((hasVideoFile && safeVideoDur > 0) || (hasAudioFile && safeAudioDur > 0)) {
    // Always preserve the full uploaded audio/video length
    return Number(
      Math.max(0.5, safeVideoDur, safeAudioDur, linesEnd).toFixed(3)
    );
  }

  return Number(
    Math.max(1, safeVideoDur, safeAudioDur, safeProjectDur, linesEnd).toFixed(3)
  );
}

export function computeExportPlaybackState({
  hasVideoEl,
  videoPlaying,
  videoEnded,
  videoCurrentTime,
  hasAudioEl = false,
  audioPlaying = false,
  audioEnded = false,
  audioCurrentTime = 0,
  elapsedMs,
  targetDurationSec,
}: ExportPlaybackStateInput): ExportPlaybackState {
  const safeTarget = Math.max(0.5, targetDurationSec);
  const safeElapsedSec = Math.max(0, elapsedMs / 1000);
  const safeVideoTime = Number.isFinite(videoCurrentTime)
    ? Math.max(0, videoCurrentTime)
    : 0;
  const safeAudioTime = Number.isFinite(audioCurrentTime)
    ? Math.max(0, audioCurrentTime)
    : 0;

  let rawTime = safeElapsedSec;
  if (hasAudioEl && audioPlaying && !audioEnded) {
    rawTime = safeAudioTime;
  } else if (hasVideoEl && videoPlaying && !videoEnded) {
    rawTime = safeVideoTime;
  } else if (hasAudioEl && audioEnded) {
    rawTime = Math.max(safeAudioTime, safeTarget);
  } else if (hasVideoEl && videoEnded && !hasAudioEl) {
    rawTime = Math.max(safeVideoTime, safeTarget);
  }

  const currentTimeSec = Math.min(safeTarget, rawTime);
  const progress = Math.min(1, Math.max(0, currentTimeSec / safeTarget));

  const reachedEndByTime =
    currentTimeSec >= safeTarget - 0.025 && safeElapsedSec >= safeTarget - 0.15;
  const reachedEndByAudio =
    hasAudioEl && audioEnded && safeAudioTime >= Math.max(0, safeTarget - 0.5);
  const reachedEndByVideo =
    hasVideoEl &&
    !hasAudioEl &&
    videoEnded &&
    safeVideoTime >= Math.max(0, safeTarget - 0.5);
  const safetyTimeoutReached = elapsedMs >= safeTarget * 1000 + 1200;

  const shouldStop =
    reachedEndByTime ||
    reachedEndByAudio ||
    reachedEndByVideo ||
    safetyTimeoutReached;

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

export type ExportVideoFormat = 'mp4' | 'webm';

export interface RecorderFormatPlan {
  mimeType: string;
  needsServerMp4Transcode: boolean;
  outputExt: ExportVideoFormat;
}

export function selectRecorderMimeType(
  preferredFormat: ExportVideoFormat,
  hasAudioTrack: boolean,
  isTypeSupported: (mime: string) => boolean
): RecorderFormatPlan {
  const mp4Candidates = hasAudioTrack
    ? [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4;codecs=h264,aac',
        'video/mp4',
      ]
    : ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=h264', 'video/mp4'];

  const webmCandidates = hasAudioTrack
    ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

  if (preferredFormat === 'mp4') {
    const nativeMp4 = mp4Candidates.find((m) => isTypeSupported(m));
    if (nativeMp4) {
      return {
        mimeType: nativeMp4,
        needsServerMp4Transcode: false,
        outputExt: 'mp4',
      };
    }
    const webmMime = webmCandidates.find((m) => isTypeSupported(m)) || '';
    return {
      mimeType: webmMime,
      needsServerMp4Transcode: true,
      outputExt: 'mp4',
    };
  }

  const webmMime = webmCandidates.find((m) => isTypeSupported(m)) || '';
  return {
    mimeType: webmMime,
    needsServerMp4Transcode: false,
    outputExt: 'webm',
  };
}

