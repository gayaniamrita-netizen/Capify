import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pause, Play, Sparkles, X } from 'lucide-react';
import { CAPTION_LOOKS, applyLookToProjectStyle } from '../../constants/looks';
import { SITE_MEDIA } from '../../constants/mediaAssets';
import {
  LATIN_FONT_OPTIONS,
  SINHALA_FONT_OPTIONS,
  buildDefaultStyleSchema,
  normalizeWeightNumber,
  projectStyleToCaptionStyleSchema,
} from '../../utils/captionStyleSchema';
import { LiveCaptionOverlay } from './LiveCaptionOverlay';
import type {
  CaptionLook,
  CaptionStyleSchema,
  CaptionWord,
  ProjectStyle,
  StyleAnimationType,
  TextCaseMode,
} from '../../types/capify';

interface CustomStyleBuilderModalProps {
  initialSchema?: CaptionStyleSchema;
  availableLooks: CaptionLook[];
  currentStyle: ProjectStyle;
  sampleWords?: CaptionWord[];
  onLivePreview?: (schema: CaptionStyleSchema) => void;
  onSaveAndApply: (schema: CaptionStyleSchema) => void;
  onSaveAndExportJson: (schema: CaptionStyleSchema) => void;
  onCancel: () => void;
}

const DEFAULT_PREVIEW_WORDS: CaptionWord[] = [
  { text: 'අද', start: 0, end: 0.5 },
  { text: 'අපි', start: 0.5, end: 1.0 },
  { text: 'අලුත්', start: 1.0, end: 1.5, emphasized: true, isBigWord: true },
  { text: 'recipe', start: 1.5, end: 2.0 },
  { text: 'එකක්', start: 2.0, end: 2.5 },
  { text: 'හදමු.', start: 2.5, end: 3.1 },
];

type BuilderSectionTab = 'typography' | 'colors' | 'layout';

const TEXT_CASE_OPTIONS: { id: TextCaseMode; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'uppercase', label: 'UPPERCASE' },
  { id: 'lowercase', label: 'lowercase' },
  { id: 'capitalize', label: 'Title Case' },
];

const ANIMATION_OPTIONS: { id: StyleAnimationType; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'pop-scale', label: 'Pop Scale' },
  { id: 'fade-up', label: 'Fade Up' },
  { id: 'rise', label: 'Rise' },
  { id: 'slam', label: 'Slam' },
  { id: 'slide', label: 'Slide' },
  { id: 'glow', label: 'Glow' },
];

const WEIGHT_OPTIONS = [400, 500, 600, 700, 800, 900];

export const CustomStyleBuilderModal: React.FC<CustomStyleBuilderModalProps> = ({
  initialSchema,
  availableLooks,
  currentStyle,
  sampleWords,
  onLivePreview,
  onSaveAndApply,
  onSaveAndExportJson,
  onCancel,
}) => {
  const [schema, setSchema] = useState<CaptionStyleSchema>(() =>
    initialSchema
      ? JSON.parse(JSON.stringify(initialSchema))
      : buildDefaultStyleSchema('My Custom Style')
  );
  const [sectionTab, setSectionTab] = useState<BuilderSectionTab>('typography');
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [activeWordIdx, setActiveWordIdx] = useState(2);
  const [duplicateSourceId, setDuplicateSourceId] = useState<string>('');
  const [nameError, setNameError] = useState<string | null>(null);
  const onLivePreviewRef = useRef(onLivePreview);
  onLivePreviewRef.current = onLivePreview;

  const previewWords = useMemo(
    () => (sampleWords && sampleWords.length >= 2 ? sampleWords : DEFAULT_PREVIEW_WORDS),
    [sampleWords]
  );

  useEffect(() => {
    onLivePreviewRef.current?.(schema);
  }, [schema]);

  useEffect(() => {
    if (!previewPlaying || previewWords.length === 0) return;
    const id = window.setInterval(() => {
      setActiveWordIdx((prev) => (prev + 1) % previewWords.length);
    }, 650);
    return () => window.clearInterval(id);
  }, [previewPlaying, previewWords.length]);

  const handleDuplicateFromLook = (lookId: string) => {
    setDuplicateSourceId(lookId);
    if (!lookId) return;
    const found =
      availableLooks.find((l) => l.id === lookId) ||
      CAPTION_LOOKS.find((l) => l.id === lookId);
    if (!found) return;
    if (found.customStyle) {
      const cloned: CaptionStyleSchema = JSON.parse(
        JSON.stringify(found.customStyle)
      );
      cloned.id = `custom_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      cloned.name = `${found.name} Copy`;
      cloned.category = 'Custom';
      setSchema(cloned);
      return;
    }
    const appliedStyle = applyLookToProjectStyle(found, currentStyle);
    const derived = projectStyleToCaptionStyleSchema(appliedStyle, {
      id: `custom_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: `${found.name} Custom`,
      category: 'Custom',
      anim: found.anim,
    });
    setSchema(derived);
  };

  const updateTypography = (
    patch: Partial<CaptionStyleSchema['typography']>
  ) => {
    setSchema((prev) => ({
      ...prev,
      typography: { ...prev.typography, ...patch },
    }));
  };

  const updateColors = (patch: Partial<CaptionStyleSchema['colors']>) => {
    setSchema((prev) => ({
      ...prev,
      colors: { ...prev.colors, ...patch },
    }));
  };

  const updateShadow = (
    patch: Partial<NonNullable<CaptionStyleSchema['colors']['shadow']>>
  ) => {
    setSchema((prev) => ({
      ...prev,
      colors: {
        ...prev.colors,
        shadow: {
          x: 0,
          y: 3,
          blur: 10,
          color: '#000000',
          opacity: 88,
          ...(prev.colors.shadow || {}),
          ...patch,
        },
      },
    }));
  };

  const updatePill = (
    patch: Partial<NonNullable<CaptionStyleSchema['colors']['backgroundPill']>>
  ) => {
    setSchema((prev) => ({
      ...prev,
      colors: {
        ...prev.colors,
        backgroundPill: {
          enabled: false,
          color: '#7c3aed',
          paddingX: 10,
          paddingY: 6,
          borderRadius: 12,
          opacity: 100,
          ...(prev.colors.backgroundPill || {}),
          ...patch,
        },
      },
    }));
  };

  const updateLayout = (patch: Partial<CaptionStyleSchema['layout']>) => {
    setSchema((prev) => ({
      ...prev,
      layout: { ...prev.layout, ...patch },
    }));
  };

  const updateAnimation = (
    patch: Partial<CaptionStyleSchema['animation']>
  ) => {
    setSchema((prev) => ({
      ...prev,
      animation: { ...prev.animation, ...patch },
    }));
  };

  const validateAndSubmit = (mode: 'save' | 'export') => {
    const trimmed = schema.name.trim();
    if (!trimmed) {
      setNameError('Enter a style name before saving.');
      return;
    }
    setNameError(null);
    const finalized: CaptionStyleSchema = {
      ...schema,
      id:
        schema.id ||
        `custom_${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()}`,
      name: trimmed,
      category: 'Custom',
    };
    if (mode === 'export') {
      onSaveAndExportJson(finalized);
    } else {
      onSaveAndApply(finalized);
    }
  };

  const shadow = schema.colors.shadow || {
    x: 0,
    y: 3,
    blur: 10,
    color: '#000000',
    opacity: 88,
  };
  const pill = schema.colors.backgroundPill || {
    enabled: false,
    color: '#7c3aed',
    paddingX: 10,
    paddingY: 6,
    borderRadius: 12,
    opacity: 100,
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create custom caption style"
      data-testid="custom-style-builder-modal"
      className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="glass rounded-2xl w-full max-w-5xl max-h-[92vh] overflow-hidden border border-white/15 shadow-2xl flex flex-col bg-[#101116]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#c8f53b]" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              Custom Caption Style Builder
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close style builder"
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main 2-column body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-y-auto md:overflow-hidden">
          {/* Left: Live Video Overlay Preview */}
          <div className="md:w-[330px] shrink-0 border-b md:border-b-0 md:border-r border-white/10 bg-[#08090c] p-4 flex flex-col items-center justify-between gap-3">
            <div className="w-full max-w-[260px] aspect-[9/16] rounded-2xl overflow-hidden relative border border-white/15 bg-zinc-950 shadow-xl">
              <img
                src={SITE_MEDIA.heroKitchen.webp}
                alt="Live caption style preview"
                className="w-full h-full object-cover brightness-90"
              />
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(to top, rgba(5,6,8,0.88) 6%, rgba(5,6,8,0.22) 55%, rgba(5,6,8,0.35) 100%)',
                }}
              />
              <LiveCaptionOverlay
                schema={schema}
                words={previewWords}
                activeWordIndex={activeWordIdx}
                previewScale={0.62}
              />
            </div>

            <div className="w-full max-w-[260px] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPreviewPlaying((v) => !v)}
                className="px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-semibold text-white flex items-center gap-1.5 transition"
              >
                {previewPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 text-[#c8f53b]" />
                    <span>Pause word loop</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 text-[#c8f53b]" />
                    <span>Play word loop</span>
                  </>
                )}
              </button>
              <div className="flex items-center gap-1">
                {previewWords.slice(0, 4).map((w, i) => (
                  <button
                    key={`${w.text}_${i}`}
                    type="button"
                    onClick={() => {
                      setPreviewPlaying(false);
                      setActiveWordIdx(i);
                    }}
                    className={`w-6 h-6 rounded-md text-[11px] font-mono font-bold transition ${
                      activeWordIdx % previewWords.length === i
                        ? 'bg-[#c8f53b] text-black'
                        : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Style Controls */}
          <div className="flex-1 min-w-0 flex flex-col min-h-0">
            {/* Name, Duplicate & Casing Top Row */}
            <div className="p-4 border-b border-white/10 space-y-3 shrink-0 bg-[#121319]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="builder-style-name-input"
                    className="block text-[11px] font-medium text-zinc-400 mb-1"
                  >
                    Style name
                  </label>
                  <input
                    id="builder-style-name-input"
                    data-testid="builder-style-name"
                    type="text"
                    value={schema.name}
                    onChange={(e) => {
                      setNameError(null);
                      setSchema((prev) => ({ ...prev, name: e.target.value }));
                    }}
                    placeholder="e.g. Colombo Neon Pop"
                    className="w-full rounded-xl bg-black/60 border border-white/15 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#c8f53b]"
                  />
                  {nameError && (
                    <p className="text-[11px] text-red-400 mt-1">{nameError}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="builder-duplicate-select"
                    className="block text-[11px] font-medium text-zinc-400 mb-1"
                  >
                    Start from or duplicate preset
                  </label>
                  <select
                    id="builder-duplicate-select"
                    value={duplicateSourceId}
                    onChange={(e) => handleDuplicateFromLook(e.target.value)}
                    className="w-full rounded-xl bg-black/60 border border-white/15 px-3 py-2 text-sm text-white"
                  >
                    <option value="">Choose a preset to copy...</option>
                    {availableLooks.map((l) => (
                      <option key={l.id} value={l.id} className="bg-zinc-900">
                        {l.name} ({l.category})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-zinc-400 mr-1">Casing:</span>
                  {TEXT_CASE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setSchema((prev) => ({ ...prev, textCase: opt.id }))
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                        (schema.textCase || 'normal') === opt.id
                          ? 'bg-[#c8f53b] text-black border-[#c8f53b]'
                          : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex p-0.5 rounded-xl bg-black/60 border border-white/10">
                  {(
                    [
                      { id: 'typography', label: 'Typography' },
                      { id: 'colors', label: 'Colors & Pill' },
                      { id: 'layout', label: 'Layout & Motion' },
                    ] as { id: BuilderSectionTab; label: string }[]
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      data-testid={`builder-tab-${t.id}`}
                      onClick={() => setSectionTab(t.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                        sectionTab === t.id
                          ? 'bg-[#f4f1df] text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Active Control Group */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {sectionTab === 'typography' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="builder-sinhala-font"
                        className="block text-xs text-zinc-300 mb-1.5"
                      >
                        Sinhala font family
                      </label>
                      <select
                        id="builder-sinhala-font"
                        value={schema.typography.fontFamily}
                        onChange={(e) =>
                          updateTypography({ fontFamily: e.target.value })
                        }
                        className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-sm text-white"
                      >
                        {SINHALA_FONT_OPTIONS.map((f) => (
                          <option key={f} value={f} className="bg-zinc-900">
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="builder-latin-font"
                        className="block text-xs text-zinc-300 mb-1.5"
                      >
                        English / Latin font family
                      </label>
                      <select
                        id="builder-latin-font"
                        value={schema.typography.latinFontFamily || 'Montserrat'}
                        onChange={(e) =>
                          updateTypography({ latinFontFamily: e.target.value })
                        }
                        className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-sm text-white"
                      >
                        {LATIN_FONT_OPTIONS.map((f) => (
                          <option key={f} value={f} className="bg-zinc-900">
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-zinc-300 mb-1.5">Font weight</div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {WEIGHT_OPTIONS.map((w) => {
                        const active =
                          normalizeWeightNumber(schema.typography.fontWeight) ===
                          w;
                        return (
                          <button
                            key={w}
                            type="button"
                            onClick={() => updateTypography({ fontWeight: w })}
                            className={`py-2 rounded-xl text-xs font-mono font-bold border transition ${
                              active
                                ? 'bg-[#c8f53b]/20 border-[#c8f53b] text-[#c8f53b]'
                                : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:border-white/25'
                            }`}
                          >
                            {w}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-300">Font size</span>
                        <span className="font-mono text-[#c8f53b]">
                          {schema.typography.fontSize}px
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Builder font size"
                        min={18}
                        max={64}
                        value={schema.typography.fontSize}
                        onChange={(e) =>
                          updateTypography({
                            fontSize: parseInt(e.target.value, 10),
                          })
                        }
                        className="w-full"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-300">Line height</span>
                        <span className="font-mono text-[#c8f53b]">
                          {schema.typography.lineHeight.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Builder line height"
                        min={1}
                        max={2}
                        step={0.05}
                        value={schema.typography.lineHeight}
                        onChange={(e) =>
                          updateTypography({
                            lineHeight: parseFloat(e.target.value),
                          })
                        }
                        className="w-full"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-300">Letter spacing</span>
                        <span className="font-mono text-[#c8f53b]">
                          {schema.typography.letterSpacing}px
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Builder letter spacing"
                        min={-2}
                        max={10}
                        step={0.5}
                        value={schema.typography.letterSpacing}
                        onChange={(e) =>
                          updateTypography({
                            letterSpacing: parseFloat(e.target.value),
                          })
                        }
                        className="w-full"
                      />
                    </div>
                  </div>
                </div>
              )}

              {sectionTab === 'colors' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <label className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs text-zinc-200">Base text</span>
                      <input
                        type="color"
                        aria-label="Base text color"
                        value={schema.colors.text}
                        onChange={(e) => updateColors({ text: e.target.value })}
                        className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                    <label className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs text-zinc-200">Active word</span>
                      <input
                        type="color"
                        aria-label="Active spoken word color"
                        value={schema.colors.active}
                        onChange={(e) =>
                          updateColors({ active: e.target.value })
                        }
                        className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                    <label className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs text-zinc-200">Emphasis</span>
                      <input
                        type="color"
                        aria-label="Emphasis word color"
                        value={schema.colors.emphasis || schema.colors.active}
                        onChange={(e) =>
                          updateColors({ emphasis: e.target.value })
                        }
                        className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                    <label className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs text-zinc-200">Glow color</span>
                      <input
                        type="color"
                        aria-label="Glow color"
                        value={schema.colors.glow || schema.colors.active}
                        onChange={(e) => updateColors({ glow: e.target.value })}
                        className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Outline / Stroke */}
                  <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-zinc-200">
                        Outline stroke ({schema.colors.outlineWidth ?? 0}px)
                      </span>
                      <input
                        type="color"
                        aria-label="Outline stroke color"
                        value={schema.colors.outline || '#000000'}
                        onChange={(e) =>
                          updateColors({ outline: e.target.value })
                        }
                        className="w-7 h-6 rounded bg-transparent border-0 cursor-pointer"
                      />
                    </div>
                    <input
                      type="range"
                      aria-label="Outline stroke width"
                      min={0}
                      max={12}
                      value={schema.colors.outlineWidth ?? 0}
                      onChange={(e) =>
                        updateColors({
                          outlineWidth: parseInt(e.target.value, 10),
                        })
                      }
                      className="w-full"
                    />
                  </div>

                  {/* Drop Shadow */}
                  <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-200">
                        Drop shadow
                      </span>
                      <input
                        type="color"
                        aria-label="Drop shadow color"
                        value={shadow.color}
                        onChange={(e) => updateShadow({ color: e.target.value })}
                        className="w-7 h-6 rounded bg-transparent border-0 cursor-pointer"
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-zinc-400">Offset X</span>
                          <span className="font-mono text-zinc-200">{shadow.x}px</span>
                        </div>
                        <input
                          type="range"
                          min={-16}
                          max={16}
                          value={shadow.x}
                          onChange={(e) =>
                            updateShadow({ x: parseInt(e.target.value, 10) })
                          }
                          className="w-full"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-zinc-400">Offset Y</span>
                          <span className="font-mono text-zinc-200">{shadow.y}px</span>
                        </div>
                        <input
                          type="range"
                          min={-16}
                          max={16}
                          value={shadow.y}
                          onChange={(e) =>
                            updateShadow({ y: parseInt(e.target.value, 10) })
                          }
                          className="w-full"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-zinc-400">Blur</span>
                          <span className="font-mono text-zinc-200">{shadow.blur}px</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={32}
                          value={shadow.blur}
                          onChange={(e) =>
                            updateShadow({ blur: parseInt(e.target.value, 10) })
                          }
                          className="w-full"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-zinc-400">Opacity</span>
                          <span className="font-mono text-zinc-200">
                            {shadow.opacity ?? 88}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={shadow.opacity ?? 88}
                          onChange={(e) =>
                            updateShadow({
                              opacity: parseInt(e.target.value, 10),
                            })
                          }
                          className="w-full"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Background Pill */}
                  <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          data-testid="builder-pill-toggle"
                          checked={pill.enabled}
                          onChange={(e) =>
                            updatePill({ enabled: e.target.checked })
                          }
                          className="accent-[#c8f53b] w-4 h-4"
                        />
                        <span className="text-xs font-semibold text-zinc-200">
                          Background pill / box on active word
                        </span>
                      </label>
                      {pill.enabled && (
                        <input
                          type="color"
                          aria-label="Background pill color"
                          value={
                            pill.color.startsWith('#') ? pill.color : '#7c3aed'
                          }
                          onChange={(e) => updatePill({ color: e.target.value })}
                          className="w-7 h-6 rounded bg-transparent border-0 cursor-pointer"
                        />
                      )}
                    </div>

                    {pill.enabled && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-zinc-400">Pad X</span>
                            <span className="font-mono text-zinc-200">
                              {pill.paddingX}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={28}
                            value={pill.paddingX}
                            onChange={(e) =>
                              updatePill({
                                paddingX: parseInt(e.target.value, 10),
                              })
                            }
                            className="w-full"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-zinc-400">Pad Y</span>
                            <span className="font-mono text-zinc-200">
                              {pill.paddingY}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={22}
                            value={pill.paddingY}
                            onChange={(e) =>
                              updatePill({
                                paddingY: parseInt(e.target.value, 10),
                              })
                            }
                            className="w-full"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-zinc-400">Radius</span>
                            <span className="font-mono text-zinc-200">
                              {pill.borderRadius}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={32}
                            value={pill.borderRadius}
                            onChange={(e) =>
                              updatePill({
                                borderRadius: parseInt(e.target.value, 10),
                              })
                            }
                            className="w-full"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-zinc-400">Opacity</span>
                            <span className="font-mono text-zinc-200">
                              {pill.opacity}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={15}
                            max={100}
                            value={pill.opacity}
                            onChange={(e) =>
                              updatePill({
                                opacity: parseInt(e.target.value, 10),
                              })
                            }
                            className="w-full"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {sectionTab === 'layout' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-300">Position X</span>
                        <span className="font-mono text-[#c8f53b]">
                          {schema.layout.positionX}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Position X percentage"
                        min={15}
                        max={85}
                        value={schema.layout.positionX}
                        onChange={(e) =>
                          updateLayout({
                            positionX: parseInt(e.target.value, 10),
                          })
                        }
                        className="w-full"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-300">Position Y</span>
                        <span className="font-mono text-[#c8f53b]">
                          {schema.layout.positionY}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Position Y percentage"
                        min={15}
                        max={90}
                        value={schema.layout.positionY}
                        onChange={(e) =>
                          updateLayout({
                            positionY: parseInt(e.target.value, 10),
                          })
                        }
                        className="w-full"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-300">Max width</span>
                        <span className="font-mono text-[#c8f53b]">
                          {schema.layout.maxWidthPercent}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Max width percentage"
                        min={45}
                        max={96}
                        value={schema.layout.maxWidthPercent}
                        onChange={(e) =>
                          updateLayout({
                            maxWidthPercent: parseInt(e.target.value, 10),
                          })
                        }
                        className="w-full"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-300">Words per chunk / line</span>
                        <span className="font-mono text-[#c8f53b]">
                          {schema.layout.wordsPerChunk}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Words per chunk"
                        min={1}
                        max={8}
                        value={schema.layout.wordsPerChunk}
                        onChange={(e) =>
                          updateLayout({
                            wordsPerChunk: parseInt(e.target.value, 10),
                          })
                        }
                        className="w-full"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-zinc-300 mb-2">Animation</div>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {ANIMATION_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateAnimation({ type: opt.id })}
                          className={`py-2 px-2 rounded-xl text-xs font-semibold border transition ${
                            schema.animation.type === opt.id
                              ? 'bg-[#c8f53b]/20 border-[#c8f53b] text-[#c8f53b]'
                              : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:border-white/25'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-300">Active word pop scale</span>
                        <span className="font-mono text-[#c8f53b]">
                          {schema.animation.activeWordScale.toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Active word scale"
                        min={1}
                        max={1.45}
                        step={0.02}
                        value={schema.animation.activeWordScale}
                        onChange={(e) =>
                          updateAnimation({
                            activeWordScale: parseFloat(e.target.value),
                          })
                        }
                        className="w-full"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-300">Tilt angle</span>
                        <span className="font-mono text-[#c8f53b]">
                          {schema.layout.rotateDeg ?? 0}°
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Caption tilt angle"
                        min={-15}
                        max={15}
                        value={schema.layout.rotateDeg ?? 0}
                        onChange={(e) =>
                          updateLayout({
                            rotateDeg: parseInt(e.target.value, 10),
                          })
                        }
                        className="w-full"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#0d0e12] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs sm:text-sm font-semibold text-zinc-200 transition"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              data-testid="builder-save-export-btn"
              onClick={() => validateAndSubmit('export')}
              className="px-4 py-2 rounded-full border border-white/20 hover:border-[#c8f53b] text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5 text-[#c8f53b]" />
              <span>Save &amp; Export JSON</span>
            </button>
            <button
              type="button"
              data-testid="builder-save-apply-btn"
              onClick={() => validateAndSubmit('save')}
              className="px-5 py-2 rounded-full bg-[#c8f53b] text-black text-xs sm:text-sm font-bold hover:brightness-105 transition"
            >
              Apply &amp; Save Preset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
