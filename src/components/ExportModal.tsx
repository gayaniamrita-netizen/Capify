import React, { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { SITE_MEDIA } from '../constants/mediaAssets';
import { buildSubtitleFile } from '../utils/sinhala';
import { drawEditorFrame } from '../utils/canvasRenderer';
import {
  computeExportPlaybackState,
  computeExportTargetDurationSec,
  formatExportSeconds,
  selectRecorderMimeType,
  type ExportVideoFormat,
} from '../utils/exportHelpers';
import { computeSyncedVideoTime } from '../utils/mediaSlots';
import { resolveVideoSourceTimeForTimeline } from '../utils/timelineHelpers';
import type { AspectRatio, Project } from '../types/capify';

export function resolveExportDimensions(
  aspectRatio: AspectRatio,
  quality: '720p' | '1080p' | '2K' | '4K'
): { w: number; h: number } {
  const shortSide =
    quality === '4K' ? 2160 : quality === '2K' ? 1440 : quality === '1080p' ? 1080 : 720;
  if (aspectRatio === '9:16') {
    return { w: shortSide, h: Math.round((shortSide * 16) / 9) };
  }
  if (aspectRatio === '1:1') {
    return { w: shortSide, h: shortSide };
  }
  return { w: Math.round((shortSide * 16) / 9), h: shortSide };
}

interface ExportModalProps {
  project: Project;
  duration: number;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  hasVideoFile: boolean;
  hasAudioFile: boolean;
  onClose: () => void;
  onToast: (msg: string, type?: 'info' | 'error') => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  project,
  duration,
  canvasRef,
  videoRef,
  audioRef,
  hasVideoFile,
  hasAudioFile,
  onClose,
  onToast,
}) => {
  const [tab, setTab] = useState<'video' | 'subtitles'>('video');
  const [exportFormat, setExportFormat] = useState<ExportVideoFormat>('mp4');
  const [quality, setQuality] = useState<'720p' | '1080p' | '2K' | '4K'>('1080p');
  const [bgMode, setBgMode] = useState<'video' | 'green' | 'blue'>('video');
  const [offset, setOffset] = useState(0);
  const [rendering, setRendering] = useState(false);
  const [convertingMp4, setConvertingMp4] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [targetSec, setTargetSec] = useState(() =>
    computeExportTargetDurationSec({
      projectDurationSec: duration,
      videoElementDurationSec: videoRef.current?.duration,
      audioElementDurationSec: audioRef.current?.duration,
      lines: project.lines,
      hasVideoFile,
      hasAudioFile,
    })
  );
  const cleanupRef = useRef<(() => void) | null>(null);
  const cancelRenderRef = useRef<(() => void) | null>(null);
  const cancelledRef = useRef(false);
  const sampleBgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = new Image();
    img.decoding = 'async';
    img.onerror = () => {
      if (img.src && !img.src.endsWith(SITE_MEDIA.heroKitchen.fallback)) {
        img.src = SITE_MEDIA.heroKitchen.fallback;
      }
    };
    img.src = SITE_MEDIA.heroKitchen.webp;
    sampleBgRef.current = img;
    return () => {
      cancelledRef.current = true;
      cancelRenderRef.current?.();
      cancelRenderRef.current = null;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const downloadSubs = (format: 'srt' | 'fm' | 'vtt' | 'txt') => {
    const content = buildSubtitleFile(project.lines, format, offset);
    const ext = format === 'fm' ? 'srt' : format;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/\s+/g, '_')}${format === 'fm' ? '_FM' : ''}.${ext}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    onToast(`Downloaded ${a.download}`);
  };

  const handleCancelRendering = () => {
    cancelledRef.current = true;
    cancelRenderRef.current?.();
    cancelRenderRef.current = null;
    cleanupRef.current?.();
    cleanupRef.current = null;
    setRendering(false);
    setConvertingMp4(false);
    setProgress(0);
    setElapsedSec(0);
    onToast('Video export cancelled');
  };

  const startVideoExport = async () => {
    const previewCanvas = canvasRef.current;
    const dims = resolveExportDimensions(project.aspectRatio, quality);
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = dims.w;
    exportCanvas.height = dims.h;

    if (
      !previewCanvas ||
      typeof exportCanvas.captureStream !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      onToast('Browser video recording not supported here — exporting SRT instead', 'error');
      downloadSubs('srt');
      return;
    }

    cancelledRef.current = false;
    setRendering(true);
    setProgress(0);
    setElapsedSec(0);

    // Paint initial frame synchronously before starting captureStream
    drawEditorFrame(
      exportCanvas,
      project,
      0,
      videoRef.current,
      hasVideoFile,
      bgMode === 'video' ? null : bgMode,
      sampleBgRef.current,
      hasAudioFile
    );

    const canvasStream = exportCanvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    let exportVideo: HTMLVideoElement | null = null;
    let exportAudio: HTMLAudioElement | null = null;
    let exportAudioCtx: AudioContext | null = null;
    let hasAudioTrack = false;
    let rafId = 0;
    let backupTimerId = 0;
    let stopped = false;

    const videoSourceUrl = videoRef.current?.currentSrc || videoRef.current?.src || '';
    const audioSourceUrl = audioRef.current?.currentSrc || audioRef.current?.src || '';

    const ensureAudioContext = async () => {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtxCtor) return null;
      if (!exportAudioCtx) {
        exportAudioCtx = new AudioCtxCtor();
      }
      if (exportAudioCtx.state === 'suspended') {
        await exportAudioCtx.resume().catch(() => {});
      }
      return exportAudioCtx;
    };

    const closeAudioContext = () => {
      if (exportAudioCtx) {
        exportAudioCtx.close().catch(() => {});
        exportAudioCtx = null;
      }
    };

    if (hasVideoFile && videoSourceUrl) {
      try {
        exportVideo = document.createElement('video');
        exportVideo.src = videoSourceUrl;
        exportVideo.playsInline = true;
        exportVideo.preload = 'auto';
        exportVideo.loop = false;
        exportVideo.muted = hasAudioFile && Boolean(audioSourceUrl);
        exportVideo.volume = exportVideo.muted ? 0 : 1;
        exportVideo.load();

        await new Promise<void>((resolve) => {
          if (!exportVideo) {
            resolve();
            return;
          }
          if (exportVideo.readyState >= 2 && Number.isFinite(exportVideo.duration) && exportVideo.duration > 0) {
            resolve();
            return;
          }
          const timer = window.setTimeout(() => resolve(), 6000);
          let metaReady = Number.isFinite(exportVideo.duration) && exportVideo.duration > 0;
          let frameReady = exportVideo.readyState >= 2;
          const checkReady = () => {
            if (metaReady && frameReady) {
              clearTimeout(timer);
              resolve();
            }
          };
          exportVideo.onloadedmetadata = () => {
            metaReady = true;
            checkReady();
          };
          exportVideo.oncanplay = () => {
            frameReady = true;
            checkReady();
          };
          exportVideo.onloadeddata = () => {
            frameReady = true;
            checkReady();
          };
          exportVideo.onerror = () => {
            clearTimeout(timer);
            resolve();
          };
        });
      } catch {
        // ignore video load error
      }
    }

    if (!cancelledRef.current && hasAudioFile && audioSourceUrl) {
      try {
        exportAudio = document.createElement('audio');
        exportAudio.src = audioSourceUrl;
        exportAudio.preload = 'auto';
        exportAudio.loop = false;
        exportAudio.muted = false;
        exportAudio.volume = 1;
        exportAudio.load();

        await new Promise<void>((resolve) => {
          if (!exportAudio) {
            resolve();
            return;
          }
          if (exportAudio.readyState >= 2 && Number.isFinite(exportAudio.duration) && exportAudio.duration > 0) {
            resolve();
            return;
          }
          const timer = window.setTimeout(() => resolve(), 5000);
          exportAudio.onloadedmetadata = () => {
            clearTimeout(timer);
            resolve();
          };
          exportAudio.oncanplay = () => {
            clearTimeout(timer);
            resolve();
          };
          exportAudio.onerror = () => {
            clearTimeout(timer);
            resolve();
          };
        });

        const ctx = await ensureAudioContext();
        if (ctx && exportAudio) {
          const srcNode = ctx.createMediaElementSource(exportAudio);
          const destNode = ctx.createMediaStreamDestination();
          srcNode.connect(destNode);
          const audioTracks = destNode.stream.getAudioTracks();
          if (audioTracks.length > 0) {
            tracks.push(...audioTracks);
            hasAudioTrack = true;
          }
        }
      } catch {
        hasAudioTrack = false;
      }
    } else if (!cancelledRef.current && exportVideo) {
      try {
        const ctx = await ensureAudioContext();
        if (ctx) {
          const srcNode = ctx.createMediaElementSource(exportVideo);
          const destNode = ctx.createMediaStreamDestination();
          srcNode.connect(destNode);
          const audioTracks = destNode.stream.getAudioTracks();
          if (audioTracks.length > 0) {
            tracks.push(...audioTracks);
            hasAudioTrack = true;
          }
        }

        if (!hasAudioTrack) {
          const capVideo = exportVideo as HTMLVideoElement & {
            captureStream?: () => MediaStream;
            mozCaptureStream?: () => MediaStream;
          };
          const mediaStream =
            capVideo.captureStream?.() || capVideo.mozCaptureStream?.();
          const audioTracks = mediaStream?.getAudioTracks() || [];
          if (audioTracks.length > 0) {
            tracks.push(...audioTracks);
            hasAudioTrack = true;
          }
        }
      } catch {
        hasAudioTrack = false;
      }
    }

    if (cancelledRef.current) {
      if (exportVideo) {
        exportVideo.pause();
        exportVideo.removeAttribute('src');
        exportVideo.load();
      }
      if (exportAudio) {
        exportAudio.pause();
        exportAudio.removeAttribute('src');
        exportAudio.load();
      }
      closeAudioContext();
      tracks.forEach((tr) => tr.stop());
      return;
    }

    const videoDur =
      exportVideo && Number.isFinite(exportVideo.duration) && exportVideo.duration > 0
        ? exportVideo.duration
        : videoRef.current?.duration;
    const audioDur =
      exportAudio && Number.isFinite(exportAudio.duration) && exportAudio.duration > 0
        ? exportAudio.duration
        : audioRef.current?.duration;

    const fullTargetDuration = computeExportTargetDurationSec({
      projectDurationSec: duration,
      videoElementDurationSec: videoDur,
      audioElementDurationSec: audioDur,
      lines: project.lines,
      hasVideoFile: Boolean(hasVideoFile && videoSourceUrl),
      hasAudioFile: Boolean(hasAudioFile && audioSourceUrl),
    });
    setTargetSec(fullTargetDuration);

    const combinedStream = new MediaStream(tracks);
    const formatPlan = selectRecorderMimeType(
      exportFormat,
      hasAudioTrack,
      (m) => MediaRecorder.isTypeSupported(m)
    );
    const mimeType = formatPlan.mimeType;

    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(combinedStream, { mimeType })
        : new MediaRecorder(combinedStream);
    } catch {
      recorder = new MediaRecorder(canvasStream);
    }

    const cleanupMedia = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (backupTimerId) {
        window.clearInterval(backupTimerId);
        backupTimerId = 0;
      }
      if (exportVideo) {
        exportVideo.onended = null;
        exportVideo.onloadedmetadata = null;
        exportVideo.oncanplay = null;
        exportVideo.onloadeddata = null;
        exportVideo.onerror = null;
        exportVideo.pause();
        exportVideo.removeAttribute('src');
        exportVideo.load();
        exportVideo = null;
      }
      if (exportAudio) {
        exportAudio.onended = null;
        exportAudio.onloadedmetadata = null;
        exportAudio.oncanplay = null;
        exportAudio.onerror = null;
        exportAudio.pause();
        exportAudio.removeAttribute('src');
        exportAudio.load();
        exportAudio = null;
      }
      closeAudioContext();
      tracks.forEach((tr) => tr.stop());
    };
    cleanupRef.current = cleanupMedia;

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const stopRecordingSafely = () => {
      if (stopped) return;
      stopped = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (backupTimerId) {
        window.clearInterval(backupTimerId);
        backupTimerId = 0;
      }
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          cleanupMedia();
          setRendering(false);
        }
      }
    };

    cancelRenderRef.current = stopRecordingSafely;

    recorder.onstop = async () => {
      cleanupMedia();
      cleanupRef.current = null;
      cancelRenderRef.current = null;

      if (cancelledRef.current) {
        setRendering(false);
        setConvertingMp4(false);
        return;
      }

      const outMime = recorder.mimeType || mimeType || 'video/webm';
      const recordedBlob = new Blob(chunks, { type: outMime });
      const baseName = `${project.name.replace(/\s+/g, '_')}_${quality}`;

      let finalBlob = recordedBlob;
      let finalExt: ExportVideoFormat = outMime.includes('mp4') ? 'mp4' : 'webm';

      if (exportFormat === 'mp4' && !outMime.includes('mp4')) {
        setConvertingMp4(true);
        try {
          const resp = await fetch('/api/convert-mp4', {
            method: 'POST',
            headers: {
              'Content-Type': outMime.split(';')[0] || 'video/webm',
            },
            body: await recordedBlob.arrayBuffer(),
          });
          if (!resp.ok) {
            throw new Error(`Server returned HTTP ${resp.status}`);
          }
          const mp4Blob = await resp.blob();
          if (mp4Blob.size > 0) {
            finalBlob = mp4Blob;
            finalExt = 'mp4';
          }
        } catch (err) {
          onToast(
            err instanceof Error
              ? `MP4 converter unavailable (${err.message}); downloaded WebM instead`
              : 'MP4 converter unavailable; downloaded WebM instead',
            'error'
          );
          finalExt = 'webm';
        } finally {
          setConvertingMp4(false);
        }
      }

      setRendering(false);
      if (cancelledRef.current) return;

      const url = URL.createObjectURL(finalBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}.${finalExt}`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      onClose();
      onToast(
        `Exported full ${formatExportSeconds(fullTargetDuration)} ${finalExt.toUpperCase()} video (${a.download})`
      );
    };

    const shouldLoopVisualVideo = Boolean(
      exportVideo &&
        exportAudio &&
        Number.isFinite(exportVideo.duration) &&
        exportVideo.duration > 0.25 &&
        fullTargetDuration > exportVideo.duration + 0.25
    );

    let videoIsPlaying = false;
    if (exportVideo) {
      exportVideo.currentTime = 0;
      exportVideo.loop = shouldLoopVisualVideo;
      try {
        exportVideo.muted = Boolean(exportAudio) || !hasAudioTrack;
        await exportVideo.play();
        videoIsPlaying = true;
      } catch {
        try {
          exportVideo.muted = true;
          await exportVideo.play();
          videoIsPlaying = true;
        } catch {
          videoIsPlaying = false;
        }
      }
    }

    let audioIsPlaying = false;
    if (exportAudio) {
      exportAudio.currentTime = 0;
      exportAudio.loop = false;
      try {
        exportAudio.muted = false;
        await exportAudio.play();
        audioIsPlaying = true;
      } catch {
        audioIsPlaying = false;
      }
    }

    if (cancelledRef.current) {
      cleanupMedia();
      return;
    }

    recorder.start(250);
    const startTs = performance.now();

    const finishFinalFrame = () => {
      if (stopped) return;
      drawEditorFrame(
        exportCanvas,
        project,
        fullTargetDuration,
        exportVideo || videoRef.current,
        hasVideoFile,
        bgMode === 'video' ? null : bgMode,
        sampleBgRef.current,
        hasAudioFile
      );
      setElapsedSec(fullTargetDuration);
      setProgress(100);
      stopRecordingSafely();
    };

    if (exportAudio) {
      exportAudio.onended = () => {
        if (!exportVideo || exportVideo.ended || shouldLoopVisualVideo || fullTargetDuration <= (exportAudio?.duration || 0) + 0.2) {
          finishFinalFrame();
        }
      };
    } else if (exportVideo) {
      exportVideo.onended = () => {
        finishFinalFrame();
      };
    }

    const renderTick = (now: number) => {
      if (stopped || cancelledRef.current) return;
      const elapsedMs = now - startTs;

      const state = computeExportPlaybackState({
        hasVideoEl: Boolean(exportVideo),
        videoPlaying: videoIsPlaying && Boolean(exportVideo && !exportVideo.paused),
        videoEnded: Boolean(exportVideo?.ended),
        videoCurrentTime: exportVideo?.currentTime || 0,
        hasAudioEl: Boolean(exportAudio),
        audioPlaying: audioIsPlaying && Boolean(exportAudio && !exportAudio.paused),
        audioEnded: Boolean(exportAudio?.ended),
        audioCurrentTime: exportAudio?.currentTime || 0,
        elapsedMs,
        targetDurationSec: fullTargetDuration,
      });

      if (
        exportVideo &&
        shouldLoopVisualVideo &&
        exportVideo.ended &&
        state.currentTimeSec < fullTargetDuration - 0.1
      ) {
        exportVideo.currentTime = computeSyncedVideoTime(
          state.currentTimeSec,
          exportVideo.duration,
          true
        );
        exportVideo.play().catch(() => {});
      } else if (
        exportVideo &&
        project.videoClips &&
        project.videoClips.length > 0 &&
        Number.isFinite(exportVideo.duration) &&
        exportVideo.duration > 0
      ) {
        const clipPos = resolveVideoSourceTimeForTimeline(
          project.videoClips,
          fullTargetDuration,
          state.currentTimeSec,
          exportVideo.duration,
          shouldLoopVisualVideo
        );
        if (
          clipPos.inClip &&
          Math.abs(exportVideo.currentTime - clipPos.sourceTime) > 0.25
        ) {
          exportVideo.currentTime = clipPos.sourceTime;
        }
      }

      drawEditorFrame(
        exportCanvas,
        project,
        state.currentTimeSec,
        exportVideo || videoRef.current,
        hasVideoFile,
        bgMode === 'video' ? null : bgMode,
        sampleBgRef.current,
        hasAudioFile
      );
      setElapsedSec(state.currentTimeSec);
      setProgress(Math.round(state.progress * 100));

      if (state.shouldStop) {
        stopRecordingSafely();
        return;
      }

      rafId = requestAnimationFrame(renderTick);
    };

    // Backup interval keeps completion running even if the browser tab is backgrounded
    backupTimerId = window.setInterval(() => {
      if (stopped || cancelledRef.current) return;
      const elapsedMs = performance.now() - startTs;
      const state = computeExportPlaybackState({
        hasVideoEl: Boolean(exportVideo),
        videoPlaying: videoIsPlaying && Boolean(exportVideo && !exportVideo.paused),
        videoEnded: Boolean(exportVideo?.ended),
        videoCurrentTime: exportVideo?.currentTime || 0,
        hasAudioEl: Boolean(exportAudio),
        audioPlaying: audioIsPlaying && Boolean(exportAudio && !exportAudio.paused),
        audioEnded: Boolean(exportAudio?.ended),
        audioCurrentTime: exportAudio?.currentTime || 0,
        elapsedMs,
        targetDurationSec: fullTargetDuration,
      });
      if (state.shouldStop) {
        finishFinalFrame();
      }
    }, 250);

    rafId = requestAnimationFrame(renderTick);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export captions and video"
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !rendering) onClose();
      }}
    >
      <div className="glass rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl border border-white/10 p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">Export</h2>
          <button
            type="button"
            disabled={rendering}
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex p-1 rounded-full bg-black/60 border border-white/10 mb-5">
          <button
            type="button"
            disabled={rendering}
            onClick={() => setTab('video')}
            className={`flex-1 py-2 rounded-full text-xs font-bold transition ${
              tab === 'video' ? 'bg-[#c8f53b] text-black' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Video with captions
          </button>
          <button
            type="button"
            disabled={rendering}
            onClick={() => setTab('subtitles')}
            className={`flex-1 py-2 rounded-full text-xs font-bold transition ${
              tab === 'subtitles'
                ? 'bg-[#c8f53b] text-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Subtitle files
          </button>
        </div>

        {tab === 'video' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl bg-black/40 border border-white/10 px-3.5 py-2.5 text-xs">
              <span className="text-zinc-400">Export length</span>
              <span
                data-testid="export-target-duration"
                className="font-mono font-semibold text-[#c8f53b] tabular-nums"
              >
                {formatExportSeconds(targetSec)}{' '}
                {hasVideoFile ? '(Full video)' : hasAudioFile ? '(Full audio)' : '(Sample)'}
              </span>
            </div>

            <div>
              <span className="block text-xs text-zinc-400 mb-2">Format</span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'mp4', label: 'MP4 Video (.mp4) · Recommended' },
                    { id: 'webm', label: 'WebM Video (.webm)' },
                  ] as const
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    data-testid={`export-format-${fmt.id}`}
                    disabled={rendering}
                    onClick={() => setExportFormat(fmt.id)}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition ${
                      exportFormat === fmt.id
                        ? 'border-[#c8f53b] bg-[#c8f53b]/15 text-[#c8f53b]'
                        : 'border-white/10 bg-white/5 text-zinc-300'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs text-zinc-400 mb-2">Quality</span>
              <div className="grid grid-cols-4 gap-2">
                {(['720p', '1080p', '2K', '4K'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={rendering}
                    onClick={() => setQuality(q)}
                    className={`py-2 rounded-xl text-xs font-bold border transition ${
                      quality === q
                        ? 'border-[#c8f53b] bg-[#c8f53b]/15 text-[#c8f53b]'
                        : 'border-white/10 bg-white/5 text-zinc-300'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs text-zinc-400 mb-2">Behind the captions</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'video',
                      label: hasVideoFile ? 'Your video' : hasAudioFile ? 'Audio stage' : 'Your video',
                    },
                    { id: 'green', label: 'Green screen' },
                    { id: 'blue', label: 'Blue screen' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    disabled={rendering}
                    onClick={() => setBgMode(b.id)}
                    className={`py-2 rounded-xl text-xs font-semibold border transition ${
                      bgMode === b.id
                        ? 'border-[#c8f53b] bg-[#c8f53b]/15 text-[#c8f53b]'
                        : 'border-white/10 bg-white/5 text-zinc-300'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            {rendering && (
              <div className="rounded-xl bg-black/50 p-3 border border-white/10 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-300">
                    {convertingMp4
                      ? 'Converting render to MP4 (.mp4)...'
                      : `Rendering full export (${formatExportSeconds(elapsedSec)} / ${formatExportSeconds(targetSec)})`}
                  </span>
                  <span className="font-mono tabular-nums text-[#c8f53b]">
                    {convertingMp4 ? 'MP4' : `${progress}%`}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full lime-striped-bar transition-[width] duration-200"
                    style={{ width: `${Math.max(4, progress)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={rendering}
                onClick={startVideoExport}
                data-testid="export-download-video-btn"
                className="flex-1 py-3 rounded-full bg-[#c8f53b] text-black font-bold text-sm hover:brightness-105 transition disabled:opacity-50"
              >
                {convertingMp4
                  ? 'Encoding MP4...'
                  : rendering
                    ? `Rendering (${progress}%)...`
                    : `Download ${exportFormat.toUpperCase()} (${quality})`}
              </button>
              {rendering && (
                <button
                  type="button"
                  onClick={handleCancelRendering}
                  className="px-4 py-3 rounded-full bg-white/10 hover:bg-red-500/25 text-zinc-200 hover:text-red-200 font-semibold text-xs transition"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-zinc-400">Shift all captions</span>
                <span className="font-mono tabular-nums text-[#c8f53b]">
                  {offset >= 0 ? '+' : ''}
                  {offset.toFixed(2)} s
                </span>
              </div>
              <input
                type="range"
                min={-2}
                max={2}
                step={0.05}
                value={offset}
                onChange={(e) => setOffset(parseFloat(e.target.value))}
                className="w-full"
              />
            </div>

            <div className="space-y-2.5">
              {(
                [
                  {
                    fmt: 'srt',
                    title: 'SRT · Unicode Sinhala',
                    desc: 'For CapCut, Premiere, YouTube, Reels',
                  },
                  {
                    fmt: 'fm',
                    title: 'FM-Abhaya SRT',
                    desc: 'For CapCut setups using legacy Sinhala fonts',
                  },
                  {
                    fmt: 'vtt',
                    title: 'WebVTT (.vtt)',
                    desc: 'Web video players & HTML5 tracks',
                  },
                  {
                    fmt: 'txt',
                    title: 'Plain text (.txt)',
                    desc: 'Words only, one line per caption',
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.fmt}
                  type="button"
                  onClick={() => downloadSubs(item.fmt)}
                  className="w-full p-3.5 rounded-2xl glass-light hover:border-[#c8f53b]/50 text-left flex items-center justify-between transition"
                >
                  <div>
                    <div className="text-sm font-bold text-white">{item.title}</div>
                    <div className="text-xs text-zinc-400">{item.desc}</div>
                  </div>
                  <Download className="w-4 h-4 text-[#c8f53b]" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
