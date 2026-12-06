import React, { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { SITE_MEDIA } from '../constants/mediaAssets';
import { buildSubtitleFile } from '../utils/sinhala';
import { drawEditorFrame } from '../utils/canvasRenderer';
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
  hasVideoFile: boolean;
  onClose: () => void;
  onToast: (msg: string, type?: 'info' | 'error') => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  project,
  duration,
  canvasRef,
  videoRef,
  hasVideoFile,
  onClose,
  onToast,
}) => {
  const [tab, setTab] = useState<'video' | 'subtitles'>('video');
  const [quality, setQuality] = useState<'720p' | '1080p' | '2K' | '4K'>('1080p');
  const [bgMode, setBgMode] = useState<'video' | 'green' | 'blue'>('video');
  const [offset, setOffset] = useState(0);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const cleanupRef = useRef<(() => void) | null>(null);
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
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const downloadSubs = (format: 'srt' | 'fm' | 'vtt' | 'txt') => {
    const content = buildSubtitleFile(project.lines, format, offset);
    const ext = format === 'fm' ? 'srt' : format;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${project.name.replace(/\s+/g, '_')}${format === 'fm' ? '_FM' : ''}.${ext}`;
    a.click();
    onToast(`Downloaded ${a.download}`);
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

    setRendering(true);
    setProgress(0);

    // Paint initial frame synchronously before starting captureStream
    drawEditorFrame(
      exportCanvas,
      project,
      0,
      videoRef.current,
      hasVideoFile,
      bgMode === 'video' ? null : bgMode,
      sampleBgRef.current
    );

    const canvasStream = exportCanvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    let exportVideo: HTMLVideoElement | null = null;
    let exportAudioCtx: AudioContext | null = null;
    let hasAudioTrack = false;
    let rafId = 0;

    const sourceUrl = videoRef.current?.currentSrc || videoRef.current?.src || '';
    if (hasVideoFile && sourceUrl) {
      try {
        exportVideo = document.createElement('video');
        exportVideo.src = sourceUrl;
        exportVideo.playsInline = true;
        exportVideo.preload = 'auto';
        exportVideo.muted = false;
        exportVideo.volume = 1;

        await new Promise<void>((resolve) => {
          if (!exportVideo) {
            resolve();
            return;
          }
          if (exportVideo.readyState >= 2) {
            resolve();
            return;
          }
          const timer = window.setTimeout(() => resolve(), 1500);
          exportVideo.oncanplay = () => {
            clearTimeout(timer);
            resolve();
          };
          exportVideo.onerror = () => {
            clearTimeout(timer);
            resolve();
          };
        });

        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;

        if (AudioCtxCtor && exportVideo) {
          exportAudioCtx = new AudioCtxCtor();
          if (exportAudioCtx.state === 'suspended') {
            await exportAudioCtx.resume().catch(() => {});
          }
          const srcNode = exportAudioCtx.createMediaElementSource(exportVideo);
          const destNode = exportAudioCtx.createMediaStreamDestination();
          srcNode.connect(destNode);
          const audioTracks = destNode.stream.getAudioTracks();
          if (audioTracks.length > 0) {
            tracks.push(...audioTracks);
            hasAudioTrack = true;
          }
        }

        if (!hasAudioTrack && exportVideo) {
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

    const combinedStream = new MediaStream(tracks);
    const candidates = hasAudioTrack
      ? [
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
          'video/mp4',
        ]
      : ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'];
    const mimeType =
      candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(combinedStream, { mimeType })
        : new MediaRecorder(combinedStream);
    } catch {
      recorder = new MediaRecorder(canvasStream);
    }

    const cleanupMedia = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (exportVideo) {
        exportVideo.pause();
        exportVideo.removeAttribute('src');
        exportVideo.load();
        exportVideo = null;
      }
      if (exportAudioCtx) {
        exportAudioCtx.close().catch(() => {});
        exportAudioCtx = null;
      }
      tracks.forEach((tr) => tr.stop());
    };
    cleanupRef.current = cleanupMedia;

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      cleanupMedia();
      cleanupRef.current = null;
      const outMime = recorder.mimeType || 'video/webm';
      const ext = outMime.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: outMime });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${project.name.replace(/\s+/g, '_')}_${quality}.${ext}`;
      a.click();
      setRendering(false);
      onClose();
      onToast(`Exported ${a.download}`);
    };

    if (hasAudioTrack && exportVideo) {
      exportVideo.currentTime = 0;
      try {
        await exportVideo.play();
      } catch {
        hasAudioTrack = false;
      }
    }

    recorder.start();
    const safeDuration = Math.max(1, duration);
    const totalMs = hasAudioTrack
      ? Math.min(45000, safeDuration * 1000)
      : Math.min(4500, Math.max(1800, safeDuration * 150));
    const startTs = performance.now();

    const step = (now: number) => {
      const elapsedMs = now - startTs;
      const prog = hasAudioTrack
        ? Math.min(
            1,
            exportVideo && !exportVideo.paused && !exportVideo.ended
              ? exportVideo.currentTime / safeDuration
              : elapsedMs / totalMs
          )
        : Math.min(1, elapsedMs / totalMs);

      const t =
        hasAudioTrack && exportVideo && !exportVideo.ended
          ? exportVideo.currentTime
          : prog * safeDuration;

      drawEditorFrame(
        exportCanvas,
        project,
        t,
        exportVideo || videoRef.current,
        hasVideoFile,
        bgMode === 'video' ? null : bgMode,
        sampleBgRef.current
      );
      setProgress(Math.round(prog * 100));

      const videoDone =
        hasAudioTrack && exportVideo && (exportVideo.ended || elapsedMs >= totalMs);
      if (prog < 1 && !videoDone) {
        rafId = requestAnimationFrame(step);
      } else {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }
    };

    rafId = requestAnimationFrame(step);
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
            onClick={() => setTab('video')}
            className={`flex-1 py-2 rounded-full text-xs font-bold transition ${
              tab === 'video' ? 'bg-[#c8f53b] text-black' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Video with captions
          </button>
          <button
            type="button"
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
            <div>
              <span className="block text-xs text-zinc-400 mb-2">Quality</span>
              <div className="grid grid-cols-4 gap-2">
                {(['720p', '1080p', '2K', '4K'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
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
                    { id: 'video', label: 'Your video' },
                    { id: 'green', label: 'Green screen' },
                    { id: 'blue', label: 'Blue screen' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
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
              <div className="rounded-xl bg-black/50 p-3 border border-white/10">
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-zinc-300">Rendering captioned video...</span>
                  <span className="font-mono tabular-nums text-[#c8f53b]">{progress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full lime-striped-bar transition-[width] duration-200"
                    style={{ width: `${Math.max(4, progress)}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={rendering}
              onClick={startVideoExport}
              className="w-full py-3 rounded-full bg-[#c8f53b] text-black font-bold text-sm hover:brightness-105 transition disabled:opacity-50"
            >
              {rendering ? 'Rendering...' : `Download Video (${quality})`}
            </button>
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
