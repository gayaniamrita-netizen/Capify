import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileJson,
  Plus,
  Shuffle,
  Sparkles,
  Star,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { CAPTION_LOOKS, DEFAULT_STYLE } from '../../constants/looks';
import {
  LATIN_FONT_OPTIONS,
  SINHALA_FONT_OPTIONS,
  mapWeightNumberToOption,
} from '../../utils/captionStyleSchema';
import {
  isCyanRiseStyleActive,
  type CyanRiseSensitivity,
} from '../../utils/cyanRiseEngine';
import { anchorToCoordinates } from '../../utils/studioEffects';
import { ApplyScopeSelector } from './ApplyScopeSelector';
import type {
  ApplyScope,
  BigWordColorMode,
  BigWordComesIn,
  BigWordFrequency,
  BigWordPosition,
  CaptionLook,
  FontWeightOption,
  HighlightMode,
  MotionComesIn,
  PositionAnchor,
  Project,
  ProjectStyle,
  ShadowMode,
  TextColorMode,
  WordsAppearMode,
} from '../../types/capify';

interface ScopedPanelProps {
  project: Project;
  style: ProjectStyle;
  scope: ApplyScope;
  onChangeScope: (scope: ApplyScope) => void;
  onPatchStyle: (patch: Partial<ProjectStyle>) => void;
  onSavePreset: () => void;
  onAnalyzeVoiceEmphasis?: (sensitivity?: CyanRiseSensitivity) => void;
  analyzingVoice?: boolean;
}

const LOOK_FILTER_CHIPS = [
  'All',
  'Custom',
  'Favorites',
  'Trending',
  'Clean',
  'Bold',
  'Motion',
  'Cinematic',
  'Glow',
  'Social',
];

const LOOK_SPECIMEN_MAP: Record<string, { top: string; bottom: string }> = {
  'lime-star-pop': { top: 'captions', bottom: 'star' },
  'premium-glow': { top: 'captions', bottom: 'premium' },
  'sliding-violet-box': { top: 'captions', bottom: 'slide' },
  'cyan-rise': { top: 'captions', bottom: 'rise' },
  'impact-slam': { top: 'captions', bottom: 'slam' },
  'ember-wipe': { top: 'captions', bottom: 'wipe' },
  'tilted-sticker': { top: 'captions', bottom: 'sticker' },
  'glow-stack': { top: 'captions', bottom: 'stack' },
  'lime-burst': { top: 'captions', bottom: 'burst' },
  'ruby-tilt': { top: 'captions', bottom: 'tilt' },
};

export const StudioStylesPanel: React.FC<{
  project: Project;
  savedCustomLooks: CaptionLook[];
  lookCategory: string;
  favorites: string[];
  onSelectCategory: (cat: string) => void;
  onToggleFavorite: (id: string) => void;
  onApplyLook: (id: string) => void;
  onSurpriseMe: () => void;
  onSavePreset: () => void;
  onOpenStyleBuilder: (seedLook?: CaptionLook) => void;
  onUploadStyleJson: (
    rawText: string,
    fileName: string
  ) => { ok: true } | { ok: false; error: string };
  onDownloadSampleJson: () => void;
  onExportLookJson: (look: CaptionLook) => void;
  onDeleteCustomLook: (id: string) => void;
}> = ({
  project,
  savedCustomLooks,
  lookCategory,
  favorites,
  onSelectCategory,
  onToggleFavorite,
  onApplyLook,
  onSurpriseMe,
  onSavePreset,
  onOpenStyleBuilder,
  onUploadStyleJson,
  onDownloadSampleJson,
  onExportLookJson,
  onDeleteCustomLook,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingJson, setIsDraggingJson] = useState(false);

  const mergedCustomMap = new Map<string, CaptionLook>();
  savedCustomLooks.forEach((l) => mergedCustomMap.set(l.id, { ...l, isCustom: true }));
  (project.savedCustomLooks || []).forEach((l) => {
    if (!mergedCustomMap.has(l.id)) {
      mergedCustomMap.set(l.id, { ...l, isCustom: true });
    }
  });
  const customLooks = Array.from(mergedCustomMap.values());
  const allLooks = [...customLooks, ...CAPTION_LOOKS];

  const filtered =
    lookCategory === 'All'
      ? allLooks
      : lookCategory === 'Custom'
        ? customLooks
        : lookCategory === 'Favorites'
          ? allLooks.filter((l) => favorites.includes(l.id))
          : allLooks.filter((l) => l.category === lookCategory);

  const handleJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const result = onUploadStyleJson(text, file.name);
      if (!result.ok) {
        setUploadError(result.error);
      } else {
        setUploadError(null);
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unable to read JSON file.'
      );
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-4 pt-3.5 pb-2.5 border-b border-white/10 flex items-center justify-between shrink-0">
        <h3 className="font-bold text-sm text-white">Styles</h3>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onSurpriseMe}
            className="text-[11px] text-[#c8f53b] hover:underline flex items-center gap-1"
          >
            <Shuffle className="w-3 h-3" />
            <span>Surprise me</span>
          </button>
          <button
            type="button"
            onClick={onSavePreset}
            aria-label="Save style preset"
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
          >
            <Star className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Create Style + Upload JSON Style Actions */}
      <div
        data-testid="style-json-dropzone"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingJson(true);
        }}
        onDragLeave={() => setIsDraggingJson(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingJson(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleJsonFile(f);
        }}
        className={`px-3 py-2.5 border-b border-white/10 space-y-2 shrink-0 transition ${
          isDraggingJson ? 'bg-[#c8f53b]/10' : 'bg-white/[0.02]'
        }`}
      >
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="open-style-builder-btn"
            onClick={() => onOpenStyleBuilder()}
            className="py-2 px-2.5 rounded-xl bg-[#c8f53b] text-black text-xs font-bold hover:brightness-105 transition flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Style</span>
          </button>
          <button
            type="button"
            data-testid="upload-style-json-btn"
            onClick={() => fileInputRef.current?.click()}
            className="py-2 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5 text-[#c8f53b]" />
            <span>Upload Style JSON</span>
          </button>
          <input
            ref={fileInputRef}
            data-testid="style-json-file-input"
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleJsonFile(f);
              e.target.value = '';
            }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-zinc-400 truncate">Drop .json or build custom</span>
          <button
            type="button"
            data-testid="download-sample-json-btn"
            onClick={onDownloadSampleJson}
            className="text-[#c8f53b] hover:underline font-medium flex items-center gap-1 shrink-0"
          >
            <FileJson className="w-3 h-3" />
            <span>Download Sample JSON</span>
          </button>
        </div>

        {uploadError && (
          <div
            role="alert"
            data-testid="style-json-error"
            className="rounded-xl bg-red-500/15 border border-red-500/40 px-2.5 py-2 text-[11px] text-red-200 flex items-start justify-between gap-2"
          >
            <div className="flex items-start gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
              <span className="break-words">{uploadError}</span>
            </div>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              aria-label="Dismiss JSON error"
              className="text-red-300 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="px-3 py-2 flex flex-wrap gap-1.5 border-b border-white/10 shrink-0">
        {LOOK_FILTER_CHIPS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onSelectCategory(c)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition ${
              lookCategory === c
                ? 'bg-[#f4f1df] text-black font-bold'
                : 'bg-white/[0.06] text-zinc-300 hover:text-white'
            }`}
          >
            {c === 'Favorites' ? '★' : c}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 p-5 text-center space-y-2">
            <p className="text-xs text-zinc-400">
              No custom styles yet. Create one or upload a JSON style preset.
            </p>
            <button
              type="button"
              onClick={() => onOpenStyleBuilder()}
              className="px-3 py-1.5 rounded-full bg-[#c8f53b] text-black text-xs font-bold"
            >
              Create Style
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {filtered.map((l) => {
              const active = project.lookId === l.id;
              const isFav = favorites.includes(l.id);
              const isCustom = Boolean(l.isCustom || l.customStyle);
              const specimen = LOOK_SPECIMEN_MAP[l.id] || {
                top: 'captions',
                bottom: l.name.split(' ').slice(-1)[0].toLowerCase(),
              };

              return (
                <div
                  key={l.id}
                  data-testid={`style-card-${l.id}`}
                  className={`min-h-[116px] rounded-xl border transition relative overflow-hidden ${
                    active
                      ? 'border-[#c8f53b] bg-[#c8f53b]/[0.08]'
                      : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`Favorite ${l.name}`}
                    onClick={() => onToggleFavorite(l.id)}
                    className="absolute top-2 right-2 text-zinc-400 hover:text-[#c8f53b] z-10 p-0.5"
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        isFav ? 'text-[#c8f53b] fill-[#c8f53b]' : ''
                      }`}
                    />
                  </button>
                  {isCustom && (
                    <div className="absolute top-1.5 left-1.5 z-10 flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={`Duplicate or edit ${l.name}`}
                        title="Duplicate / Edit"
                        onClick={() => onOpenStyleBuilder(l)}
                        className="p-1 rounded bg-black/60 hover:bg-black text-zinc-300 hover:text-[#c8f53b]"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Export ${l.name} JSON`}
                        title="Export JSON"
                        onClick={() => onExportLookJson(l)}
                        className="p-1 rounded bg-black/60 hover:bg-black text-zinc-300 hover:text-[#c8f53b]"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${l.name}`}
                        title="Delete custom style"
                        onClick={() => onDeleteCustomLook(l.id)}
                        className="p-1 rounded bg-black/60 hover:bg-black text-zinc-400 hover:text-red-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => onApplyLook(l.id)}
                    className="w-full h-full flex flex-col justify-between text-center p-2"
                  >
                    <div
                      className="h-[74px] w-full rounded-lg flex flex-col items-center justify-center leading-none px-1 mb-1.5"
                      style={{
                        background:
                          'radial-gradient(circle at 50% 60%, rgba(255,255,255,0.08), rgba(10,10,14,0.92))',
                      }}
                    >
                      <span
                        className="text-[10px] font-bold"
                        style={{ color: l.text || '#ffffff' }}
                      >
                        {specimen.top}
                      </span>
                      <span
                        className={`tracking-tight px-1.5 rounded ${
                          l.id === 'cyan-rise'
                            ? 'text-[21px] font-black mt-0.5'
                            : 'text-lg font-extrabold'
                        }`}
                        style={{
                          color: l.id === 'cyan-rise' ? '#00d4ff' : l.active,
                          backgroundColor: l.pill ? l.bg : 'transparent',
                          textShadow:
                            l.id === 'cyan-rise'
                              ? '0 0 16px rgba(0,212,255,0.9), 0 2px 4px rgba(0,0,0,0.95)'
                              : `0 0 14px ${l.glow}`,
                          transform: l.tilt ? `rotate(${l.tilt}deg)` : undefined,
                        }}
                      >
                        {specimen.bottom}
                      </span>
                    </div>
                    <div className="text-[11px] font-medium text-zinc-200 truncate w-full">
                      {l.name}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const StudioTextPanel: React.FC<ScopedPanelProps> = ({
  style,
  scope,
  onChangeScope,
  onPatchStyle,
  onSavePreset,
}) => {
  const sinhalaFonts = SINHALA_FONT_OPTIONS;
  const latinFonts = LATIN_FONT_OPTIONS;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ApplyScopeSelector
        title="Text"
        scope={scope}
        onChangeScope={onChangeScope}
        onSavePreset={onSavePreset}
      />

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="space-y-2.5">
          <div>
            <label className="sr-only" htmlFor="sinhala-font-select">
              Sinhala font family
            </label>
            <select
              id="sinhala-font-select"
              value={style.fontFamily || 'Noto Sans Sinhala'}
              onChange={(e) => onPatchStyle({ fontFamily: e.target.value })}
              className="w-full rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5 text-sm font-semibold text-white"
            >
              {sinhalaFonts.map((f) => (
                <option key={f} value={f} className="bg-zinc-900 text-white">
                  සිංහල · {f}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="sr-only" htmlFor="latin-font-select">
              Latin font family
            </label>
            <select
              id="latin-font-select"
              value={style.latinFontFamily || 'Montserrat'}
              onChange={(e) => onPatchStyle({ latinFontFamily: e.target.value })}
              className="w-full rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5 text-sm font-semibold text-white"
            >
              {latinFonts.map((f) => (
                <option key={f} value={f} className="bg-zinc-900 text-white">
                  Aa · {f}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-300">Size</span>
              <span className="font-mono tabular-nums text-zinc-200">
                {style.fontSizePercent ?? 100}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Text size percentage"
              min={60}
              max={170}
              value={style.fontSizePercent ?? 100}
              onChange={(e) =>
                onPatchStyle({ fontSizePercent: parseInt(e.target.value, 10) })
              }
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-300">Line height</span>
              <span className="font-mono tabular-nums text-zinc-200">
                {(style.lineHeight ?? 1.35).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              aria-label="Line height"
              min={1}
              max={2}
              step={0.05}
              value={style.lineHeight ?? 1.35}
              onChange={(e) =>
                onPatchStyle({ lineHeight: parseFloat(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-300">Letter spacing</span>
              <span className="font-mono tabular-nums text-zinc-200">
                {style.letterSpacing ?? 0}
              </span>
            </div>
            <input
              type="range"
              aria-label="Letter spacing"
              min={-2}
              max={10}
              step={1}
              value={style.letterSpacing ?? 0}
              onChange={(e) =>
                onPatchStyle({ letterSpacing: parseInt(e.target.value, 10) })
              }
              className="w-full"
            />
          </div>
        </div>

        <div>
          <div className="text-xs text-zinc-300 mb-2">Weight</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'medium', label: 'Medium' },
                { id: 'bold', label: 'Bold' },
                { id: 'heavy', label: 'Heavy' },
              ] as { id: FontWeightOption; label: string }[]
            ).map((wOpt) => {
              const effectiveWeight =
                typeof style.numericFontWeight === 'number'
                  ? mapWeightNumberToOption(style.numericFontWeight)
                  : style.fontWeight || 'bold';
              const active = effectiveWeight === wOpt.id;
              return (
                <button
                  key={wOpt.id}
                  type="button"
                  onClick={() =>
                    onPatchStyle({
                      fontWeight: wOpt.id,
                      numericFontWeight: undefined,
                    })
                  }
                  className={`py-2 rounded-xl text-xs font-semibold border transition ${
                    active
                      ? 'bg-[#f4f1df] text-black border-[#f4f1df]'
                      : 'bg-white/[0.04] text-zinc-200 border-white/10 hover:border-white/25'
                  }`}
                >
                  {wOpt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

const BIG_WORD_SWATCHES = [
  '#c4b5fd',
  '#f472b6',
  '#5eead4',
  '#d97706',
  '#fde68a',
  '#f9a8d4',
  '#99f6e4',
  '#fef08a',
  '#ffffff',
];

const TEXT_SWATCHES = [
  '#fef3c7',
  '#fde68a',
  '#e2e8f0',
  '#dcfce7',
  '#fce7f3',
  '#f5d0fe',
  '#fed7aa',
  '#ffffff',
];

export const StudioColorPanel: React.FC<ScopedPanelProps> = ({
  style,
  scope,
  onChangeScope,
  onPatchStyle,
  onSavePreset,
}) => {
  return (
    <div className="flex flex-col h-full min-h-0">
      <ApplyScopeSelector
        title="Colour and fill"
        scope={scope}
        onChangeScope={onChangeScope}
        onSavePreset={onSavePreset}
      />

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Big word colour */}
        <div className="space-y-2.5">
          <div className="text-xs font-medium text-zinc-300">Big word colour</div>
          <div className="grid grid-cols-5 p-0.5 rounded-full bg-black/60 border border-white/15">
            {(
              [
                { id: 'colour', label: 'Colour' },
                { id: 'gradient', label: 'Gradient' },
                { id: 'gold', label: 'Gold' },
                { id: 'silver', label: 'Silver' },
                { id: 'chrome', label: 'Chrome' },
              ] as { id: BigWordColorMode; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onPatchStyle({ bigWordColorMode: m.id })}
                className={`py-1.5 rounded-full text-[10px] font-semibold transition ${
                  (style.bigWordColorMode || 'colour') === m.id
                    ? 'bg-[#f4f1df] text-black'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {BIG_WORD_SWATCHES.map((hex) => {
              const selected =
                (style.bigWordColorMode || 'colour') === 'colour' &&
                (style.bigWordColor || '').toLowerCase() === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Set big word color ${hex}`}
                  onClick={() =>
                    onPatchStyle({ bigWordColor: hex, bigWordColorMode: 'colour' })
                  }
                  className={`w-6 h-6 rounded-full transition ${
                    selected
                      ? 'ring-2 ring-white ring-offset-2 ring-offset-[#14151a]'
                      : 'border border-white/20'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              );
            })}
            <label
              title="Custom color"
              className="w-6 h-6 rounded-full border border-white/30 cursor-pointer overflow-hidden"
              style={{
                background:
                  'conic-gradient(#f43f5e, #f59e0b, #c8f53b, #22d3ee, #8b5cf6, #f43f5e)',
              }}
            >
              <input
                type="color"
                aria-label="Custom big word colour"
                value={
                  (style.bigWordColor || '').startsWith('#')
                    ? style.bigWordColor
                    : '#99f6e4'
                }
                onChange={(e) =>
                  onPatchStyle({
                    bigWordColor: e.target.value,
                    bigWordColorMode: 'colour',
                  })
                }
                className="opacity-0 w-full h-full cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Text colour */}
        <div className="space-y-2.5 pt-3 border-t border-white/10">
          <div className="text-xs font-medium text-zinc-300">Text colour</div>
          <div className="grid grid-cols-2 p-0.5 rounded-full bg-black/60 border border-white/15">
            {(
              [
                { id: 'solid', label: 'Solid' },
                { id: 'gradient', label: 'Gradient' },
              ] as { id: TextColorMode; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onPatchStyle({ textColorMode: m.id })}
                className={`py-1.5 rounded-full text-xs font-semibold transition ${
                  (style.textColorMode || 'solid') === m.id ||
                  (m.id === 'gradient' &&
                    ['gradient', 'gold', 'silver', 'chrome'].includes(
                      style.textColorMode || ''
                    ))
                    ? 'bg-[#f4f1df] text-black'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {TEXT_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Set text color ${hex}`}
                onClick={() =>
                  onPatchStyle({ textColor: hex, textColorMode: 'solid' })
                }
                className={`w-6 h-6 rounded-full transition ${
                  style.textColor.toLowerCase() === hex &&
                  style.textColorMode === 'solid'
                    ? 'ring-2 ring-[#c8f53b] ring-offset-2 ring-offset-[#14151a]'
                    : 'border border-white/20'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <label
              title="Custom text colour"
              className="w-6 h-6 rounded-full border border-white/30 cursor-pointer overflow-hidden"
              style={{
                background:
                  'conic-gradient(#f43f5e, #f59e0b, #c8f53b, #22d3ee, #8b5cf6, #f43f5e)',
              }}
            >
              <input
                type="color"
                aria-label="Custom text colour"
                value={
                  (style.textColor || '').startsWith('#')
                    ? style.textColor
                    : '#ffffff'
                }
                onChange={(e) =>
                  onPatchStyle({
                    textColor: e.target.value,
                    textColorMode: 'solid',
                  })
                }
                className="opacity-0 w-full h-full cursor-pointer"
              />
            </label>
          </div>

          {/* Gradient Top / Bottom stops + Metal finish */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between gap-2 text-xs text-zinc-300">
              <span>Top</span>
              <div
                className="flex-1 h-2 rounded-full border border-white/15"
                style={{
                  background: `linear-gradient(90deg, ${style.textGradientTop || '#fff7d6'}, ${style.textGradientBottom || '#d4d4d8'})`,
                }}
              />
              <span>Bottom</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                <input
                  type="color"
                  aria-label="Gradient top color"
                  value={style.textGradientTop || '#fff7d6'}
                  onChange={(e) =>
                    onPatchStyle({
                      textGradientTop: e.target.value,
                      textColorMode: 'gradient',
                    })
                  }
                  className="w-6 h-6 rounded-full border-0 bg-transparent cursor-pointer"
                />
                <span>Top</span>
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                <span>Bottom</span>
                <input
                  type="color"
                  aria-label="Gradient bottom color"
                  value={style.textGradientBottom || '#d4d4d8'}
                  onChange={(e) =>
                    onPatchStyle({
                      textGradientBottom: e.target.value,
                      textColorMode: 'gradient',
                    })
                  }
                  className="w-6 h-6 rounded-full border-0 bg-transparent cursor-pointer"
                />
              </label>
            </div>

            <div>
              <div className="text-[11px] text-zinc-400 mb-1.5">Metal finish</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['gold', 'silver', 'chrome'] as const).map((finish) => (
                  <button
                    key={finish}
                    type="button"
                    onClick={() => onPatchStyle({ textColorMode: finish })}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize border transition ${
                      style.textColorMode === finish
                        ? 'bg-[#f4f1df] text-black border-[#f4f1df]'
                        : 'bg-white/[0.04] text-zinc-300 border-white/10'
                    }`}
                  >
                    {finish}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const StudioHighlightPanel: React.FC<ScopedPanelProps> = ({
  style,
  scope,
  onChangeScope,
  onPatchStyle,
  onSavePreset,
}) => {
  const options: { id: HighlightMode; label: string }[] = [
    { id: 'fill', label: 'Fill' },
    { id: 'colour', label: 'Colour' },
    { id: 'underline', label: 'Underline' },
    { id: 'fill-up', label: 'Fill-up' },
    { id: 'glow', label: 'Glow' },
    { id: 'none', label: 'None' },
  ];

  return (
    <div className="flex flex-col h-full min-h-0">
      <ApplyScopeSelector
        title="Highlight"
        scope={scope}
        onChangeScope={onChangeScope}
        onSavePreset={onSavePreset}
      />

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div>
          <div className="text-xs text-zinc-300 mb-2">The word being spoken</div>
          <div className="grid grid-cols-3 gap-2">
            {options.map((opt) => {
              const active = (style.highlightMode || 'fill') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onPatchStyle({
                      highlightMode: opt.id,
                      glowEnabled: opt.id === 'glow' || style.glowEnabled,
                      bgEnabled: opt.id === 'fill' ? style.bgEnabled : false,
                    })
                  }
                  className={`py-2.5 rounded-xl text-xs font-semibold border transition ${
                    active
                      ? 'bg-[#c8f53b]/15 border-[#c8f53b] text-white'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:border-white/25'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2 border-t border-white/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-300">Highlight colour</span>
            <input
              type="color"
              aria-label="Highlight accent colour"
              value={style.activeColor || '#c8f53b'}
              onChange={(e) => onPatchStyle({ activeColor: e.target.value })}
              className="w-8 h-6 rounded bg-transparent border-0 cursor-pointer"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-300">Word box pill</span>
            <input
              type="checkbox"
              aria-label="Toggle word box pill"
              checked={style.bgEnabled}
              onChange={(e) => {
                const enabled = e.target.checked;
                const needsVisibleBg =
                  enabled &&
                  (!style.bgColor ||
                    style.bgColor === 'rgba(0,0,0,0)' ||
                    style.bgColor === 'transparent');
                onPatchStyle({
                  bgEnabled: enabled,
                  ...(needsVisibleBg ? { bgColor: '#7c3aed' } : {}),
                });
              }}
              className="accent-[#c8f53b] w-4 h-4"
            />
          </div>
          {style.bgEnabled && (
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-300">Box pill colour</span>
              <input
                type="color"
                aria-label="Word box pill colour"
                value={style.bgColor.startsWith('#') ? style.bgColor : '#7c3aed'}
                onChange={(e) => onPatchStyle({ bgColor: e.target.value })}
                className="w-8 h-6 rounded bg-transparent border-0 cursor-pointer"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const StudioOutlineShadowPanel: React.FC<ScopedPanelProps> = ({
  style,
  scope,
  onChangeScope,
  onPatchStyle,
  onSavePreset,
}) => {
  const outlineSwatches = ['#000000', '#fef9c3', '#3b2f2f', '#475569'];
  const shadowSwatches = ['#000000', '#3f3f46', '#475569', '#fef3c7', '#fecdd3', '#cffafe'];

  return (
    <div className="flex flex-col h-full min-h-0">
      <ApplyScopeSelector
        title="Outline and shadow"
        scope={scope}
        onChangeScope={onChangeScope}
        onSavePreset={onSavePreset}
      />

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <div className="space-y-2.5">
          <div className="flex justify-between text-xs">
            <span className="text-zinc-300">Outline</span>
            <span className="font-mono text-zinc-200">
              {style.strokeWidth > 0 ? `${style.strokeWidth}px` : 'Off'}
            </span>
          </div>
          <input
            type="range"
            aria-label="Outline width"
            min={0}
            max={10}
            value={style.strokeWidth}
            onChange={(e) =>
              onPatchStyle({ strokeWidth: parseInt(e.target.value, 10) })
            }
            className="w-full"
          />
          <div className="flex items-center gap-2">
            {outlineSwatches.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Set outline color ${hex}`}
                onClick={() => onPatchStyle({ outlineColor: hex })}
                className={`w-6 h-6 rounded-full ${
                  (style.outlineColor || '#000000') === hex
                    ? 'ring-2 ring-white ring-offset-2 ring-offset-[#14151a]'
                    : 'border border-white/25'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <label
              className="w-6 h-6 rounded-full border border-white/25 cursor-pointer overflow-hidden"
              style={{
                background:
                  'conic-gradient(#f43f5e, #f59e0b, #c8f53b, #22d3ee, #8b5cf6, #f43f5e)',
              }}
            >
              <input
                type="color"
                aria-label="Custom outline colour"
                value={style.outlineColor || '#000000'}
                onChange={(e) => onPatchStyle({ outlineColor: e.target.value })}
                className="opacity-0 w-full h-full cursor-pointer"
              />
            </label>
          </div>
        </div>

        <div className="space-y-3 pt-3 border-t border-white/10">
          <div className="text-xs text-zinc-300">Shadow</div>
          <div className="grid grid-cols-4 p-0.5 rounded-full bg-black/60 border border-white/15">
            {(
              [
                { id: 'none', label: 'None' },
                { id: 'drop', label: 'Drop' },
                { id: 'glow', label: 'Glow' },
                { id: '3d', label: '3D lift' },
              ] as { id: ShadowMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onPatchStyle({
                    shadowMode: opt.id,
                    glowEnabled: opt.id === 'glow',
                  })
                }
                className={`py-1.5 rounded-full text-[11px] font-semibold transition ${
                  (style.shadowMode || 'drop') === opt.id
                    ? 'bg-[#f4f1df] text-black'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {shadowSwatches.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Set shadow color ${hex}`}
                onClick={() =>
                  onPatchStyle({
                    shadowColor: hex,
                    ...(style.shadowMode === 'glow' ? { glowColor: hex } : {}),
                  })
                }
                className={`w-6 h-6 rounded-full ${
                  (style.shadowColor || '#000000') === hex
                    ? 'ring-2 ring-white ring-offset-2 ring-offset-[#14151a]'
                    : 'border border-white/25'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <label
              title="Custom shadow colour"
              className="w-6 h-6 rounded-full border border-white/25 cursor-pointer overflow-hidden"
              style={{
                background:
                  'conic-gradient(#f43f5e, #f59e0b, #c8f53b, #22d3ee, #8b5cf6, #f43f5e)',
              }}
            >
              <input
                type="color"
                aria-label="Custom shadow colour"
                value={
                  (style.shadowColor || '').startsWith('#')
                    ? style.shadowColor
                    : '#000000'
                }
                onChange={(e) =>
                  onPatchStyle({
                    shadowColor: e.target.value,
                    ...(style.shadowMode === 'glow'
                      ? { glowColor: e.target.value }
                      : {}),
                  })
                }
                className="opacity-0 w-full h-full cursor-pointer"
              />
            </label>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-300">Opacity</span>
              <span className="font-mono text-zinc-200">
                {style.shadowOpacity ?? 88}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Shadow opacity"
              min={0}
              max={100}
              value={style.shadowOpacity ?? 88}
              onChange={(e) =>
                onPatchStyle({ shadowOpacity: parseInt(e.target.value, 10) })
              }
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-300">Softness</span>
              <span className="font-mono text-zinc-200">
                {style.shadowSoftness ?? 100}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Shadow softness"
              min={0}
              max={100}
              value={style.shadowSoftness ?? 100}
              onChange={(e) =>
                onPatchStyle({
                  shadowSoftness: parseInt(e.target.value, 10),
                  shadowBlur: undefined,
                })
              }
              className="w-full"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

const CyanRiseControlsBlock: React.FC<{
  style: ProjectStyle;
  onPatchStyle: (patch: Partial<ProjectStyle>) => void;
  onAnalyzeVoiceEmphasis?: (sensitivity?: CyanRiseSensitivity) => void;
  analyzingVoice?: boolean;
}> = ({ style, onPatchStyle, onAnalyzeVoiceEmphasis, analyzingVoice }) => {
  const sensitivityOpts: { id: CyanRiseSensitivity; label: string }[] = [
    { id: 'selective', label: 'Selective' },
    { id: 'balanced', label: 'Balanced' },
    { id: 'expressive', label: 'Expressive' },
  ];

  return (
    <div
      data-testid="cyan-rise-controls"
      className="rounded-xl border border-[#00d4ff]/35 bg-[#00d4ff]/[0.06] p-3.5 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#00d4ff]" />
          <span className="text-xs font-bold text-[#7df9ff]">
            Cyan Rise Animation &amp; Voice
          </span>
        </div>
        {onAnalyzeVoiceEmphasis && (
          <button
            type="button"
            disabled={analyzingVoice}
            onClick={() => onAnalyzeVoiceEmphasis(style.cyanRiseSensitivity || 'balanced')}
            className="px-2.5 py-1 rounded-lg bg-[#00d4ff]/20 hover:bg-[#00d4ff]/30 border border-[#00d4ff]/45 text-[11px] font-semibold text-[#7df9ff] transition disabled:opacity-50"
          >
            {analyzingVoice ? 'Analyzing...' : 'Re-analyze voice'}
          </button>
        )}
      </div>

      <div>
        <div className="text-[11px] text-zinc-300 mb-1.5">Voice emphasis detection</div>
        <div className="grid grid-cols-3 gap-1.5">
          {sensitivityOpts.map((opt) => {
            const active = (style.cyanRiseSensitivity || 'balanced') === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onPatchStyle({ cyanRiseSensitivity: opt.id });
                  onAnalyzeVoiceEmphasis?.(opt.id);
                }}
                className={`py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                  active
                    ? 'bg-[#00d4ff]/20 border-[#00d4ff] text-[#7df9ff]'
                    : 'bg-black/40 border-white/10 text-zinc-300 hover:border-white/25'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex justify-between text-[11px] mb-1">
          <span className="text-zinc-300">Emphasized word size</span>
          <span className="font-mono text-[#7df9ff]">
            {style.cyanRiseScalePercent ?? 122}%
          </span>
        </div>
        <input
          type="range"
          aria-label="Cyan Rise emphasized word scale percentage"
          min={110}
          max={135}
          step={1}
          value={style.cyanRiseScalePercent ?? 122}
          onChange={(e) =>
            onPatchStyle({ cyanRiseScalePercent: parseInt(e.target.value, 10) })
          }
          className="w-full"
        />
      </div>

      <div>
        <div className="flex justify-between text-[11px] mb-1">
          <span className="text-zinc-300">Cyan glow intensity</span>
          <span className="font-mono text-[#7df9ff]">
            {style.cyanRiseIntensity ?? 80}%
          </span>
        </div>
        <input
          type="range"
          aria-label="Cyan Rise glow intensity"
          min={15}
          max={100}
          step={5}
          value={style.cyanRiseIntensity ?? 80}
          onChange={(e) =>
            onPatchStyle({ cyanRiseIntensity: parseInt(e.target.value, 10) })
          }
          className="w-full"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="flex justify-between text-[11px] mb-1">
            <span className="text-zinc-300">Rise speed</span>
            <span className="font-mono text-zinc-200">
              {style.cyanRiseDurationMs ?? 360}ms
            </span>
          </div>
          <input
            type="range"
            aria-label="Cyan Rise duration milliseconds"
            min={220}
            max={600}
            step={20}
            value={style.cyanRiseDurationMs ?? 360}
            onChange={(e) =>
              onPatchStyle({ cyanRiseDurationMs: parseInt(e.target.value, 10) })
            }
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1">
            <span className="text-zinc-300">Rise lift</span>
            <span className="font-mono text-zinc-200">
              {style.cyanRiseOffsetPx ?? 18}px
            </span>
          </div>
          <input
            type="range"
            aria-label="Cyan Rise lift offset pixels"
            min={8}
            max={28}
            step={2}
            value={style.cyanRiseOffsetPx ?? 18}
            onChange={(e) =>
              onPatchStyle({ cyanRiseOffsetPx: parseInt(e.target.value, 10) })
            }
            className="w-full"
          />
        </div>
      </div>
    </div>
  );
};

export const StudioMotionPanel: React.FC<ScopedPanelProps> = ({
  project,
  style,
  scope,
  onChangeScope,
  onPatchStyle,
  onSavePreset,
  onAnalyzeVoiceEmphasis,
  analyzingVoice,
}) => {
  const wordsAppearOpts: { id: WordsAppearMode; label: string }[] = [
    { id: 'one', label: 'One' },
    { id: 'two', label: 'Two' },
    { id: 'three', label: 'Three' },
    { id: 'buildup', label: 'Build up' },
    { id: 'whole', label: 'Whole line' },
  ];

  const comesInOpts: { id: MotionComesIn; label: string }[] = [
    { id: 'none', label: 'None' },
    { id: 'fade', label: 'Fade' },
    { id: 'rise', label: 'Rise' },
    { id: 'word-rise', label: 'Word rise' },
    { id: 'slam', label: 'Slam' },
    { id: 'slide-up', label: 'Slide up' },
    { id: 'slide-down', label: 'Slide down' },
    { id: 'pop', label: 'Pop' },
    { id: 'zoom', label: 'Zoom' },
    { id: 'bounce', label: 'Bounce' },
    { id: 'blur', label: 'Blur' },
    { id: 'type', label: 'Type' },
  ];

  return (
    <div className="flex flex-col h-full min-h-0">
      <ApplyScopeSelector
        title="Motion"
        scope={scope}
        onChangeScope={onChangeScope}
        onSavePreset={onSavePreset}
      />

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {isCyanRiseStyleActive(project.lookId) && (
          <CyanRiseControlsBlock
            style={style}
            onPatchStyle={onPatchStyle}
            onAnalyzeVoiceEmphasis={onAnalyzeVoiceEmphasis}
            analyzingVoice={analyzingVoice}
          />
        )}

        <div>
          <div className="text-xs text-zinc-300 mb-2">Words appear</div>
          <div className="grid grid-cols-3 gap-2">
            {wordsAppearOpts.map((opt) => {
              const active = (style.wordsAppear || 'whole') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onPatchStyle({ wordsAppear: opt.id, exactWordsPerLine: 'auto' })
                  }
                  className={`py-2 px-2 rounded-xl text-xs font-semibold border transition ${
                    active
                      ? 'bg-[#c8f53b]/15 border-[#c8f53b] text-white'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:border-white/25'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="text-xs text-zinc-300 mb-2">Comes in</div>
          <div className="grid grid-cols-3 gap-2">
            {comesInOpts.map((opt) => {
              const active = (style.comesIn || 'fade') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPatchStyle({ comesIn: opt.id })}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold border transition ${
                    active
                      ? 'bg-[#c8f53b]/15 border-[#c8f53b] text-white'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:border-white/25'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export const StudioBigWordPanel: React.FC<ScopedPanelProps> = ({
  project,
  style,
  scope,
  onChangeScope,
  onPatchStyle,
  onSavePreset,
  onAnalyzeVoiceEmphasis,
  analyzingVoice,
}) => {
  const freqOpts: { id: BigWordFrequency; label: string }[] = [
    { id: 'few', label: 'A few' },
    { id: 'some', label: 'Some' },
    { id: 'many', label: 'Many' },
  ];
  const comesInOpts: { id: BigWordComesIn; label: string }[] = [
    { id: 'rise', label: 'Rise' },
    { id: 'wipe', label: 'Wipe' },
    { id: 'open', label: 'Open' },
    { id: 'settle', label: 'Settle' },
    { id: 'fade', label: 'Fade' },
    { id: 'tilt-up', label: 'Tilt up' },
    { id: 'marker', label: 'Marker' },
    { id: 'from-line', label: 'From line' },
  ];
  const whereOpts: { id: BigWordPosition; label: string }[] = [
    { id: 'middle', label: 'Middle' },
    { id: 'chest', label: 'Chest' },
    { id: 'low', label: 'Low' },
  ];

  return (
    <div className="flex flex-col h-full min-h-0">
      <ApplyScopeSelector
        title="Big word"
        scope={scope}
        onChangeScope={onChangeScope}
        onSavePreset={onSavePreset}
      />

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {isCyanRiseStyleActive(project.lookId) && (
          <CyanRiseControlsBlock
            style={style}
            onPatchStyle={onPatchStyle}
            onAnalyzeVoiceEmphasis={onAnalyzeVoiceEmphasis}
            analyzingVoice={analyzingVoice}
          />
        )}

        <div>
          <div className="text-xs text-zinc-300 mb-2">How many lines get one</div>
          <div className="grid grid-cols-3 gap-2">
            {freqOpts.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPatchStyle({ bigWordFrequency: opt.id })}
                className={`py-2 rounded-xl text-xs font-semibold border transition ${
                  (style.bigWordFrequency || 'some') === opt.id
                    ? 'bg-[#c8f53b]/15 border-[#c8f53b] text-white'
                    : 'bg-white/[0.04] border-white/10 text-zinc-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-zinc-400 mt-1.5">
            The big word&apos;s colour is in Colour and fill.
          </p>
        </div>

        <div>
          <div className="text-xs text-zinc-300 mb-2">Comes in</div>
          <div className="grid grid-cols-4 gap-1.5">
            {comesInOpts.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPatchStyle({ bigWordComesIn: opt.id })}
                className={`py-2 px-1 rounded-xl text-[11px] font-semibold border transition ${
                  (style.bigWordComesIn || 'from-line') === opt.id
                    ? 'bg-[#c8f53b]/15 border-[#c8f53b] text-white'
                    : 'bg-white/[0.04] border-white/10 text-zinc-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-xs text-zinc-300 mb-2">Where</div>
          <div className="grid grid-cols-3 gap-2">
            {whereOpts.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onPatchStyle({
                    bigWordPosition: opt.id,
                    verticalPos:
                      opt.id === 'middle' ? 50 : opt.id === 'chest' ? 60 : 72,
                  })
                }
                className={`py-2 rounded-xl text-xs font-semibold border transition ${
                  (style.bigWordPosition || 'low') === opt.id
                    ? 'bg-[#c8f53b]/15 border-[#c8f53b] text-white'
                    : 'bg-white/[0.04] border-white/10 text-zinc-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-zinc-400 mt-2 leading-relaxed">
            To pick a line&apos;s big word yourself, open Quick, click a word, and toggle Big word.
          </p>
        </div>
      </div>
    </div>
  );
};

const ANCHOR_GRID: PositionAnchor[] = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'middle-center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];

export const StudioPositionPanel: React.FC<ScopedPanelProps> = ({
  style,
  scope,
  onChangeScope,
  onPatchStyle,
  onSavePreset,
}) => {
  const [showBehindAdjust, setShowBehindAdjust] = useState(false);

  return (
    <div className="flex flex-col h-full min-h-0">
      <ApplyScopeSelector
        title="Position"
        scope={scope}
        onChangeScope={onChangeScope}
        onSavePreset={onSavePreset}
      />

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="flex items-start gap-3">
          {/* 3x3 anchor grid */}
          <div className="grid grid-cols-3 gap-1 p-1.5 rounded-xl bg-black/50 border border-white/10 shrink-0">
            {ANCHOR_GRID.map((anc) => {
              const active = (style.positionAnchor || 'bottom-center') === anc;
              return (
                <button
                  key={anc}
                  type="button"
                  aria-label={`Align ${anc}`}
                  onClick={() => {
                    const coords = anchorToCoordinates(anc);
                    onPatchStyle({
                      positionAnchor: anc,
                      horizontalPos: coords.horizontalPos,
                      verticalPos: coords.verticalPos,
                    });
                  }}
                  className={`w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-bold transition ${
                    active
                      ? 'bg-[#f4f1df] text-black'
                      : 'bg-white/[0.05] text-zinc-400 hover:text-white'
                  }`}
                >
                  ≡
                </button>
              );
            })}
          </div>

          <div className="flex-1 space-y-2.5 min-w-0">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-zinc-300">Across</span>
                <span className="font-mono text-zinc-200">
                  {style.horizontalPos ?? 50}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Across position percentage"
                min={10}
                max={90}
                value={style.horizontalPos ?? 50}
                onChange={(e) =>
                  onPatchStyle({ horizontalPos: parseInt(e.target.value, 10) })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-zinc-300">Down</span>
                <span className="font-mono text-zinc-200">
                  {style.verticalPos ?? 70}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Down position percentage"
                min={12}
                max={92}
                value={style.verticalPos ?? 70}
                onChange={(e) =>
                  onPatchStyle({ verticalPos: parseInt(e.target.value, 10) })
                }
                className="w-full"
              />
            </div>
          </div>
        </div>

        <p className="text-[11px] text-zinc-400">
          You can also drag the captions on the video.
        </p>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-zinc-300">Rotate</span>
            <span className="font-mono text-zinc-200">
              {style.rotateDeg ?? 0}°
            </span>
          </div>
          <input
            type="range"
            aria-label="Rotate captions"
            min={-25}
            max={25}
            value={style.rotateDeg ?? 0}
            onChange={(e) =>
              onPatchStyle({ rotateDeg: parseInt(e.target.value, 10) })
            }
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-zinc-300">See-through</span>
            <span className="font-mono text-zinc-200">
              {(style.opacity ?? 100) >= 99 ? 'Solid' : `${style.opacity}%`}
            </span>
          </div>
          <input
            type="range"
            aria-label="Caption opacity"
            min={20}
            max={100}
            value={style.opacity ?? 100}
            onChange={(e) =>
              onPatchStyle({ opacity: parseInt(e.target.value, 10) })
            }
            className="w-full"
          />
        </div>

        {/* Text behind the person */}
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <UserCheck className="w-4 h-4 text-[#c8f53b] shrink-0" />
              <div>
                <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <span>Text behind the person</span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-300/20 text-amber-200 text-[9px] font-bold">
                    New
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400">
                  Use the person button on any line
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowBehindAdjust((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-zinc-200 flex items-center gap-1 shrink-0"
            >
              <span>Adjust</span>
              {showBehindAdjust ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          </div>

          {showBehindAdjust && (
            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <label className="flex items-center justify-between cursor-pointer text-xs">
                <span className="text-zinc-300">Enable depth mask</span>
                <input
                  type="checkbox"
                  checked={style.behindPerson}
                  onChange={(e) => onPatchStyle({ behindPerson: e.target.checked })}
                  className="accent-[#c8f53b] w-4 h-4"
                />
              </label>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Edge feathering</span>
                  <span className="font-mono text-zinc-200">
                    {style.behindPersonSoftness ?? 35}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={style.behindPersonSoftness ?? 35}
                  onChange={(e) =>
                    onPatchStyle({
                      behindPersonSoftness: parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
