import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Copy,
  Eye,
  EyeOff,
  Film,
  Layers,
  Magnet,
  MousePointer,
  Music,
  Plus,
  Redo2,
  Scissors,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { normalizeSinhalaText } from '../../../shared/sinhalaNormalizer';
import { SITE_MEDIA } from '../../constants/mediaAssets';
import {
  findActiveCaptionLineIndex,
  resolveActiveWordIndexInLine,
} from '../../utils/captions';
import { getVideoEffectDef } from '../../utils/studioEffects';
import {
  computeTimelineSeekSeconds,
  normalizeVideoClips,
} from '../../utils/timelineHelpers';
import { isVideoMimeOrName } from '../../utils/mediaSlots';
import type {
  CaptionLine,
  Project,
  StudioTrackPrefs,
  VideoClip,
  VideoEffectType,
} from '../../types/capify';

interface StudioTimelineProps {
  project: Project;
  duration: number;
  currentTime: number;
  selectedLineId: string;
  selectedVideoClipId?: string | null;
  snapEnabled: boolean;
  timelineZoom: number;
  canUndo: boolean;
  canRedo: boolean;
  hasVideoTrack: boolean;
  hasAudioTrack: boolean;
  videoFileName?: string;
  audioFileName?: string;
  waveformBars?: number[];
  videoThumbnailUrl?: string;
  onUndo: () => void;
  onRedo: () => void;
  onAddLine: () => void;
  onSplitSelected: () => void;
  onSplitLineAtTime: (lineId: string, time: number) => void;
  onSplitVideoClipAtTime: (clipId: string | null, time: number) => void;
  onSelectVideoClip: (clipId: string | null) => void;
  onJoinSelected: () => void;
  onCopySelected: () => void;
  onDeleteSelected: () => void;
  onToggleSnap: () => void;
  onZoomChange: (z: number) => void;
  onSeekTo: (t: number) => void;
  onSelectLine: (id: string) => void;
  onWordClick: (lineId: string, wordIdx: number, rect: DOMRect) => void;
  onDropEffectOnTrack: (type: VideoEffectType, startSec: number) => void;
  onDeleteEffect: (effectId: string) => void;
  onUpdateTrackPrefs: (patch: Partial<StudioTrackPrefs>) => void;
  onAttachVideoFile: (file: File) => void;
  onAttachAudioFile?: (file: File) => void;
  onRemoveVideoTrack?: () => void;
}

export const StudioTimeline: React.FC<StudioTimelineProps> = ({
  project,
  duration,
  currentTime,
  selectedLineId,
  selectedVideoClipId = null,
  snapEnabled,
  timelineZoom,
  canUndo,
  canRedo,
  hasVideoTrack,
  hasAudioTrack,
  videoFileName,
  audioFileName,
  waveformBars,
  videoThumbnailUrl,
  onUndo,
  onRedo,
  onAddLine,
  onSplitSelected,
  onSplitLineAtTime,
  onSplitVideoClipAtTime,
  onSelectVideoClip,
  onJoinSelected,
  onCopySelected,
  onDeleteSelected,
  onToggleSnap,
  onZoomChange,
  onSeekTo,
  onSelectLine,
  onWordClick,
  onDropEffectOnTrack,
  onDeleteEffect,
  onUpdateTrackPrefs,
  onAttachVideoFile,
  onAttachAudioFile,
  onRemoveVideoTrack,
}) => {
  const [cursorTool, setCursorTool] = useState<'select' | 'cut'>('select');
  const [isDragOverEffects, setIsDragOverEffects] = useState(false);
  const [isDragOverVideo, setIsDragOverVideo] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const tracksAreaRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);

  const pxPerSec = 52 * timelineZoom;
  const totalW = Math.max(780, Math.ceil(duration * pxPerSec) + 90);
  const playheadLeft = Math.max(0, Math.min(duration * pxPerSec, currentTime * pxPerSec));
  const prefs: StudioTrackPrefs = project.trackPrefs || {
    videoVisible: true,
    soundFxMuted: false,
    soundMuted: false,
    musicMuted: false,
  };
  const videoEffects = project.videoEffects || [];

  const tickMarks: number[] = [];
  const stepSec = timelineZoom >= 1.5 ? 2 : 5;
  for (let s = 0; s <= Math.ceil(duration); s += stepSec) {
    tickMarks.push(s);
  }

  const formatRulerTime = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    return `${mins}:${String(secs).padStart(2, '0')}`;
  };

  const seekFromClientX = (clientX: number) => {
    const container = tracksAreaRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    // Free continuous playhead movement without coarse snapping
    const targetSec = computeTimelineSeekSeconds(
      clientX,
      rect.left,
      pxPerSec,
      duration,
      0
    );
    onSeekTo(targetSec);
  };

  const seekFromClientXRef = useRef(seekFromClientX);
  seekFromClientXRef.current = seekFromClientX;

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!scrubbingRef.current) return;
      const viewport = scrollViewportRef.current;
      if (viewport) {
        const vpRect = viewport.getBoundingClientRect();
        const edgeThreshold = 28;
        if (e.clientX > vpRect.right - edgeThreshold) {
          viewport.scrollLeft += 14;
        } else if (e.clientX < vpRect.left + edgeThreshold) {
          viewport.scrollLeft -= 14;
        }
      }
      seekFromClientXRef.current(e.clientX);
    };

    const stopScrubbing = () => {
      if (!scrubbingRef.current) return;
      scrubbingRef.current = false;
      setIsScrubbing(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopScrubbing);
    window.addEventListener('pointercancel', stopScrubbing);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopScrubbing);
      window.removeEventListener('pointercancel', stopScrubbing);
    };
  }, []);

  const startScrub = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    scrubbingRef.current = true;
    setIsScrubbing(true);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore if unsupported on synthetic event
    }
    seekFromClientX(e.clientX);
  };

  const handleEffectsDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOverEffects(false);
    const effectType = (e.dataTransfer.getData('application/x-capify-effect') ||
      e.dataTransfer.getData('text/plain')) as VideoEffectType;
    if (!effectType) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dropSec = computeTimelineSeekSeconds(
      e.clientX,
      rect.left,
      pxPerSec,
      duration,
      snapEnabled ? 0.1 : 0
    );
    onDropEffectOnTrack(effectType, dropSec);
  };

  const handleVideoDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOverVideo(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped && isVideoMimeOrName(dropped.type, dropped.name)) {
      onAttachVideoFile(dropped);
    }
  };

  const waveformCount = Math.max(80, Math.floor(totalW / 6));
  const filmstripThumb = videoThumbnailUrl || (!hasAudioTrack ? SITE_MEDIA.heroKitchen.webp : undefined);
  const videoClips: VideoClip[] = normalizeVideoClips(project.videoClips, duration);
  const activeLineIdx = findActiveCaptionLineIndex(project.lines, currentTime);
  const activeWordIdxInLine =
    activeLineIdx >= 0
      ? resolveActiveWordIndexInLine(project.lines[activeLineIdx].words, currentTime)
      : -1;

  return (
    <div className="flex flex-col h-full min-h-0 select-none">
      {/* Studio Timeline Toolbar */}
      <div className="h-10 px-3 border-b border-white/10 flex items-center justify-between gap-2 bg-[#0e0e11] shrink-0 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Undo"
            title="Undo"
            className="p-1.5 rounded hover:bg-white/10 text-zinc-300 disabled:opacity-35"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label="Redo"
            title="Redo"
            className="p-1.5 rounded hover:bg-white/10 text-zinc-300 disabled:opacity-35"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-white/10 mx-1" />
          <button
            type="button"
            onClick={onAddLine}
            className="px-2 py-1 rounded hover:bg-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Line</span>
          </button>
          <button
            type="button"
            onClick={onSplitSelected}
            data-testid="timeline-split-selected-btn"
            title={
              selectedVideoClipId
                ? 'Split selected video clip at playhead'
                : 'Split selected caption or video clip at playhead'
            }
            className="px-2 py-1 rounded hover:bg-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Scissors className="w-3 h-3" />
            <span>{selectedVideoClipId ? 'Split Video' : 'Split'}</span>
          </button>
          <button
            type="button"
            onClick={onJoinSelected}
            className="px-2 py-1 rounded hover:bg-white/10 text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0"
          >
            Join
          </button>
          <button
            type="button"
            onClick={onCopySelected}
            className="px-2 py-1 rounded hover:bg-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Copy className="w-3 h-3" />
            <span>Copy</span>
          </button>
          <button
            type="button"
            onClick={onDeleteSelected}
            aria-label="Delete selected line"
            title="Delete selected line"
            className="p-1.5 rounded hover:bg-red-500/20 text-zinc-300 hover:text-red-300 shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-white/10 mx-1 shrink-0" />

          <button
            type="button"
            onClick={onToggleSnap}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition whitespace-nowrap shrink-0 ${
              snapEnabled
                ? 'bg-white/15 text-white border border-white/15'
                : 'bg-white/5 text-zinc-400'
            }`}
          >
            <Magnet className="w-3 h-3" />
            <span>Snap</span>
          </button>

          <button
            type="button"
            onClick={() => setCursorTool('select')}
            aria-label="Pointer select tool"
            className={`p-1.5 rounded transition shrink-0 ${
              cursorTool === 'select'
                ? 'bg-white/15 text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <MousePointer className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCursorTool((t) => (t === 'cut' ? 'select' : 'cut'))}
            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition whitespace-nowrap shrink-0 ${
              cursorTool === 'cut'
                ? 'bg-[#c8f53b] text-black font-bold'
                : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            <Scissors className="w-3 h-3" />
            <span>Cut</span>
          </button>

          <button
            type="button"
            onClick={() => onSeekTo(0)}
            aria-label="Jump to start"
            className="p-1.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSeekTo(duration)}
            aria-label="Jump to end"
            className="p-1.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10px] text-zinc-400">Zoom</span>
          <input
            type="range"
            aria-label="Timeline zoom"
            min={0.6}
            max={2.4}
            step={0.1}
            value={timelineZoom}
            onChange={(e) => onZoomChange(parseFloat(e.target.value))}
            className="w-20 h-1"
          />
        </div>
      </div>

      {/* Multi-Track Body */}
      <div className="flex-1 flex min-h-0 overflow-y-auto overflow-x-hidden bg-[#08080a]">
        {/* Fixed Left Track Header Column */}
        <div className="w-36 shrink-0 border-r border-white/10 bg-[#0b0b0e] flex flex-col text-[11px] font-medium text-zinc-300">
          <div className="h-5 border-b border-white/5 shrink-0" />

          <div className="h-7 px-2 flex items-center justify-between gap-1 border-b border-white/5 shrink-0">
            <span className="flex items-center gap-1 min-w-0 shrink-0">
              <Film className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span>Video</span>
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {(hasVideoTrack || !hasAudioTrack) && (
                <button
                  type="button"
                  data-testid="timeline-split-video-btn"
                  aria-label="Split video at playhead"
                  title="Split video clip at playhead"
                  onClick={() => onSplitVideoClipAtTime(selectedVideoClipId, currentTime)}
                  className="p-0.5 rounded bg-white/10 hover:bg-[#c8f53b] text-zinc-200 hover:text-black transition"
                >
                  <Scissors className="w-3 h-3" />
                </button>
              )}
              <label
                title={hasVideoTrack ? 'Replace video on timeline' : 'Add video to timeline'}
                aria-label={hasVideoTrack ? 'Replace video on timeline' : 'Add video to timeline'}
                className="cursor-pointer px-1 py-0.5 rounded bg-[#c8f53b]/15 hover:bg-[#c8f53b] text-[#c8f53b] hover:text-black flex items-center gap-0.5 text-[10px] font-bold transition"
              >
                <Plus className="w-3 h-3" />
                {!hasVideoTrack && <span>Add</span>}
                <input
                  type="file"
                  accept="video/*"
                  data-testid="timeline-header-add-video-input"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onAttachVideoFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
              {hasVideoTrack && onRemoveVideoTrack && (
                <button
                  type="button"
                  aria-label="Remove video from timeline"
                  title="Remove video track"
                  onClick={onRemoveVideoTrack}
                  className="text-zinc-500 hover:text-red-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                aria-label={prefs.videoVisible ? 'Hide video track' : 'Show video track'}
                onClick={() =>
                  onUpdateTrackPrefs({ videoVisible: !prefs.videoVisible })
                }
                className="text-zinc-400 hover:text-white"
              >
                {prefs.videoVisible ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-zinc-600" />
                )}
              </button>
            </div>
          </div>

          <div className="h-6 px-2.5 flex items-center gap-1.5 border-b border-white/5 shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-zinc-400" />
            <span>Effects</span>
          </div>

          <div className="h-6 px-2.5 flex items-center justify-between border-b border-white/5 shrink-0">
            <span className="flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-zinc-400" />
              <span>Sound FX</span>
            </span>
            <button
              type="button"
              aria-label={prefs.soundFxMuted ? 'Unmute Sound FX' : 'Mute Sound FX'}
              onClick={() =>
                onUpdateTrackPrefs({ soundFxMuted: !prefs.soundFxMuted })
              }
              className="text-zinc-400 hover:text-white"
            >
              {prefs.soundFxMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-red-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="h-7 px-2 flex items-center justify-between gap-1 border-b border-white/5 shrink-0">
            <span className="flex items-center gap-1 min-w-0">
              <AudioLines className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="truncate">Sound</span>
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {onAttachAudioFile && (
                <label
                  title={hasAudioTrack ? 'Replace audio track' : 'Add audio track'}
                  aria-label={hasAudioTrack ? 'Replace audio track' : 'Add audio track'}
                  className="cursor-pointer p-0.5 rounded hover:bg-white/10 text-zinc-400 hover:text-[#c8f53b]"
                >
                  <Upload className="w-3 h-3" />
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onAttachAudioFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
              <button
                type="button"
                aria-label={prefs.soundMuted ? 'Unmute Sound track' : 'Mute Sound track'}
                onClick={() => onUpdateTrackPrefs({ soundMuted: !prefs.soundMuted })}
                className="text-zinc-400 hover:text-white"
              >
                {prefs.soundMuted ? (
                  <VolumeX className="w-3.5 h-3.5 text-red-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="h-6 px-2.5 flex items-center gap-1.5 border-b border-white/5 shrink-0">
            <Music className="w-3.5 h-3.5 text-zinc-400" />
            <span>Music</span>
          </div>

          <div className="h-7 px-2.5 flex items-center gap-1.5 border-b border-white/5 shrink-0">
            <Layers className="w-3.5 h-3.5 text-zinc-400" />
            <span>Lines</span>
          </div>

          <div className="h-7 px-2.5 flex items-center gap-1.5 shrink-0">
            <Type className="w-3.5 h-3.5 text-zinc-400" />
            <span>Words</span>
          </div>
        </div>

        {/* Horizontally Scrollable Tracks Area */}
        <div
          ref={scrollViewportRef}
          className="flex-1 overflow-x-auto overflow-y-hidden relative"
        >
          <div
            ref={tracksAreaRef}
            data-testid="timeline-tracks-area"
            className={`relative ${isScrubbing ? 'cursor-ew-resize' : ''}`}
            style={{ width: totalW }}
          >
            {/* Playhead Needle */}
            <div
              data-testid="timeline-playhead-line"
              className={`absolute top-0 bottom-0 w-0.5 z-30 pointer-events-none transition-colors ${
                isScrubbing ? 'bg-[#c8f53b]' : 'bg-[#f4f1df]'
              }`}
              style={{ left: playheadLeft }}
            >
              <button
                type="button"
                role="slider"
                aria-label="Timeline playhead"
                aria-valuemin={0}
                aria-valuemax={duration}
                aria-valuenow={Number(currentTime.toFixed(2))}
                data-testid="timeline-playhead-handle"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  startScrub(e);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    onSeekTo(Math.max(0, currentTime - (e.shiftKey ? 1 : 0.1)));
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    onSeekTo(Math.min(duration, currentTime + (e.shiftKey ? 1 : 0.1)));
                  }
                }}
                title="Drag anywhere along timeline to move playhead"
                className="pointer-events-auto absolute top-0 -left-3 w-6 h-5 flex items-start justify-center cursor-ew-resize touch-none focus:outline-none"
              >
                <span
                  className={`w-3.5 h-3.5 rounded-sm border border-black/60 shadow transition-transform ${
                    isScrubbing
                      ? 'bg-[#c8f53b] scale-110'
                      : 'bg-[#f4f1df] hover:bg-[#c8f53b]'
                  }`}
                />
              </button>
            </div>

            {/* Time Ruler */}
            <div
              data-testid="timeline-ruler"
              onPointerDown={startScrub}
              className="h-5 border-b border-white/5 relative cursor-ew-resize touch-none text-[10px] font-mono text-zinc-500"
            >
              {tickMarks.map((s) => (
                <span
                  key={s}
                  className="absolute top-0.5 pl-1 border-l border-white/15 leading-none pointer-events-none"
                  style={{ left: s * pxPerSec }}
                >
                  {formatRulerTime(s)}
                </span>
              ))}
            </div>

            {/* 1. Video Filmstrip Row (supports splitting into clips or dropping video later) */}
            <div
              data-testid="timeline-video-track"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOverVideo(true);
              }}
              onDragLeave={() => setIsDragOverVideo(false)}
              onDrop={handleVideoDrop}
              onPointerDown={startScrub}
              className={`h-7 border-b border-white/5 relative flex items-center overflow-hidden touch-none transition ${
                cursorTool === 'cut' ? 'cursor-crosshair' : 'cursor-ew-resize'
              } ${isDragOverVideo ? 'bg-[#c8f53b]/15' : ''} ${
                prefs.videoVisible ? 'opacity-100' : 'opacity-35'
              }`}
            >
              {!hasVideoTrack && hasAudioTrack ? (
                <div
                  className="h-5 rounded-md border border-dashed border-[#c8f53b]/45 bg-[#c8f53b]/[0.07] flex items-center px-1.5 gap-2"
                  style={{ width: Math.max(240, duration * pxPerSec) }}
                >
                  <label
                    data-testid="timeline-track-add-video"
                    onPointerDown={(ev) => ev.stopPropagation()}
                    className="cursor-pointer inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#c8f53b] text-black text-[10px] font-bold hover:brightness-105 transition shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add video</span>
                    <input
                      type="file"
                      accept="video/*"
                      data-testid="timeline-track-add-video-input"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onAttachVideoFile(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <span className="text-[10px] text-zinc-400 truncate pointer-events-none">
                    Optional — add or drop a video here while keeping your audio &amp; captions
                  </span>
                </div>
              ) : (
                <div
                  className="relative h-5"
                  style={{ width: Math.max(120, duration * pxPerSec) }}
                >
                  {videoClips.map((clip, clipIdx) => {
                    const left = clip.start * pxPerSec;
                    const width = Math.max(24, (clip.end - clip.start) * pxPerSec);
                    const isClipSelected = selectedVideoClipId === clip.id;
                    const thumbCount = Math.max(1, Math.ceil(width / 38));
                    return (
                      <div
                        key={clip.id}
                        role="button"
                        tabIndex={0}
                        data-testid="timeline-video-clip"
                        aria-label={`Video clip ${clipIdx + 1}`}
                        onPointerDown={(ev) => ev.stopPropagation()}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          const container = tracksAreaRef.current;
                          const clickTime =
                            container && ev.clientX > 0
                              ? computeTimelineSeekSeconds(
                                  ev.clientX,
                                  container.getBoundingClientRect().left,
                                  pxPerSec,
                                  duration,
                                  0
                                )
                              : currentTime;
                          onSelectVideoClip(clip.id);
                          if (cursorTool === 'cut') {
                            onSplitVideoClipAtTime(clip.id, clickTime);
                          } else {
                            onSeekTo(clickTime);
                          }
                        }}
                        style={{ left, width }}
                        className={`absolute top-0 bottom-0 rounded-md overflow-hidden flex items-center bg-zinc-900/80 transition ${
                          isClipSelected
                            ? 'border-2 border-[#c8f53b] ring-1 ring-[#c8f53b]/40 z-10'
                            : 'border border-white/20 hover:border-white/50'
                        } ${cursorTool === 'cut' ? 'cursor-crosshair' : 'cursor-pointer'}`}
                      >
                        {filmstripThumb ? (
                          Array.from({ length: thumbCount }).map((_, idx) => (
                            <img
                              key={idx}
                              src={filmstripThumb}
                              alt=""
                              loading="lazy"
                              className="w-10 h-full object-cover border-r border-black/40 shrink-0 opacity-80 pointer-events-none"
                            />
                          ))
                        ) : (
                          <span className="px-2 text-[10px] text-zinc-300 truncate pointer-events-none">
                            Clip {clipIdx + 1} · {videoFileName || 'Attached video'}
                          </span>
                        )}
                        <span className="absolute left-1 top-0.5 px-1 rounded bg-black/75 text-[9px] font-medium text-white truncate max-w-[140px] pointer-events-none">
                          {videoClips.length > 1
                            ? `Clip ${clipIdx + 1}`
                            : videoFileName || 'Video'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Effects Drop & Display Row */}
            <div
              data-testid="timeline-effects-track"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOverEffects(true);
              }}
              onDragLeave={() => setIsDragOverEffects(false)}
              onDrop={handleEffectsDrop}
              onPointerDown={startScrub}
              className={`h-6 border-b border-white/5 relative flex items-center px-2 transition cursor-ew-resize touch-none ${
                isDragOverEffects
                  ? 'bg-[#c8f53b]/15 border-[#c8f53b]/40'
                  : 'bg-white/[0.015]'
              }`}
            >
              {videoEffects.length === 0 ? (
                <span className="text-[10px] text-zinc-500 pointer-events-none">
                  Drag an effect here from Video effects
                </span>
              ) : (
                videoEffects.map((fx) => {
                  const def = getVideoEffectDef(fx.type);
                  const left = fx.start * pxPerSec;
                  const width = Math.max(48, (fx.end - fx.start) * pxPerSec);
                  return (
                    <div
                      key={fx.id}
                      style={{ left, width }}
                      onPointerDown={(ev) => ev.stopPropagation()}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onSeekTo(fx.start + 0.05);
                      }}
                      className="absolute top-0.5 bottom-0.5 rounded-md bg-amber-300/20 border border-amber-300/50 text-amber-100 px-1.5 flex items-center justify-between gap-1 text-[10px] font-medium cursor-pointer"
                    >
                      <span className="truncate">{def.label}</span>
                      <button
                        type="button"
                        aria-label={`Delete ${def.label}`}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onDeleteEffect(fx.id);
                        }}
                        className="text-amber-200/70 hover:text-white shrink-0"
                      >
                        ×
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* 3. Sound FX Row */}
            <div
              onPointerDown={startScrub}
              className="h-6 border-b border-white/5 relative flex items-center px-2 cursor-ew-resize touch-none"
            >
              {project.style.soundFx === 'none' ? (
                <span className="text-[10px] text-zinc-500 pointer-events-none">
                  Sounds when captions appear show here (Sound effects, or Surprise me)
                </span>
              ) : (
                project.lines.map((l) => {
                  const s = l.words[0]?.start ?? 0;
                  return (
                    <div
                      key={`sfx_${l.id}`}
                      style={{ left: s * pxPerSec }}
                      className="absolute top-1 bottom-1 px-1.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-mono text-sky-200 flex items-center pointer-events-none"
                    >
                      {project.style.soundFx}
                    </div>
                  );
                })
              )}
            </div>

            {/* 4. Sound Waveform Row */}
            <div
              data-testid="timeline-sound-track"
              onPointerDown={startScrub}
              className={`h-7 border-b border-white/5 relative flex items-center gap-[3px] px-1 cursor-ew-resize touch-none ${
                prefs.soundMuted ? 'opacity-30' : ''
              }`}
            >
              {hasAudioTrack && audioFileName && (
                <div className="absolute inset-y-0 left-1.5 z-10 flex items-center pointer-events-none">
                  <span className="px-1.5 py-0.5 rounded bg-black/85 border border-[#c8f53b]/40 text-[9px] font-medium text-[#c8f53b] truncate max-w-[180px]">
                    Audio · {audioFileName}
                  </span>
                </div>
              )}
              {Array.from({ length: waveformCount }).map((_, i) => {
                const barFrac =
                  waveformBars && waveformBars.length > 0
                    ? waveformBars[Math.floor((i / waveformCount) * waveformBars.length)] ?? 0.35
                    : 0.24 + Math.abs(Math.sin(i * 0.45) * 0.62 + ((i * 19) % 14) * 0.01);
                return (
                  <div
                    key={i}
                    className={`w-[3px] rounded-full shrink-0 pointer-events-none ${
                      hasAudioTrack ? 'bg-[#c8f53b]/75' : 'bg-zinc-400/70'
                    }`}
                    style={{
                      height: `${Math.round(Math.max(18, Math.min(92, barFrac * 92)))}%`,
                    }}
                  />
                );
              })}
            </div>

            {/* 5. Music Row */}
            <div
              onPointerDown={startScrub}
              className="h-6 border-b border-white/5 relative flex items-center px-2 cursor-ew-resize touch-none"
            >
              {project.style.musicTrack === 'none' ? (
                <span className="text-[10px] text-zinc-500 pointer-events-none">
                  Drop music or a video here to use its sound
                </span>
              ) : (
                <div
                  style={{ width: Math.max(160, duration * pxPerSec * 0.92) }}
                  className="h-4 rounded bg-purple-500/20 border border-purple-400/40 px-2 flex items-center text-[10px] text-purple-200 font-medium pointer-events-none"
                >
                  Music · {project.style.musicTrack === 'lofi' ? 'Colombo Lo-Fi' : 'Creator Upbeat'}
                </div>
              )}
            </div>

            {/* 6. Lines Row */}
            <div
              onPointerDown={startScrub}
              className="h-7 border-b border-white/5 relative cursor-ew-resize touch-none"
            >
              {project.lines.map((l: CaptionLine) => {
                const s = l.words[0]?.start ?? 0;
                const e = l.words[l.words.length - 1]?.end ?? s + 1;
                const left = s * pxPerSec;
                const width = Math.max(32, (e - s) * pxPerSec);
                return (
                  <button
                    key={l.id}
                    type="button"
                    onPointerDown={(ev) => ev.stopPropagation()}
                    onClick={(ev) => {
                      onSelectVideoClip(null);
                      onSelectLine(l.id);
                      if (cursorTool === 'cut') {
                        const container = tracksAreaRef.current;
                        const clickTime =
                          container && ev.clientX > 0
                            ? computeTimelineSeekSeconds(
                                ev.clientX,
                                container.getBoundingClientRect().left,
                                pxPerSec,
                                duration,
                                0
                              )
                            : currentTime;
                        onSplitLineAtTime(l.id, clickTime);
                      } else {
                        onSeekTo(s + 0.05);
                      }
                    }}
                    style={{ left, width }}
                    className={`absolute top-0.5 bottom-0.5 rounded-full px-2 text-left truncate text-[11px] sinhala-text transition ${
                      selectedLineId === l.id
                        ? 'bg-white/20 text-white border border-[#f4f1df]'
                        : 'bg-white/[0.08] hover:bg-white/15 text-zinc-200 border border-white/10'
                    }`}
                  >
                    {l.words.map((w) => normalizeSinhalaText(w.text)).join(' ')}
                  </button>
                );
              })}
            </div>

            {/* 7. Words Row */}
            <div
              onPointerDown={startScrub}
              className="h-7 relative cursor-ew-resize touch-none"
            >
              {project.lines.flatMap((l, lIdx) =>
                l.words.map((w, wIdx) => {
                  const left = w.start * pxPerSec;
                  const width = Math.max(22, (w.end - w.start) * pxPerSec);
                  const active = lIdx === activeLineIdx && wIdx === activeWordIdxInLine;
                  return (
                    <button
                      key={`${l.id}_w_${wIdx}`}
                      type="button"
                      onPointerDown={(ev) => ev.stopPropagation()}
                      onClick={(ev) => {
                        onSelectLine(l.id);
                        onSeekTo(w.start + 0.02);
                        onWordClick(
                          l.id,
                          wIdx,
                          ev.currentTarget.getBoundingClientRect()
                        );
                      }}
                      style={{ left, width }}
                      className={`absolute top-0.5 bottom-0.5 rounded px-1 truncate text-[10px] sinhala-text transition ${
                        active
                          ? 'bg-[#c8f53b] text-black font-bold'
                          : 'bg-white/[0.06] text-zinc-300 border border-white/10 hover:border-[#c8f53b]/50'
                      }`}
                    >
                      {normalizeSinhalaText(w.text)}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
