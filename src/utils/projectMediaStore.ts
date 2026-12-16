import type { AspectRatio } from '../types/capify';
import {
  isAudioMimeOrName,
  isVideoMimeOrName,
  resolveStoredMediaSlots,
} from './mediaSlots';

export { isAudioMimeOrName, isVideoMimeOrName, resolveStoredMediaSlots };

export interface StoredProjectMedia {
  projectId: string;
  blob?: Blob;
  fileName: string;
  mimeType: string;
  durationSec: number;
  thumbnailDataUrl?: string;
  updatedAt: string;
  videoBlob?: Blob;
  videoFileName?: string;
  videoMimeType?: string;
  videoDurationSec?: number;
  audioBlob?: Blob;
  audioFileName?: string;
  audioMimeType?: string;
  audioDurationSec?: number;
}

export interface ProjectMediaPreview {
  projectId: string;
  fileName: string;
  mimeType: string;
  durationSec: number;
  thumbnailDataUrl?: string;
  updatedAt: string;
  hasVideo?: boolean;
  hasAudio?: boolean;
  videoFileName?: string;
  videoDurationSec?: number;
  audioFileName?: string;
  audioDurationSec?: number;
}

const DB_NAME = 'capify_project_media_v1';
const STORE_NAME = 'project_media';
const DB_VERSION = 1;

function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'projectId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function buildPreviewFromRecord(record: StoredProjectMedia): ProjectMediaPreview {
  const slots = resolveStoredMediaSlots(record);
  const primary = slots.video || slots.audio;
  return {
    projectId: record.projectId,
    fileName: primary?.fileName || record.fileName,
    mimeType: primary?.mimeType || record.mimeType,
    durationSec: slots.durationSec,
    thumbnailDataUrl: slots.video ? record.thumbnailDataUrl : undefined,
    updatedAt: record.updatedAt,
    hasVideo: Boolean(slots.video),
    hasAudio: Boolean(slots.audio),
    videoFileName: slots.video?.fileName,
    videoDurationSec: slots.video?.durationSec,
    audioFileName: slots.audio?.fileName,
    audioDurationSec: slots.audio?.durationSec,
  };
}

export async function extractVideoPreviewMetadata(
  blob: Blob,
  fileName = 'video.mp4',
  _aspectRatio?: AspectRatio
): Promise<{ durationSec: number; thumbnailDataUrl?: string }> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return { durationSec: 0 };
  }

  const isVideo = isVideoMimeOrName(blob.type || '', fileName);
  const objUrl = URL.createObjectURL(blob);

  try {
    if (!isVideo) {
      const durationSec = await new Promise<number>((resolve) => {
        const audio = document.createElement('audio');
        audio.preload = 'metadata';
        audio.src = objUrl;
        const timer = window.setTimeout(() => resolve(0), 3000);
        audio.onloadedmetadata = () => {
          clearTimeout(timer);
          resolve(Number.isFinite(audio.duration) ? audio.duration : 0);
        };
        audio.onerror = () => {
          clearTimeout(timer);
          resolve(0);
        };
      });
      return { durationSec };
    }

    return await new Promise<{ durationSec: number; thumbnailDataUrl?: string }>(
      (resolve) => {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.src = objUrl;

        let settled = false;
        const finish = (durationSec: number, thumbnailDataUrl?: string) => {
          if (settled) return;
          settled = true;
          clearTimeout(hardTimer);
          video.onloadedmetadata = null;
          video.onseeked = null;
          video.onloadeddata = null;
          video.onerror = null;
          video.pause();
          video.removeAttribute('src');
          video.load();
          resolve({ durationSec, thumbnailDataUrl });
        };

        const captureFrame = (dur: number) => {
          try {
            const vw = video.videoWidth || 0;
            const vh = video.videoHeight || 0;
            if (!vw || !vh) {
              finish(dur);
              return;
            }
            const maxDim = 480;
            const scale = Math.min(1, maxDim / Math.max(vw, vh));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(64, Math.round(vw * scale));
            canvas.height = Math.max(64, Math.round(vh * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              finish(dur);
              return;
            }
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            let dataUrl = canvas.toDataURL('image/webp', 0.82);
            if (!dataUrl || !dataUrl.startsWith('data:image/')) {
              dataUrl = canvas.toDataURL('image/jpeg', 0.82);
            }
            finish(dur, dataUrl);
          } catch {
            finish(dur);
          }
        };

        const hardTimer = window.setTimeout(() => {
          const dur = Number.isFinite(video.duration) ? video.duration : 0;
          if (video.readyState >= 2) {
            captureFrame(dur);
          } else {
            finish(dur);
          }
        }, 3500);

        video.onloadedmetadata = () => {
          const dur = Number.isFinite(video.duration) ? video.duration : 0;
          const seekTarget = dur > 0.4 ? Math.min(0.8, dur * 0.15) : 0;
          if (seekTarget > 0) {
            try {
              video.currentTime = seekTarget;
              return;
            } catch {
              // fallback to loadeddata
            }
          }
          if (video.readyState >= 2) {
            captureFrame(dur);
          }
        };

        video.onseeked = () => {
          const dur = Number.isFinite(video.duration) ? video.duration : 0;
          captureFrame(dur);
        };

        video.onloadeddata = () => {
          const dur = Number.isFinite(video.duration) ? video.duration : 0;
          if (dur <= 0.4 || video.currentTime === 0) {
            captureFrame(dur);
          }
        };

        video.onerror = () => finish(0);
      }
    );
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

async function putProjectMediaRecord(record: StoredProjectMedia): Promise<void> {
  const db = await openMediaDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveProjectMedia(
  projectId: string,
  fileOrBlob: Blob,
  meta?: {
    fileName?: string;
    mimeType?: string;
    durationSec?: number;
    thumbnailDataUrl?: string;
    slot?: 'video' | 'audio' | 'auto';
    replaceAll?: boolean;
  }
): Promise<ProjectMediaPreview | null> {
  if (!projectId) return null;
  const fallbackName = isAudioMimeOrName(fileOrBlob.type || '', '')
    ? 'uploaded_audio.mp3'
    : 'uploaded_video.mp4';
  const fileName =
    meta?.fileName ||
    (fileOrBlob instanceof File ? fileOrBlob.name : '') ||
    fallbackName;
  const mimeType =
    meta?.mimeType ||
    fileOrBlob.type ||
    (isAudioMimeOrName('', fileName) ? 'audio/mpeg' : 'video/mp4');

  const resolvedSlot: 'video' | 'audio' =
    meta?.slot === 'video'
      ? 'video'
      : meta?.slot === 'audio'
        ? 'audio'
        : isAudioMimeOrName(mimeType, fileName)
          ? 'audio'
          : 'video';

  let durationSec = meta?.durationSec ?? 0;
  let thumbnailDataUrl = meta?.thumbnailDataUrl;

  if (!durationSec || (resolvedSlot === 'video' && !thumbnailDataUrl)) {
    const extracted = await extractVideoPreviewMetadata(fileOrBlob, fileName);
    if (!durationSec && extracted.durationSec > 0) {
      durationSec = extracted.durationSec;
    }
    if (resolvedSlot === 'video' && !thumbnailDataUrl && extracted.thumbnailDataUrl) {
      thumbnailDataUrl = extracted.thumbnailDataUrl;
    }
  }

  const existing = await loadProjectMedia(projectId);
  const existingSlots = resolveStoredMediaSlots(existing);
  const nextVideo =
    resolvedSlot === 'video'
      ? {
          blob: fileOrBlob,
          fileName,
          mimeType,
          durationSec,
        }
      : meta?.replaceAll
        ? null
        : existingSlots.video;
  const nextAudio =
    resolvedSlot === 'audio'
      ? {
          blob: fileOrBlob,
          fileName,
          mimeType,
          durationSec,
        }
      : meta?.replaceAll
        ? null
        : existingSlots.audio;

  const primary = nextVideo || nextAudio;
  const combinedDuration = Math.max(
    nextVideo?.durationSec || 0,
    nextAudio?.durationSec || 0,
    durationSec
  );

  const record: StoredProjectMedia = {
    projectId,
    blob: primary?.blob,
    fileName: primary?.fileName || fileName,
    mimeType: primary?.mimeType || mimeType,
    durationSec: combinedDuration,
    thumbnailDataUrl:
      resolvedSlot === 'video'
        ? thumbnailDataUrl
        : nextVideo
          ? existing?.thumbnailDataUrl
          : undefined,
    updatedAt: new Date().toISOString(),
    videoBlob: nextVideo?.blob,
    videoFileName: nextVideo?.fileName,
    videoMimeType: nextVideo?.mimeType,
    videoDurationSec: nextVideo?.durationSec,
    audioBlob: nextAudio?.blob,
    audioFileName: nextAudio?.fileName,
    audioMimeType: nextAudio?.mimeType,
    audioDurationSec: nextAudio?.durationSec,
  };

  await putProjectMediaRecord(record);
  return buildPreviewFromRecord(record);
}

export async function removeProjectMediaSlot(
  projectId: string,
  slot: 'video' | 'audio'
): Promise<ProjectMediaPreview | null> {
  if (!projectId) return null;
  const existing = await loadProjectMedia(projectId);
  if (!existing) return null;
  const slots = resolveStoredMediaSlots(existing);
  const nextVideo = slot === 'video' ? null : slots.video;
  const nextAudio = slot === 'audio' ? null : slots.audio;

  if (!nextVideo && !nextAudio) {
    await deleteProjectMedia(projectId);
    return null;
  }

  const primary = nextVideo || nextAudio!;
  const record: StoredProjectMedia = {
    projectId,
    blob: primary.blob,
    fileName: primary.fileName,
    mimeType: primary.mimeType,
    durationSec: Math.max(nextVideo?.durationSec || 0, nextAudio?.durationSec || 0),
    thumbnailDataUrl: nextVideo ? existing.thumbnailDataUrl : undefined,
    updatedAt: new Date().toISOString(),
    videoBlob: nextVideo?.blob,
    videoFileName: nextVideo?.fileName,
    videoMimeType: nextVideo?.mimeType,
    videoDurationSec: nextVideo?.durationSec,
    audioBlob: nextAudio?.blob,
    audioFileName: nextAudio?.fileName,
    audioMimeType: nextAudio?.mimeType,
    audioDurationSec: nextAudio?.durationSec,
  };

  await putProjectMediaRecord(record);
  return buildPreviewFromRecord(record);
}

export async function loadProjectMedia(
  projectId: string
): Promise<StoredProjectMedia | null> {
  if (!projectId) return null;
  const db = await openMediaDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(projectId);
      req.onsuccess = () => resolve((req.result as StoredProjectMedia) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listProjectMediaPreviews(): Promise<
  Record<string, ProjectMediaPreview>
> {
  const db = await openMediaDb();
  if (!db) return {};

  return new Promise((resolve) => {
    const map: Record<string, ProjectMediaPreview> = {};
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve(map);
          return;
        }
        const val = cursor.value as StoredProjectMedia;
        if (val?.projectId) {
          map[val.projectId] = buildPreviewFromRecord(val);
        }
        cursor.continue();
      };
      req.onerror = () => resolve(map);
    } catch {
      resolve(map);
    }
  });
}

export async function deleteProjectMedia(projectId: string): Promise<void> {
  if (!projectId) return;
  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
