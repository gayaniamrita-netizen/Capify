import React, { useRef, useState } from 'react';
import { AlertCircle, FileJson, Plus, Trash2, Upload, X } from 'lucide-react';
import { CAPTION_LOOKS, DEFAULT_STYLE } from '../constants/looks';
import { getLookDeckMedia } from '../constants/mediaAssets';
import {
  buildSampleStyleJson,
  captionStyleSchemaToLook,
  loadSavedCustomStyles,
  parseUploadedStyleJson,
  removeCustomStyle,
  upsertCustomStyles,
} from '../utils/captionStyleSchema';
import { CustomStyleBuilderModal } from './studio/CustomStyleBuilderModal';
import { OptimizedImage } from './OptimizedImage';
import type { CaptionLook, CaptionStyleSchema, EditorMode } from '../types/capify';

interface LooksGalleryViewProps {
  onSelectLook: (mode: EditorMode, lookId: string) => void;
  onToast?: (msg: string, type?: 'info' | 'error') => void;
}

const CATEGORIES = [
  'All',
  'Custom',
  'Trending',
  'Bold',
  'Motion',
  'Glow',
  'Cinematic',
  'Clean',
  'Social',
];

export const LooksGalleryView: React.FC<LooksGalleryViewProps> = ({
  onSelectLook,
  onToast,
}) => {
  const [category, setCategory] = useState('All');
  const [customLooks, setCustomLooks] = useState<CaptionLook[]>(() =>
    loadSavedCustomStyles()
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allLooks = [...customLooks, ...CAPTION_LOOKS];
  const items =
    category === 'All'
      ? allLooks
      : category === 'Custom'
        ? customLooks
        : allLooks.filter((l) => l.category === category);

  const triggerDownload = (filename: string, text: string) => {
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const handleJsonUpload = async (file: File) => {
    try {
      const raw = await file.text();
      const parsed = parseUploadedStyleJson(raw);
      if (!parsed.ok) {
        setUploadError(parsed.error);
        onToast?.(parsed.error, 'error');
        return;
      }
      setUploadError(null);
      const next = upsertCustomStyles(parsed.looks);
      setCustomLooks(next);
      const first = parsed.looks[0];
      onToast?.(`Saved "${first.name}" and opening editor`);
      onSelectLook('studio', first.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read JSON file.';
      setUploadError(msg);
      onToast?.(msg, 'error');
    }
  };

  const handleSaveBuilderSchema = (schema: CaptionStyleSchema, exportJson: boolean) => {
    const look = captionStyleSchemaToLook(schema);
    const next = upsertCustomStyles([look]);
    setCustomLooks(next);
    setShowBuilder(false);
    if (exportJson) {
      const slug =
        look.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || 'caption_style';
      triggerDownload(`${slug}.json`, JSON.stringify(schema, null, 2));
    }
    onToast?.(`Saved "${look.name}"`);
    onSelectLook('studio', look.id);
  };

  return (
    <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-semibold text-[#c8f53b]">Caption Looks</p>
          <h1 className="text-3xl sm:text-4xl font-bold mt-1">
            Sinhala-first &amp; Custom Caption Styles
          </h1>
          <p className="text-zinc-400 text-sm mt-1">
            Pick a preset, upload your own JSON style file, or design a custom style.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="gallery-create-style-btn"
            onClick={() => setShowBuilder(true)}
            className="px-4 py-2 rounded-full bg-[#c8f53b] text-black text-xs font-bold hover:brightness-105 transition flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Style</span>
          </button>
          <button
            type="button"
            data-testid="gallery-upload-json-btn"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-full glass text-xs font-semibold text-white hover:border-[#c8f53b] transition flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5 text-[#c8f53b]" />
            <span>Upload Style JSON</span>
          </button>
          <button
            type="button"
            data-testid="gallery-download-sample-btn"
            onClick={() => {
              triggerDownload(
                'capify_sample_caption_styles.json',
                buildSampleStyleJson()
              );
              onToast?.('Downloaded capify_sample_caption_styles.json');
            }}
            className="px-3.5 py-2 rounded-full glass text-xs font-medium text-zinc-200 hover:text-[#c8f53b] transition flex items-center gap-1.5"
          >
            <FileJson className="w-3.5 h-3.5 text-[#c8f53b]" />
            <span>Download Sample JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleJsonUpload(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="mb-5 rounded-xl bg-red-500/15 border border-red-500/40 px-4 py-3 text-xs text-red-200 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{uploadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            aria-label="Dismiss error"
            className="text-red-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 mb-7">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
              category === c
                ? 'bg-[#c8f53b] text-black'
                : 'glass text-zinc-300 hover:text-white'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {items.map((l, idx) => {
          const media = getLookDeckMedia(idx);
          const isCustom = Boolean(l.isCustom || l.customStyle);
          return (
            <div
              key={l.id}
              className="glass rounded-2xl p-3 text-left hover:border-[#c8f53b]/60 transition group relative"
            >
              {isCustom && (
                <button
                  type="button"
                  aria-label={`Delete ${l.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    const next = removeCustomStyle(l.id);
                    setCustomLooks(next);
                    onToast?.('Deleted custom style');
                  }}
                  className="absolute top-4 right-4 z-20 p-1.5 rounded-lg bg-black/70 text-zinc-300 hover:text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectLook('studio', l.id)}
                className="w-full text-left"
              >
                <div className="aspect-[9/13] rounded-xl bg-zinc-950 border border-white/10 flex flex-col items-center justify-end p-3 pb-4 relative overflow-hidden">
                  <OptimizedImage
                    asset={media}
                    eager={idx < 5}
                    sizes="(max-width: 640px) 45vw, 210px"
                    className="absolute inset-0 w-full h-full transition-transform duration-500 group-hover:scale-105"
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background: `linear-gradient(to top, rgba(6,7,9,0.92) 8%, rgba(6,7,9,0.42) 52%, rgba(6,7,9,0.12) 100%)`,
                    }}
                  />
                  <div
                    className="absolute inset-0 opacity-25 mix-blend-screen"
                    style={{
                      background: `radial-gradient(circle at 50% 72%, ${l.active}, transparent 68%)`,
                    }}
                  />
                  {(() => {
                    const isCyanRise = l.id === 'cyan-rise';
                    const nonPillText =
                      l.pill && /^#1[0-9a-f]{5}$/i.test(l.text) ? '#ffffff' : l.text;
                    return (
                      <div
                        className="relative z-10 text-center sinhala-text font-bold text-base drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]"
                        style={{ transform: `rotate(${l.tilt}deg)` }}
                      >
                        <span style={{ color: isCyanRise ? '#ffffff' : nonPillText }}>
                          ඔයාගේ{' '}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md inline-block ${
                            isCyanRise ? 'font-black scale-[1.2]' : ''
                          }`}
                          style={{
                            color: isCyanRise ? '#00d4ff' : l.active,
                            background: isCyanRise
                              ? 'transparent'
                              : l.pill
                                ? l.bg
                                : 'transparent',
                            textShadow: isCyanRise
                              ? '0 0 18px rgba(0,212,255,0.88), 0 2px 6px rgba(0,0,0,0.95)'
                              : l.pill
                                ? 'none'
                                : `0 0 12px ${l.glow}`,
                          }}
                        >
                          video
                        </span>
                        <span
                          className="block mt-0.5"
                          style={{ color: isCyanRise ? '#ffffff' : nonPillText }}
                        >
                          එකට
                        </span>
                      </div>
                    );
                  })()}
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white group-hover:text-[#c8f53b] truncate">
                    {l.name}
                  </span>
                  <span className="text-[11px] text-zinc-400 shrink-0">
                    {l.category}
                  </span>
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {showBuilder && (
        <CustomStyleBuilderModal
          availableLooks={allLooks}
          currentStyle={DEFAULT_STYLE}
          onSaveAndApply={(schema) => handleSaveBuilderSchema(schema, false)}
          onSaveAndExportJson={(schema) => handleSaveBuilderSchema(schema, true)}
          onCancel={() => setShowBuilder(false)}
        />
      )}
    </main>
  );
};
