export type ProjectMediaMode = 'none' | 'audio-only' | 'video-only' | 'video-and-audio';

export interface MediaSlotRef {
  blob: Blob;
  fileName: string;
  mimeType: string;
  durationSec: number;
}

export interface StoredMediaLike {
  blob?: Blob;
  fileName?: string;
  mimeType?: string;
  durationSec?: number;
  thumbnailDataUrl?: string;
  videoBlob?: Blob;
  videoFileName?: string;
  videoMimeType?: string;
  videoDurationSec?: number;
  audioBlob?: Blob;
  audioFileName?: string;
  audioMimeType?: string;
  audioDurationSec?: number;
}

export interface ResolvedMediaSlots {
  video: MediaSlotRef | null;
  audio: MediaSlotRef | null;
  mode: ProjectMediaMode;
  durationSec: number;
}

export function isAudioMimeOrName(mimeType = '', fileName = ''): boolean {
  const m = mimeType.toLowerCase().trim();
  if (m.startsWith('audio/')) return true;
  if (m.startsWith('video/')) return false;
  return /\.(mp3|wav|m4a|aac|ogg|opus|flac|wma)$/i.test(fileName || '');
}

export function isVideoMimeOrName(mimeType = '', fileName = ''): boolean {
  const m = mimeType.toLowerCase().trim();
  if (m.startsWith('video/')) return true;
  if (m.startsWith('audio/')) return false;
  return /\.(mp4|mov|webm|m4v|mkv|3gp|ogv)$/i.test(fileName || '');
}

export function resolveStoredMediaSlots(
  record: StoredMediaLike | null | undefined
): ResolvedMediaSlots {
  if (!record) {
    return { video: null, audio: null, mode: 'none', durationSec: 0 };
  }

  let video: MediaSlotRef | null = record.videoBlob
    ? {
        blob: record.videoBlob,
        fileName: record.videoFileName || record.fileName || 'video.mp4',
        mimeType: record.videoMimeType || record.videoBlob.type || 'video/mp4',
        durationSec: record.videoDurationSec ?? record.durationSec ?? 0,
      }
    : null;

  let audio: MediaSlotRef | null = record.audioBlob
    ? {
        blob: record.audioBlob,
        fileName: record.audioFileName || record.fileName || 'audio.mp3',
        mimeType: record.audioMimeType || record.audioBlob.type || 'audio/mpeg',
        durationSec: record.audioDurationSec ?? record.durationSec ?? 0,
      }
    : null;

  // Backward compatibility with legacy single-blob records
  if (!video && !audio && record.blob) {
    const legacyMime = record.mimeType || record.blob.type || '';
    const legacyName = record.fileName || '';
    if (isAudioMimeOrName(legacyMime, legacyName)) {
      audio = {
        blob: record.blob,
        fileName: legacyName || 'audio.mp3',
        mimeType: legacyMime || 'audio/mpeg',
        durationSec: record.durationSec ?? 0,
      };
    } else {
      video = {
        blob: record.blob,
        fileName: legacyName || 'video.mp4',
        mimeType: legacyMime || 'video/mp4',
        durationSec: record.durationSec ?? 0,
      };
    }
  }

  const mode: ProjectMediaMode =
    video && audio
      ? 'video-and-audio'
      : video
        ? 'video-only'
        : audio
          ? 'audio-only'
          : 'none';

  const durationSec = Math.max(
    video?.durationSec || 0,
    audio?.durationSec || 0,
    record.durationSec || 0
  );

  return { video, audio, mode, durationSec };
}

/**
 * Computes the video playback timestamp for timeline `t`.
 * When a shorter B-roll video is paired with a longer dedicated uploaded audio track,
 * wraps the video cleanly instead of freezing on the last frame mid-audio.
 */
export function computeSyncedVideoTime(
  timelineSec: number,
  videoDurationSec: number,
  hasSeparateAudioTrack: boolean
): number {
  const safeT = Number.isFinite(timelineSec) ? Math.max(0, timelineSec) : 0;
  if (!Number.isFinite(videoDurationSec) || videoDurationSec <= 0) {
    return safeT;
  }
  if (hasSeparateAudioTrack && safeT >= videoDurationSec && videoDurationSec > 0.25) {
    return Number((safeT % videoDurationSec).toFixed(3));
  }
  return Math.min(safeT, Math.max(0, videoDurationSec - 0.02));
}

export function downsampleWaveformBars(
  samples: Float32Array,
  barCount = 96
): number[] {
  const count = Math.max(8, Math.min(360, Math.round(barCount)));
  if (!samples || samples.length === 0) {
    return Array.from({ length: count }, (_, i) =>
      Number((0.24 + Math.abs(Math.sin(i * 0.45)) * 0.55).toFixed(3))
    );
  }

  const step = Math.max(1, Math.floor(samples.length / count));
  const peaks: number[] = [];
  let maxPeak = 0.001;
  for (let b = 0; b < count; b++) {
    const start = b * step;
    const end = Math.min(samples.length, start + step);
    let sumSq = 0;
    let n = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i];
      sumSq += s * s;
      n++;
    }
    const rms = n > 0 ? Math.sqrt(sumSq / n) : 0;
    if (rms > maxPeak) maxPeak = rms;
    peaks.push(rms);
  }

  return peaks.map((p) => Number(Math.max(0.12, Math.min(1, p / maxPeak)).toFixed(3)));
}
