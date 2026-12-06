import React, { useState } from 'react';
import {
  Bookmark,
  Clapperboard,
  Film,
  Sparkles,
  Trash2,
  Wand2,
  Zap,
} from 'lucide-react';
import {
  ALL_VIDEO_EFFECT_TYPES,
  VIDEO_EFFECT_DEFS,
  getVideoEffectDef,
} from '../../utils/studioEffects';
import { formatTime } from '../../utils/sinhala';
import type {
  LineLengthMode,
  Project,
  ProjectStyle,
  VideoEffect,
  VideoEffectType,
} from '../../types/capify';

export const StudioLineSettingsPanel: React.FC<{
  style: ProjectStyle;
  onPatchStyle: (patch: Partial<ProjectStyle>) => void;
  onReflowLines: (
    mode: LineLengthMode,
    exactWords: number | 'auto',
    applyTo: 'all' | 'selected'
  ) => void;
  onRemoveFillerWords: (applyTo: 'all' | 'selected') => void;
  onShiftSelectedLine: (deltaSec: number) => void;
  onAutoSyncTiming?: () => void;
  syncingTiming?: boolean;
  hasMediaTrack?: boolean;
  onSavePreset: () => void;
}> = ({
  style,
  onPatchStyle,
  onReflowLines,
  onRemoveFillerWords,
  onShiftSelectedLine,
  onAutoSyncTiming,
  syncingTiming = false,
  hasMediaTrack = false,
  onSavePreset,
}) => {
  const [applyTo, setApplyTo] = useState<'all' | 'selected'>('selected');

  const lengthModes: { id: LineLengthMode; label: string }[] = [
    { id: 'tight', label: 'Tight' },
    { id: 'balanced', label: 'Balanced' },
    { id: 'roomy', label: 'Roomy' },
  ];

  const wordCounts: (number | 'auto')[] = ['auto', 1, 2, 3, 4, 5, 6];

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-4 pt-3.5 pb-2.5 border-b border-white/10 flex items-center justify-between shrink-0">
        <h3 className="font-bold text-sm text-white">Line settings</h3>
        <button
          type="button"
          onClick={onSavePreset}
          aria-label="Save style preset"
          className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
        >
          <Bookmark className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <div>
          <div className="text-xs text-zinc-400 mb-1.5">Apply to</div>
          <div className="grid grid-cols-2 p-0.5 rounded-full bg-black/60 border border-white/15">
            {(
              [
                { id: 'all', label: 'All lines' },
                { id: 'selected', label: 'Selected line' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setApplyTo(opt.id)}
                className={`py-1.5 rounded-full text-xs font-semibold transition ${
                  applyTo === opt.id
                    ? 'bg-[#f4f1df] text-black'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-xs text-zinc-300 mb-1.5">Line length</div>
          <div className="grid grid-cols-3 p-0.5 rounded-full bg-black/60 border border-white/15">
            {lengthModes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onPatchStyle({ lineLengthMode: m.id, exactWordsPerLine: 'auto' });
                  onReflowLines(m.id, 'auto', applyTo);
                }}
                className={`py-1.5 rounded-full text-xs font-semibold transition ${
                  (style.lineLengthMode || 'balanced') === m.id
                    ? 'bg-[#f4f1df] text-black'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-xs text-zinc-300 mb-1.5">
            Or, exactly, words per line
          </div>
          <div className="grid grid-cols-7 p-0.5 rounded-full bg-black/60 border border-white/15">
            {wordCounts.map((cnt) => {
              const active = (style.exactWordsPerLine ?? 'auto') === cnt;
              return (
                <button
                  key={String(cnt)}
                  type="button"
                  onClick={() => {
                    onPatchStyle({ exactWordsPerLine: cnt });
                    onReflowLines(style.lineLengthMode || 'balanced', cnt, applyTo);
                  }}
                  className={`py-1.5 rounded-full text-[11px] font-semibold transition ${
                    active
                      ? 'bg-[#f4f1df] text-black'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {cnt === 'auto' ? 'Auto' : cnt}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-white/10">
          <div>
            <div className="text-xs font-medium text-zinc-200">
              Remove filler words
            </div>
            <div className="text-[11px] text-zinc-400">
              Strips um, uh, ඉතින්, මේ
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(style.removeFillerWords)}
            aria-label="Remove filler words"
            onClick={() => {
              const next = !style.removeFillerWords;
              onPatchStyle({ removeFillerWords: next });
              if (next) onRemoveFillerWords(applyTo);
            }}
            className={`w-10 h-5 rounded-full transition relative ${
              style.removeFillerWords ? 'bg-[#f4f1df]' : 'bg-zinc-700'
            }`}
          >
            <span
              className={`absolute top-0.5 w-4 h-4 rounded-full bg-black transition-all ${
                style.removeFillerWords ? 'left-5' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        {onAutoSyncTiming && (
          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="text-xs text-zinc-300 font-medium">
              Precision word sync
            </div>
            <button
              type="button"
              disabled={syncingTiming}
              onClick={onAutoSyncTiming}
              data-testid="auto-sync-timing-btn"
              className="w-full py-2 px-3 rounded-full bg-[#c8f53b]/15 hover:bg-[#c8f53b] text-[#c8f53b] hover:text-black border border-[#c8f53b]/40 text-xs font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {syncingTiming
                  ? 'Aligning to audio...'
                  : hasMediaTrack
                    ? 'Auto-sync captions to audio'
                    : 'Re-balance word timing'}
              </span>
            </button>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {hasMediaTrack
                ? 'Snaps line boundaries past silences and redistributes Sinhala & English words onto voice bursts.'
                : 'Distributes word timings proportionally by Sinhala & English syllable weight with zero overlaps.'}
            </p>
          </div>
        )}

        <div className="pt-2 border-t border-white/10 space-y-2">
          <div className="text-xs text-zinc-300">Move this line</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onShiftSelectedLine(-0.1)}
              className="px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/10 text-xs font-semibold text-white transition"
            >
              − Earlier
            </button>
            <button
              type="button"
              onClick={() => onShiftSelectedLine(0.1)}
              className="px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/10 text-xs font-semibold text-white transition"
            >
              + Later
            </button>
          </div>
          <p className="text-[11px] text-zinc-400">
            0.1 seconds a press. The other lines stay where they are.
          </p>
        </div>
      </div>
    </div>
  );
};

export const StudioVideoEffectsPanel: React.FC<{
  project: Project;
  onRunAutoEdit: (
    enabledTypes: VideoEffectType[],
    density: 'light' | 'medium' | 'lots'
  ) => void;
  onAddEffectAtPlayhead: (type: VideoEffectType) => void;
  onDeleteEffect: (effectId: string) => void;
  onSeekTo: (time: number) => void;
  onSavePreset: () => void;
}> = ({
  project,
  onRunAutoEdit,
  onAddEffectAtPlayhead,
  onDeleteEffect,
  onSeekTo,
  onSavePreset,
}) => {
  const [selectedAutoTypes, setSelectedAutoTypes] = useState<VideoEffectType[]>(
    ALL_VIDEO_EFFECT_TYPES
  );
  const [density, setDensity] = useState<'light' | 'medium' | 'lots'>('medium');

  const effects: VideoEffect[] = project.videoEffects || [];
  const zoomDefs = VIDEO_EFFECT_DEFS.filter((d) => d.category === 'zoom');
  const transitionDefs = VIDEO_EFFECT_DEFS.filter(
    (d) => d.category === 'transition'
  );

  const toggleType = (id: VideoEffectType) => {
    setSelectedAutoTypes((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleDragStart = (
    e: React.DragEvent<HTMLButtonElement>,
    type: VideoEffectType
  ) => {
    e.dataTransfer.setData('application/x-capify-effect', type);
    e.dataTransfer.setData('text/plain', type);
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-4 pt-3.5 pb-2.5 border-b border-white/10 flex items-center justify-between shrink-0">
        <h3 className="font-bold text-sm text-white">Video effects</h3>
        <button
          type="button"
          onClick={onSavePreset}
          aria-label="Save style preset"
          className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
        >
          <Bookmark className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
        {/* Auto edit card */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#f4f1df]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Auto edit</span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Capify reads your captions (the pauses, punchy words and long lines) and places effects for you. Your own effects stay.
          </p>

          <div>
            <div className="flex items-center justify-between text-[11px] mb-1.5">
              <span className="text-zinc-300">Use these</span>
              <button
                type="button"
                onClick={() =>
                  setSelectedAutoTypes((prev) =>
                    prev.length > 0 ? [] : ALL_VIDEO_EFFECT_TYPES
                  )
                }
                className="text-zinc-400 hover:text-white"
              >
                {selectedAutoTypes.length > 0 ? 'None' : 'All'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {VIDEO_EFFECT_DEFS.map((d) => {
                const enabled = selectedAutoTypes.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => toggleType(d.id)}
                    className={`px-2 py-1 rounded-full text-[10px] font-medium border transition ${
                      enabled
                        ? 'bg-white/[0.12] border-white/30 text-white'
                        : 'bg-black/40 border-white/10 text-zinc-500'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-zinc-300 mb-1.5">How many</div>
            <div className="grid grid-cols-3 p-0.5 rounded-full bg-black/60 border border-white/15">
              {(['light', 'medium', 'lots'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDensity(lvl)}
                  className={`py-1 rounded-full text-[11px] font-semibold capitalize transition ${
                    density === lvl
                      ? 'bg-[#f4f1df] text-black'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onRunAutoEdit(selectedAutoTypes, density)}
            className="w-full py-2 rounded-full bg-[#e6dfa8] hover:bg-[#c8f53b] text-black font-bold text-xs flex items-center justify-center gap-1.5 transition shadow"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Auto edit</span>
          </button>
        </div>

        {/* Zoom moves */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-300">Zoom moves</div>
          <div className="grid grid-cols-2 gap-2">
            {zoomDefs.map((d) => (
              <button
                key={d.id}
                type="button"
                draggable
                onDragStart={(e) => handleDragStart(e, d.id)}
                onClick={() => onAddEffectAtPlayhead(d.id)}
                title="Click to add at the playhead, or drag onto the Effects row of the timeline."
                className="rounded-xl border border-white/10 bg-white/[0.03] hover:border-[#c8f53b]/50 hover:bg-white/[0.06] p-2.5 text-left transition"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Film className="w-3 h-3 text-[#c8f53b] shrink-0" />
                  <span className="truncate">{d.label}</span>
                </div>
                <div className="text-[10px] text-zinc-400 mt-1 leading-snug">
                  {d.description}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Transitions */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-300">Transitions</div>
          <div className="grid grid-cols-2 gap-2">
            {transitionDefs.map((d) => (
              <button
                key={d.id}
                type="button"
                draggable
                onDragStart={(e) => handleDragStart(e, d.id)}
                onClick={() => onAddEffectAtPlayhead(d.id)}
                title="Click to add at the playhead, or drag onto the Effects row of the timeline."
                className="rounded-xl border border-white/10 bg-white/[0.03] hover:border-[#c8f53b]/50 hover:bg-white/[0.06] p-2.5 text-left transition"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Zap className="w-3 h-3 text-amber-300 shrink-0" />
                  <span className="truncate">{d.label}</span>
                </div>
                <div className="text-[10px] text-zinc-400 mt-1 leading-snug">
                  {d.description}
                </div>
              </button>
            ))}
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed pt-1">
            Click one to add it at the playhead, or drag it onto the Effects row of the timeline. Effects move the picture; captions stay put.
          </p>
        </div>

        {/* On your video */}
        <div className="pt-2 border-t border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">On your video</span>
            {effects.length > 0 && (
              <span className="text-[11px] font-mono text-[#c8f53b]">
                {effects.length}
              </span>
            )}
          </div>
          {effects.length === 0 ? (
            <div className="text-[11px] text-zinc-500">No effects yet.</div>
          ) : (
            <div className="space-y-1.5">
              {effects.map((fx) => {
                const def = getVideoEffectDef(fx.type);
                return (
                  <div
                    key={fx.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-black/50 border border-white/10 px-2.5 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onSeekTo(fx.start + 0.05)}
                      className="flex items-center gap-1.5 min-w-0 text-left hover:text-[#c8f53b]"
                    >
                      <Clapperboard className="w-3 h-3 text-[#c8f53b] shrink-0" />
                      <span className="truncate text-white font-medium">
                        {def.label}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                        {formatTime(fx.start)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteEffect(fx.id)}
                      aria-label={`Remove ${def.label} effect`}
                      className="text-zinc-500 hover:text-red-400 p-0.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
