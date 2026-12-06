import React, { useState } from 'react';
import {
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
  Volume2,
  VolumeX,
} from 'lucide-react';
import { normalizeSinhalaText } from '../../../shared/sinhalaNormalizer';
import { SITE_MEDIA } from '../../constants/mediaAssets';
import { getVideoEffectDef } from '../../utils/studioEffects';
import type {
  CaptionLine,
  Project,
  StudioTrackPrefs,
  VideoEffectType,
} from '../../types/capify';

interface StudioTimelineProps {
  project: Project;
  duration: number;
  currentTime: number;
  selectedLineId: string;
  snapEnabled: boolean;
  timelineZoom: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onAddLine: () => void;
  onSplitSelected: () => void;
  onSplitLineAtTime: (lineId: string, time: number) => void;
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
}

export const StudioTimeline: React.FC<StudioTimelineProps> = ({
  project,
  duration,
  currentTime,
  selectedLineId,
  snapEnabled,
  timelineZoom,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onAddLine,
  onSplitSelected,
  onSplitLineAtTime,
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
}) => {
  const [cursorTool, setCursorTool] = useState<'select' | 'cut'>('select');
  const [isDragOverEffects, setIsDragOverEffects] = useState(false);

  const pxPerSec = 52 * timelineZoom;
  const totalW = Math.max(780, Math.ceil(duration * pxPerSec) + 90);
  const playheadLeft = currentTime * pxPerSec;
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

  const handleTrackSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, e.clientX - rect.left);
    let targetSec = relX / pxPerSec;
    if (snapEnabled) {
      targetSec = Math.round(targetSec * 10) / 10;
    }
    onSeekTo(Math.min(duration, Math.max(0, targetSec)));
  };

  const handleEffectsDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOverEffects(false);
    const effectType = (e.dataTransfer.getData('application/x-capify-effect') ||
      e.dataTransfer.getData('text/plain')) as VideoEffectType;
    if (!effectType) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, e.clientX - rect.left);
    let dropSec = relX / pxPerSec;
    if (snapEnabled) {
      dropSec = Math.round(dropSec * 10) / 10;
    }
    onDropEffectOnTrack(effectType, Math.min(duration, Math.max(0, dropSec)));
  };

  const waveformCount = Math.max(80, Math.floor(totalW / 6));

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
            className="px-2 py-1 rounded hover:bg-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Line</span>
          </button>
          <button
            type="button"
            onClick={onSplitSelected}
            className="px-2 py-1 rounded hover:bg-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1"
          >
            <Scissors className="w-3 h-3" />
            <span>Split</span>
          </button>
          <button
            type="button"
            onClick={onJoinSelected}
            className="px-2 py-1 rounded hover:bg-white/10 text-xs font-medium text-zinc-200"
          >
            Join
          </button>
          <button
            type="button"
            onClick={onCopySelected}
            className="px-2 py-1 rounded hover:bg-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1"
          >
            <Copy className="w-3 h-3" />
            <span>Copy</span>
          </button>
          <button
            type="button"
            onClick={onDeleteSelected}
            aria-label="Delete selected line"
            title="Delete selected line"
            className="p-1.5 rounded hover:bg-red-500/20 text-zinc-300 hover:text-red-300"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-white/10 mx-1" />

          <button
            type="button"
            onClick={onToggleSnap}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition ${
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
            className={`p-1.5 rounded transition ${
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
            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition ${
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
        <div className="w-32 shrink-0 border-r border-white/10 bg-[#0b0b0e] flex flex-col text-[11px] font-medium text-zinc-300">
          <div className="h-5 border-b border-white/5 shrink-0" />

          <div className="h-7 px-2.5 flex items-center justify-between border-b border-white/5 shrink-0">
            <span className="flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5 text-zinc-400" />
              <span>Video</span>
            </span>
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

          <div className="h-7 px-2.5 flex items-center justify-between border-b border-white/5 shrink-0">
            <span className="flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-zinc-400" />
              <span>Sound</span>
            </span>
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
        <div className="flex-1 overflow-x-auto overflow-y-hidden relative">
          <div className="relative" style={{ width: totalW }}>
            {/* Playhead Needle */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-[#f4f1df] z-20 pointer-events-none"
              style={{ left: playheadLeft }}
            >
              <div className="w-2.5 h-2.5 -ml-[4px] rounded-sm bg-[#f4f1df]" />
            </div>

            {/* Time Ruler */}
            <div
              onClick={handleTrackSeek}
              className="h-5 border-b border-white/5 relative cursor-pointer text-[10px] font-mono text-zinc-500"
            >
              {tickMarks.map((s) => (
                <span
                  key={s}
                  className="absolute top-0.5 pl-1 border-l border-white/15 leading-none"
                  style={{ left: s * pxPerSec }}
                >
                  {formatRulerTime(s)}
                </span>
              ))}
            </div>

            {/* 1. Video Filmstrip Row */}
            <div
              onClick={handleTrackSeek}
              className={`h-7 border-b border-white/5 relative flex items-center overflow-hidden cursor-pointer ${
                prefs.videoVisible ? 'opacity-100' : 'opacity-35'
              }`}
            >
              <div
                className="h-5 rounded-md border border-white/10 overflow-hidden flex"
                style={{ width: Math.max(120, duration * pxPerSec) }}
              >
                {Array.from({
                  length: Math.max(8, Math.ceil((duration * pxPerSec) / 38)),
                }).map((_, idx) => (
                  <img
                    key={idx}
                    src={SITE_MEDIA.heroKitchen.webp}
                    alt=""
                    loading="lazy"
                    className="w-10 h-full object-cover border-r border-black/40 shrink-0 opacity-80"
                  />
                ))}
              </div>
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
              onClick={handleTrackSeek}
              className={`h-6 border-b border-white/5 relative flex items-center px-2 transition ${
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
            <div className="h-6 border-b border-white/5 relative flex items-center px-2">
              {project.style.soundFx === 'none' ? (
                <span className="text-[10px] text-zinc-500">
                  Sounds when captions appear show here (Sound effects, or Surprise me)
                </span>
              ) : (
                project.lines.map((l) => {
                  const s = l.words[0]?.start ?? 0;
                  return (
                    <div
                      key={`sfx_${l.id}`}
                      style={{ left: s * pxPerSec }}
                      className="absolute top-1 bottom-1 px-1.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-mono text-sky-200 flex items-center"
                    >
                      {project.style.soundFx}
                    </div>
                  );
                })
              )}
            </div>

            {/* 4. Sound Waveform Row */}
            <div
              onClick={handleTrackSeek}
              className={`h-7 border-b border-white/5 relative flex items-center gap-[3px] px-1 cursor-pointer ${
                prefs.soundMuted ? 'opacity-30' : ''
              }`}
            >
              {Array.from({ length: waveformCount }).map((_, i) => (
                <div
                  key={i}
                  className="w-[3px] bg-zinc-400/70 rounded-full shrink-0"
                  style={{
                    height: `${24 + Math.abs(Math.sin(i * 0.45) * 62 + ((i * 19) % 14))}%`,
                  }}
                />
              ))}
            </div>

            {/* 5. Music Row */}
            <div className="h-6 border-b border-white/5 relative flex items-center px-2">
              {project.style.musicTrack === 'none' ? (
                <span className="text-[10px] text-zinc-500">
                  Drop music or a video here to use its sound
                </span>
              ) : (
                <div
                  style={{ width: Math.max(160, duration * pxPerSec * 0.92) }}
                  className="h-4 rounded bg-purple-500/20 border border-purple-400/40 px-2 flex items-center text-[10px] text-purple-200 font-medium"
                >
                  Music · {project.style.musicTrack === 'lofi' ? 'Colombo Lo-Fi' : 'Creator Upbeat'}
                </div>
              )}
            </div>

            {/* 6. Lines Row */}
            <div className="h-7 border-b border-white/5 relative">
              {project.lines.map((l: CaptionLine) => {
                const s = l.words[0]?.start ?? 0;
                const e = l.words[l.words.length - 1]?.end ?? s + 1;
                const left = s * pxPerSec;
                const width = Math.max(32, (e - s) * pxPerSec);
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      onSelectLine(l.id);
                      if (cursorTool === 'cut') {
                        onSplitLineAtTime(l.id, currentTime);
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
            <div className="h-7 relative">
              {project.lines.flatMap((l) =>
                l.words.map((w, wIdx) => {
                  const left = w.start * pxPerSec;
                  const width = Math.max(22, (w.end - w.start) * pxPerSec);
                  const active = currentTime >= w.start && currentTime <= w.end;
                  return (
                    <button
                      key={`${l.id}_w_${wIdx}`}
                      type="button"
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
