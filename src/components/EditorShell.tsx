import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Heading,
  HelpCircle,
  Languages,
  Layers,
  Mic,
  MoveVertical,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  Redo2,
  Shuffle,
  Sliders,
  Sparkles,
  Square,
  Subtitles,
  Trash2,
  Type,
  Undo2,
  UploadCloud,
  UserCheck,
  Volume2,
  VolumeX,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CAPTION_LOOKS, SAMPLE_LINES } from '../constants/looks';
import { SITE_MEDIA } from '../constants/mediaAssets';
import {
  computeProjectDuration,
  findActiveLineAndWord,
  joinWithNextLine,
  nudgeWordTiming,
  splitLineAtWord,
} from '../utils/captions';
import { buildProviderRequestHeaders } from '../utils/aiProviderConfig';
import { safeParseJsonResponse } from '../utils/api';
import { drawEditorFrame } from '../utils/canvasRenderer';
import { formatTime } from '../utils/sinhala';
import {
  playSynthCue,
  startBackgroundMusicLoop,
  stopBackgroundMusicLoop,
} from '../utils/soundEngine';
import { ExportModal } from './ExportModal';
import { WordPopover } from './WordPopover';
import type {
  AiProviderSettings,
  AspectRatio,
  CaptionLine,
  EditorMode,
  MobileEditorTab,
  Project,
  ProjectStyle,
  ToolTabId,
} from '../types/capify';

interface EditorShellProps {
  project: Project;
  initialMode: EditorMode;
  initialVideoUrl?: string | null;
  aiSettings: AiProviderSettings;
  onUpdateProject: (updated: Project) => void;
  onExit: () => void;
  onOpenLive: () => void;
  onToast: (msg: string, type?: 'info' | 'error') => void;
}

const TOOL_RAIL_ITEMS: { id: ToolTabId; icon: React.ReactNode; label: string }[] = [
  { id: 'looks', icon: <Wand2 className="w-4 h-4" />, label: 'Looks' },
  { id: 'surprise', icon: <Shuffle className="w-4 h-4" />, label: 'Surprise me' },
  { id: 'typography', icon: <Type className="w-4 h-4" />, label: 'Typography' },
  { id: 'colors', icon: <Palette className="w-4 h-4" />, label: 'Colors' },
  { id: 'glow', icon: <Sparkles className="w-4 h-4" />, label: 'Glow' },
  { id: 'bg', icon: <Square className="w-4 h-4" />, label: 'Box' },
  { id: 'position', icon: <MoveVertical className="w-4 h-4" />, label: 'Position' },
  { id: 'layers', icon: <Layers className="w-4 h-4" />, label: 'Layers' },
  { id: 'layout', icon: <AlignCenter className="w-4 h-4" />, label: 'Timing' },
  { id: 'fx', icon: <Volume2 className="w-4 h-4" />, label: 'Sound FX' },
  { id: 'music', icon: <Music className="w-4 h-4" />, label: 'Music' },
  { id: 'customtext', icon: <Heading className="w-4 h-4" />, label: 'Custom Text' },
  { id: 'media', icon: <Film className="w-4 h-4" />, label: 'Media' },
];

const LOOK_CATEGORIES = [
  'All',
  'Favorites',
  'Trending',
  'Bold',
  'Motion',
  'Glow',
  'Cinematic',
  'Clean',
  'Social',
];

export const EditorShell: React.FC<EditorShellProps> = ({
  project,
  initialMode,
  initialVideoUrl = null,
  aiSettings,
  onUpdateProject,
  onExit,
  onOpenLive,
  onToast,
}) => {
  const [editorMode, setEditorMode] = useState<EditorMode>(initialMode);
  const [activeToolTab, setActiveToolTab] = useState<ToolTabId>('looks');
  const [lookCategory, setLookCategory] = useState('All');
  const [favorites, setFavorites] = useState<string[]>([
    'lime-star-pop',
    'cyan-rise',
    'tilted-sticker',
  ]);
  const [mobileTab, setMobileTab] = useState<MobileEditorTab>('looks');
  const [focusMode, setFocusMode] = useState(false);
  const [singlishEnabled, setSinglishEnabled] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLineId, setSelectedLineId] = useState(
    project.lines[0]?.id || 'l1'
  );
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [canvasZoom, setCanvasZoom] = useState(1);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(
    () => (project.lines[0]?.words[0]?.start ?? 0) + 0.05
  );
  const [duration, setDuration] = useState(() =>
    computeProjectDuration(project.lines)
  );
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(initialVideoUrl);
  const [showExport, setShowExport] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [translatingLayer, setTranslatingLayer] = useState(false);

  const [history, setHistory] = useState<CaptionLine[][]>([project.lines]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const [popoverState, setPopoverState] = useState<{
    lineId: string;
    wordIdx: number;
    rect: DOMRect;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sampleBgRef = useRef<HTMLImageElement | null>(null);
  const lastWordKeyRef = useRef<string>('');
  const timeRef = useRef(currentTime);
  timeRef.current = currentTime;

  const projectRef = useRef(project);
  projectRef.current = project;

  useEffect(() => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => redraw();
    img.onerror = () => {
      if (img.src && !img.src.endsWith(SITE_MEDIA.heroKitchen.fallback)) {
        img.src = SITE_MEDIA.heroKitchen.fallback;
      }
    };
    img.src = SITE_MEDIA.heroKitchen.webp;
    sampleBgRef.current = img;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setDuration(computeProjectDuration(project.lines, videoRef.current?.duration || 0));
  }, [project.lines]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = muted;
    v.volume = muted ? 0 : volume;
  }, [muted, volume, videoUrl]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;

    if (!videoUrl) {
      v.pause();
      v.removeAttribute('src');
      v.load();
      return;
    }

    v.src = videoUrl;
    v.muted = muted;
    v.volume = muted ? 0 : volume;
    v.load();

    v.onloadedmetadata = () => {
      const nextDuration = computeProjectDuration(
        projectRef.current.lines,
        v.duration || 0
      );
      setDuration(nextDuration);
      if (Number.isFinite(v.duration) && v.duration > 0) {
        const clamped = Math.min(timeRef.current, Math.max(0, v.duration - 0.05));
        v.currentTime = clamped;
      }
      redraw();
    };

    v.onloadeddata = () => {
      redraw();
    };

    return () => {
      v.pause();
      v.onloadedmetadata = null;
      v.onloadeddata = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoUrl]);

  const redraw = (t = timeRef.current) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawEditorFrame(
      canvas,
      projectRef.current,
      t,
      videoRef.current,
      Boolean(videoUrl),
      null,
      sampleBgRef.current
    );
  };

  useEffect(() => {
    redraw(currentTime);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, currentTime, videoUrl]);

  useEffect(() => {
    if (!playing) {
      stopBackgroundMusicLoop();
      return;
    }

    startBackgroundMusicLoop(project.style.musicTrack, volume, muted);
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      const v = videoRef.current;
      let nextTime = timeRef.current + dt;

      if (videoUrl && v && !v.paused && !v.ended) {
        nextTime = v.currentTime;
      }

      if (nextTime >= duration) {
        nextTime = 0;
        if (videoUrl && v) {
          v.currentTime = 0;
          v.muted = muted;
          v.volume = muted ? 0 : volume;
          v.play().catch(() => {});
        }
      }
      timeRef.current = nextTime;
      setCurrentTime(nextTime);

      // Sound FX cue when entering a new word
      const active = findActiveLineAndWord(projectRef.current.lines, nextTime);
      const wordKey = active.line ? `${active.line.id}:${active.wordIndex}` : '';
      if (wordKey && active.wordIndex >= 0 && wordKey !== lastWordKeyRef.current) {
        lastWordKeyRef.current = wordKey;
        playSynthCue(projectRef.current.style.soundFx, volume, muted);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      stopBackgroundMusicLoop();
    };
  }, [playing, duration, videoUrl, project.style.musicTrack, volume, muted]);

  const commitLines = (nextLines: CaptionLine[]) => {
    const nextHist = history.slice(0, historyIdx + 1);
    nextHist.push(nextLines);
    setHistory(nextHist);
    setHistoryIdx(nextHist.length - 1);
    const updatedLayers = [...(project.layers || [])];
    if (updatedLayers[0]) {
      updatedLayers[0] = { ...updatedLayers[0], lines: nextLines };
    }
    onUpdateProject({ ...project, lines: nextLines, layers: updatedLayers });
  };

  const undo = () => {
    if (historyIdx > 0) {
      const nextIdx = historyIdx - 1;
      setHistoryIdx(nextIdx);
      onUpdateProject({ ...project, lines: history[nextIdx] });
      onToast('Undid last change');
    }
  };

  const redo = () => {
    if (historyIdx < history.length - 1) {
      const nextIdx = historyIdx + 1;
      setHistoryIdx(nextIdx);
      onUpdateProject({ ...project, lines: history[nextIdx] });
      onToast('Redid change');
    }
  };

  const seekTo = (t: number) => {
    const clamped = Math.max(0, Math.min(duration, t));
    timeRef.current = clamped;
    setCurrentTime(clamped);
    if (videoUrl && videoRef.current && Number.isFinite(videoRef.current.duration)) {
      videoRef.current.currentTime = Math.min(clamped, videoRef.current.duration);
    }
  };

  const togglePlay = () => {
    const next = !playing;
    if (videoUrl && videoRef.current) {
      const v = videoRef.current;
      if (next) {
        v.muted = muted;
        v.volume = muted ? 0 : volume;
        const targetTime = timeRef.current >= duration - 0.05 ? 0 : timeRef.current;
        if (Number.isFinite(v.duration) && v.duration > 0) {
          v.currentTime = Math.min(targetTime, v.duration);
        } else {
          v.currentTime = targetTime;
        }
        const playPromise = v.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            setPlaying(false);
            onToast('Tap Play again to enable audio', 'error');
          });
        }
      } else {
        v.pause();
      }
    }
    setPlaying(next);
  };

  const stepWord = (dir: -1 | 1) => {
    const all = project.lines.flatMap((l) => l.words);
    if (!all.length) return;
    let idx = all.findIndex((w) => currentTime >= w.start && currentTime <= w.end);
    if (idx < 0) idx = 0;
    const target = Math.max(0, Math.min(all.length - 1, idx + dir));
    seekTo(all[target].start + 0.01);
  };

  const applyLook = (lookId: string, toast = false) => {
    const l = CAPTION_LOOKS.find((x) => x.id === lookId);
    if (!l) return;
    onUpdateProject({
      ...project,
      lookId: l.id,
      style: {
        ...project.style,
        textColor: l.text,
        activeColor: l.active,
        bgColor: l.bg,
        bgEnabled: l.pill,
        glowEnabled: true,
        strokeWidth: l.stroke === 'none' ? 0 : 4,
      },
    });
    if (toast) onToast(`Applied "${l.name}"`);
  };

  const updateStyle = <K extends keyof ProjectStyle>(key: K, val: ProjectStyle[K]) => {
    onUpdateProject({
      ...project,
      style: { ...project.style, [key]: val },
    });
  };

  const setAspectRatio = (ar: AspectRatio) => {
    onUpdateProject({ ...project, aspectRatio: ar });
  };

  const handleAddTranslationLayer = async () => {
    if ((project.layers?.length || 1) >= 5) {
      onToast('Maximum 5 caption layers reached', 'error');
      return;
    }
    setTranslatingLayer(true);
    try {
      const lineTexts = project.lines.map((l) => l.words.map((w) => w.text).join(' '));
      const resp = await fetch('/api/translate-captions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildProviderRequestHeaders(aiSettings),
        },
        body: JSON.stringify({ lines: lineTexts, targetLanguage: 'en' }),
      });
      const data = await safeParseJsonResponse<{ translations?: string[] }>(resp);
      const translations: string[] = data.translations || [];
      const translatedLines: CaptionLine[] = project.lines.map((l, idx) => {
        const s = l.words[0]?.start ?? 0;
        const e = l.words[l.words.length - 1]?.end ?? s + 1;
        const text = translations[idx] || '';
        const ws = text.split(/\s+/).filter(Boolean);
        const step = ws.length ? (e - s) / ws.length : 0.5;
        return {
          id: `tr_${l.id}`,
          behindPerson: false,
          muted: false,
          words: ws.map((w, wIdx) => ({
            text: w,
            start: Number((s + wIdx * step).toFixed(2)),
            end: Number((s + (wIdx + 1) * step).toFixed(2)),
          })),
        };
      });

      const nextLayerNum = (project.layers?.length || 1) + 1;
      onUpdateProject({
        ...project,
        layers: [
          ...(project.layers || [
            {
              id: 'layer_1',
              name: 'Primary Sinhala',
              offsetY: 0,
              visible: true,
              lines: project.lines,
            },
          ]),
          {
            id: `layer_${Date.now()}`,
            name: `English Layer ${nextLayerNum}`,
            offsetY: 10,
            visible: true,
            lines: translatedLines,
          },
        ],
      });
      onToast('Added translated English caption layer');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Translation failed', 'error');
    } finally {
      setTranslatingLayer(false);
    }
  };

  const addNewLine = () => {
    const lastEnd =
      project.lines.slice(-1)[0]?.words.slice(-1)[0]?.end ?? 0;
    const s = Number((lastEnd + 0.2).toFixed(2));
    const newId = `l_${Date.now()}`;
    const nextLines: CaptionLine[] = [
      ...project.lines,
      {
        id: newId,
        behindPerson: false,
        muted: false,
        words: [
          { text: 'නියමයි', start: s, end: Number((s + 0.6).toFixed(2)) },
          {
            text: 'video',
            start: Number((s + 0.6).toFixed(2)),
            end: Number((s + 1.2).toFixed(2)),
          },
        ],
      },
    ];
    commitLines(nextLines);
    setSelectedLineId(newId);
  };

  const canvasDimensions =
    project.aspectRatio === '9:16'
      ? { w: 540, h: 960 }
      : project.aspectRatio === '1:1'
        ? { w: 720, h: 720 }
        : { w: 960, h: 540 };

  const renderToolPanelContent = (tab: ToolTabId) => {
    const s = project.style;

    if (tab === 'looks') {
      const filtered =
        lookCategory === 'All'
          ? CAPTION_LOOKS
          : lookCategory === 'Favorites'
            ? CAPTION_LOOKS.filter((l) => favorites.includes(l.id))
            : CAPTION_LOOKS.filter((l) => l.category === lookCategory);

      return (
        <div className="flex flex-col h-full min-h-0">
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between shrink-0">
            <span className="font-bold text-sm">Choose a style</span>
            <button
              type="button"
              onClick={() => {
                const rand =
                  CAPTION_LOOKS[Math.floor(Math.random() * CAPTION_LOOKS.length)];
                applyLook(rand.id, true);
              }}
              className="text-xs text-[#c8f53b] hover:underline flex items-center gap-1"
            >
              <Shuffle className="w-3 h-3" />
              <span>Surprise me</span>
            </button>
          </div>

          <div className="px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-white/10 shrink-0">
            {LOOK_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setLookCategory(c)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap ${
                  lookCategory === c
                    ? 'bg-[#c8f53b] text-black font-bold'
                    : 'bg-white/5 text-zinc-400 hover:text-white'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3 grid grid-cols-2 gap-2.5 content-start">
            {filtered.map((l) => {
              const active = project.lookId === l.id;
              const isFav = favorites.includes(l.id);
              return (
                <div
                  key={l.id}
                  className={`rounded-xl p-2.5 border transition relative ${
                    active
                      ? 'border-[#c8f53b] bg-[#c8f53b]/10'
                      : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`Favorite ${l.name}`}
                    onClick={() =>
                      setFavorites((prev) =>
                        prev.includes(l.id)
                          ? prev.filter((x) => x !== l.id)
                          : [...prev, l.id]
                      )
                    }
                    className="absolute top-2 right-2 text-zinc-400 hover:text-[#c8f53b] z-10"
                  >
                    <Sparkles
                      className={`w-3.5 h-3.5 ${
                        isFav ? 'text-[#c8f53b]' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyLook(l.id)}
                    className="w-full text-left"
                  >
                    <div className="h-14 rounded-lg bg-black/70 flex items-center justify-center sinhala-text font-bold text-sm mb-2">
                      <span
                        className="px-2 py-0.5 rounded"
                        style={{
                          color: l.active,
                          background: l.pill ? l.bg : 'transparent',
                          textShadow: `0 0 10px ${l.glow}`,
                        }}
                      >
                        නියමයි
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-white truncate">
                      {l.name}
                    </div>
                    <div className="text-[10px] text-zinc-400">{l.category}</div>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="p-3 border-t border-white/10 bg-black/40 flex items-center justify-between gap-2 shrink-0">
            <div>
              <div className="text-xs font-semibold">Text behind person</div>
              <div className="text-[11px] text-zinc-400">Foreground depth mask</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={s.behindPerson}
              aria-label="Toggle text behind person"
              onClick={() => updateStyle('behindPerson', !s.behindPerson)}
              className={`w-10 h-5 rounded-full transition relative ${
                s.behindPerson ? 'bg-[#c8f53b]' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-black transition-all ${
                  s.behindPerson ? 'left-5' : 'left-0.5'
                }`}
              />
            </button>
          </div>
        </div>
      );
    }

    if (tab === 'typography') {
      return (
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          <h3 className="font-bold text-sm border-b border-white/10 pb-2">
            Typography
          </h3>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Font family
            </label>
            <select
              value={s.fontFamily}
              onChange={(e) => updateStyle('fontFamily', e.target.value)}
              className="w-full rounded-xl bg-black/60 border border-white/10 px-3 py-2 text-sm text-white"
            >
              <option value="Noto Sans Sinhala">Noto Sans Sinhala (Clean)</option>
              <option value="Noto Serif Sinhala">Noto Serif Sinhala (Editorial)</option>
              <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
            </select>
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Font size</span>
              <span className="font-mono text-[#c8f53b]">{s.fontSize}px</span>
            </div>
            <input
              type="range"
              min={20}
              max={64}
              value={s.fontSize}
              onChange={(e) => updateStyle('fontSize', parseInt(e.target.value, 10))}
              className="w-full"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Word spacing</span>
              <span className="font-mono text-[#c8f53b]">{s.wordSpacing}px</span>
            </div>
            <input
              type="range"
              min={4}
              max={24}
              value={s.wordSpacing}
              onChange={(e) =>
                updateStyle('wordSpacing', parseInt(e.target.value, 10))
              }
              className="w-full"
            />
          </div>
        </div>
      );
    }

    if (tab === 'colors' || tab === 'glow' || tab === 'bg') {
      return (
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          <h3 className="font-bold text-sm border-b border-white/10 pb-2">
            Colors, Glow &amp; Box
          </h3>
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-300">Base text color</span>
            <input
              type="color"
              value={s.textColor}
              onChange={(e) => updateStyle('textColor', e.target.value)}
              className="w-9 h-7 rounded bg-transparent border-0 cursor-pointer"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-300">Active word highlight</span>
            <input
              type="color"
              value={s.activeColor}
              onChange={(e) => updateStyle('activeColor', e.target.value)}
              className="w-9 h-7 rounded bg-transparent border-0 cursor-pointer"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Stroke outline</span>
              <span className="font-mono text-[#c8f53b]">{s.strokeWidth}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              value={s.strokeWidth}
              onChange={(e) =>
                updateStyle('strokeWidth', parseInt(e.target.value, 10))
              }
              className="w-full"
            />
          </div>
          <label className="flex items-center justify-between pt-2 border-t border-white/10 cursor-pointer">
            <span className="text-xs text-zinc-300">Glow effect</span>
            <input
              type="checkbox"
              checked={s.glowEnabled}
              onChange={(e) => updateStyle('glowEnabled', e.target.checked)}
              className="accent-[#c8f53b] w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between pt-2 border-t border-white/10 cursor-pointer">
            <span className="text-xs text-zinc-300">Word background pill</span>
            <input
              type="checkbox"
              checked={s.bgEnabled}
              onChange={(e) => updateStyle('bgEnabled', e.target.checked)}
              className="accent-[#c8f53b] w-4 h-4"
            />
          </label>
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-300">Pill color</span>
            <input
              type="color"
              value={s.bgColor.startsWith('#') ? s.bgColor : '#7c3aed'}
              onChange={(e) => updateStyle('bgColor', e.target.value)}
              className="w-9 h-7 rounded bg-transparent border-0 cursor-pointer"
            />
          </div>
        </div>
      );
    }

    if (tab === 'position' || tab === 'layout' || tab === 'layers') {
      const layers = project.layers || [];
      return (
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          <h3 className="font-bold text-sm border-b border-white/10 pb-2">
            Position, Timing &amp; Layers
          </h3>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Vertical position</span>
              <span className="font-mono text-[#c8f53b]">{s.verticalPos}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={90}
              value={s.verticalPos}
              onChange={(e) =>
                updateStyle('verticalPos', parseInt(e.target.value, 10))
              }
              className="w-full"
            />
          </div>
          <label className="flex items-center justify-between pt-2 border-t border-white/10 cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-white">
                Word-by-word timing
              </div>
              <div className="text-[11px] text-zinc-400">
                Highlight each word on beat
              </div>
            </div>
            <input
              type="checkbox"
              checked={s.wordTiming}
              onChange={(e) => updateStyle('wordTiming', e.target.checked)}
              className="accent-[#c8f53b] w-4 h-4"
            />
          </label>

          <div className="pt-3 border-t border-white/10 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                Caption Layers ({layers.length}/5)
              </span>
              <button
                type="button"
                disabled={translatingLayer}
                onClick={handleAddTranslationLayer}
                className="px-2.5 py-1 rounded-lg bg-[#c8f53b] text-black text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
              >
                <Languages className="w-3 h-3" />
                <span>{translatingLayer ? 'Translating...' : '+ English Layer'}</span>
              </button>
            </div>
            <div className="space-y-1.5">
              {layers.map((lay, i) => (
                <div
                  key={lay.id}
                  className="flex items-center justify-between rounded-lg bg-black/50 border border-white/10 px-2.5 py-2 text-xs"
                >
                  <span className="truncate">{lay.name}</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={lay.visible}
                      onChange={(e) => {
                        const updated = layers.map((x) =>
                          x.id === lay.id ? { ...x, visible: e.target.checked } : x
                        );
                        onUpdateProject({ ...project, layers: updated });
                      }}
                      className="accent-[#c8f53b]"
                    />
                    {i > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const updated = layers.filter((x) => x.id !== lay.id);
                          onUpdateProject({ ...project, layers: updated });
                        }}
                        aria-label={`Remove ${lay.name}`}
                        className="text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (tab === 'fx' || tab === 'music') {
      return (
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          <h3 className="font-bold text-sm border-b border-white/10 pb-2">
            Sound FX &amp; Music
          </h3>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Word Pop Sound FX
            </label>
            <select
              value={s.soundFx}
              onChange={(e) => {
                const v = e.target.value as ProjectStyle['soundFx'];
                updateStyle('soundFx', v);
                playSynthCue(v, volume, muted);
              }}
              className="w-full rounded-xl bg-black/60 border border-white/10 px-3 py-2 text-sm text-white"
            >
              <option value="none">None</option>
              <option value="pop">Soft Pop</option>
              <option value="click">Mechanical Click</option>
              <option value="whoosh">Subtle Tick</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Background Music
            </label>
            <select
              value={s.musicTrack}
              onChange={(e) =>
                updateStyle('musicTrack', e.target.value as ProjectStyle['musicTrack'])
              }
              className="w-full rounded-xl bg-black/60 border border-white/10 px-3 py-2 text-sm text-white"
            >
              <option value="none">None</option>
              <option value="lofi">Colombo Lo-Fi Beat</option>
              <option value="upbeat">Creator Upbeat</option>
            </select>
          </div>
        </div>
      );
    }

    if (tab === 'customtext') {
      return (
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          <h3 className="font-bold text-sm border-b border-white/10 pb-2">
            Custom Text Overlay
          </h3>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Top / Title overlay text
            </label>
            <input
              type="text"
              value={s.customText}
              onChange={(e) => updateStyle('customText', e.target.value)}
              placeholder="e.g. Part 2 · Home Recipe"
              className="w-full rounded-xl bg-black/60 border border-white/10 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#c8f53b]"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Title Y-Position</span>
              <span className="font-mono text-[#c8f53b]">{s.customTextPos}%</span>
            </div>
            <input
              type="range"
              min={8}
              max={45}
              value={s.customTextPos}
              onChange={(e) =>
                updateStyle('customTextPos', parseInt(e.target.value, 10))
              }
              className="w-full"
            />
          </div>
        </div>
      );
    }

    return (
      <div className="p-4 space-y-4 overflow-y-auto flex-1">
        <h3 className="font-bold text-sm border-b border-white/10 pb-2">
          Project media
        </h3>
        <div className="rounded-xl bg-black/50 border border-white/10 p-3 flex items-center justify-between">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">
              {project.name}
            </div>
            <div className="text-[11px] font-mono text-zinc-400">
              {formatTime(duration)}
            </div>
          </div>
          <span className="text-[11px] font-semibold text-[#c8f53b]">Active</span>
        </div>
        <label className="cursor-pointer block rounded-2xl border border-dashed border-white/20 hover:border-[#c8f53b] p-6 text-center transition">
          <UploadCloud className="w-6 h-6 text-[#c8f53b] mx-auto mb-2" />
          <div className="text-xs font-semibold text-white">
            Import video or audio
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            MP4, MOV, WebM · Plays locally
          </div>
          <input
            type="file"
            accept="video/*,audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setPlaying(false);
                videoRef.current?.pause();
                setVideoUrl(URL.createObjectURL(f));
                onToast(`Attached "${f.name}"`);
              }
              e.target.value = '';
            }}
          />
        </label>
      </div>
    );
  };

  const renderCaptionsPanel = () => {
    const wordCount = project.lines.reduce((a, l) => a + l.words.length, 0);
    const filtered = searchQuery
      ? project.lines.filter((l) =>
          l.words.some((w) =>
            w.text.toLowerCase().includes(searchQuery.toLowerCase())
          )
        )
      : project.lines;

    return (
      <div className="flex flex-col h-full min-h-0">
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div>
            <div className="font-bold text-sm flex items-center gap-2">
              <span>Captions</span>
              <span className="text-[11px] font-normal text-zinc-400 tabular-nums">
                {project.lines.length} lines · {wordCount} words
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenLive}
              title="Open Live Mic Transcribe"
              className="px-2 py-1 rounded-lg bg-white/10 hover:bg-[#c8f53b] hover:text-black text-xs font-semibold transition flex items-center gap-1"
            >
              <Mic className="w-3 h-3" />
              <span>Mic</span>
            </button>
            <button
              type="button"
              onClick={addNewLine}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-[#c8f53b] hover:text-black text-xs font-semibold transition flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>Line</span>
            </button>
          </div>
        </div>

        <div className="px-4 py-2.5 border-b border-white/10 bg-black/30 flex items-center justify-between gap-2 shrink-0">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={singlishEnabled}
              onChange={(e) => setSinglishEnabled(e.target.checked)}
              className="accent-[#c8f53b] w-3.5 h-3.5"
            />
            <span className="text-xs font-medium text-zinc-200">
              Singlish typing
            </span>
          </label>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search..."
            className="w-28 rounded-lg bg-black/60 border border-white/10 px-2.5 py-1 text-xs text-white focus:outline-none focus:border-[#c8f53b]"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {filtered.map((line, idx) => {
            const start = line.words[0]?.start ?? 0;
            const end = line.words[line.words.length - 1]?.end ?? 0;
            const isSel = selectedLineId === line.id;
            return (
              <div
                key={line.id}
                className={`rounded-xl p-3 border transition ${
                  isSel
                    ? 'border-[#c8f53b]/60 bg-[#c8f53b]/[0.06]'
                    : 'border-white/10 bg-white/[0.02] hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLineId(line.id);
                      seekTo(start + 0.05);
                    }}
                    className="font-mono font-semibold text-zinc-300 hover:text-[#c8f53b] tabular-nums"
                  >
                    {String(idx + 1).padStart(2, '0')} · {formatTime(start)} →{' '}
                    {formatTime(end)}
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const next = project.lines.map((l) =>
                          l.id === line.id
                            ? { ...l, behindPerson: !l.behindPerson }
                            : l
                        );
                        onUpdateProject({ ...project, lines: next });
                      }}
                      title="Text behind person"
                      className={`p-1 rounded hover:bg-white/10 ${
                        line.behindPerson ? 'text-[#c8f53b]' : 'text-zinc-500'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (project.lines.length <= 1) return;
                        const next = project.lines.filter((l) => l.id !== line.id);
                        commitLines(next);
                        if (selectedLineId === line.id) {
                          setSelectedLineId(next[0].id);
                        }
                      }}
                      aria-label={`Delete line ${idx + 1}`}
                      className="p-1 rounded hover:bg-red-500/20 text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {line.words.map((w, wIdx) => {
                    const isActiveWord =
                      currentTime >= w.start && currentTime <= w.end;
                    return (
                      <button
                        key={`${line.id}-${wIdx}`}
                        type="button"
                        onClick={(ev) => {
                          setSelectedLineId(line.id);
                          seekTo(w.start + 0.02);
                          setPopoverState({
                            lineId: line.id,
                            wordIdx: wIdx,
                            rect: ev.currentTarget.getBoundingClientRect(),
                          });
                        }}
                        className={`px-2 py-0.5 rounded-md text-sm sinhala-text transition ${
                          isActiveWord
                            ? 'bg-[#c8f53b] text-black font-bold'
                            : 'bg-white/5 text-white hover:bg-white/15'
                        }`}
                      >
                        {w.text}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderTimelineContent = () => {
    const pxPerSec = 55 * timelineZoom;
    const totalW = Math.max(700, Math.ceil(duration * pxPerSec) + 80);
    const playheadLeft = currentTime * pxPerSec;

    return (
      <div className="flex flex-col h-full min-h-0">
        <div className="h-10 px-3 border-b border-white/10 flex items-center justify-between gap-2 bg-[#0e0e11] shrink-0 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={undo}
              title="Undo"
              className="p-1.5 rounded hover:bg-white/10 text-zinc-300"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={redo}
              title="Redo"
              className="p-1.5 rounded hover:bg-white/10 text-zinc-300"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 bg-white/10 mx-1" />
            <button
              type="button"
              onClick={addNewLine}
              className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-[11px] font-medium"
            >
              + Line
            </button>
            <button
              type="button"
              onClick={() => {
                const next = splitLineAtWord(project.lines, selectedLineId);
                if (next.length > project.lines.length) {
                  commitLines(next);
                  onToast('Split line into two');
                } else {
                  onToast('Need at least 2 words to split', 'error');
                }
              }}
              className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-[11px] font-medium"
            >
              Split
            </button>
            <button
              type="button"
              onClick={() => {
                const next = joinWithNextLine(project.lines, selectedLineId);
                if (next.length < project.lines.length) {
                  commitLines(next);
                  onToast('Joined with next line');
                }
              }}
              className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-[11px] font-medium"
            >
              Join
            </button>
            <button
              type="button"
              onClick={() => {
                if (project.lines.length <= 1) return;
                const next = project.lines.filter((l) => l.id !== selectedLineId);
                commitLines(next);
                setSelectedLineId(next[0].id);
              }}
              className="px-2 py-1 rounded bg-white/5 hover:bg-red-500/20 text-[11px] text-red-300"
            >
              Delete
            </button>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSnapEnabled((v) => !v)}
              className={`px-2 py-1 rounded text-[11px] font-semibold ${
                snapEnabled
                  ? 'bg-[#c8f53b]/20 text-[#c8f53b]'
                  : 'bg-white/5 text-zinc-400'
              }`}
            >
              Snap
            </button>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.1}
              value={timelineZoom}
              onChange={(e) => setTimelineZoom(parseFloat(e.target.value))}
              className="w-20 h-1"
            />
          </div>
        </div>

        <div className="flex-1 overflow-auto relative bg-[#08080a] p-2">
          <div className="relative" style={{ width: totalW, minHeight: 150 }}>
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-[#c8f53b] z-20 pointer-events-none"
              style={{ left: playheadLeft }}
            >
              <div className="w-2.5 h-2.5 -ml-1 rounded-full bg-[#c8f53b]" />
            </div>

            <div className="space-y-1.5 text-[10px] font-mono">
              <div className="h-6 rounded bg-zinc-900/80 border border-white/5 flex items-center px-2 text-zinc-400">
                Video · {project.name}
              </div>

              <div className="h-6 rounded bg-emerald-950/30 border border-emerald-500/20 flex items-center px-2 gap-0.5 overflow-hidden">
                <span className="text-emerald-400 mr-2">Sound</span>
                {Array.from({ length: 60 }).map((_, i) => (
                  <div
                    key={i}
                    className="w-1 bg-emerald-400/50 rounded-full"
                    style={{ height: `${25 + ((i * 37) % 65)}%` }}
                  />
                ))}
              </div>

              <div className="h-8 relative bg-zinc-900/50 rounded border border-white/5">
                {project.lines.map((l) => {
                  const s = l.words[0]?.start ?? 0;
                  const e = l.words[l.words.length - 1]?.end ?? s + 1;
                  const left = s * pxPerSec;
                  const width = Math.max(36, (e - s) * pxPerSec);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => {
                        setSelectedLineId(l.id);
                        seekTo(s + 0.05);
                      }}
                      style={{ left, width }}
                      className={`absolute top-1 bottom-1 rounded bg-white/10 hover:bg-white/20 border px-1.5 text-left truncate text-[11px] sinhala-text text-white ${
                        selectedLineId === l.id
                          ? 'border-[#c8f53b]'
                          : 'border-white/15'
                      }`}
                    >
                      {l.words.map((w) => w.text).join(' ')}
                    </button>
                  );
                })}
              </div>

              <div className="h-8 relative bg-zinc-900/50 rounded border border-white/5">
                {project.lines.flatMap((l) =>
                  l.words.map((w, wIdx) => {
                    const left = w.start * pxPerSec;
                    const width = Math.max(24, (w.end - w.start) * pxPerSec);
                    const active =
                      currentTime >= w.start && currentTime <= w.end;
                    return (
                      <button
                        key={`${l.id}_w_${wIdx}`}
                        type="button"
                        onClick={(ev) => {
                          setSelectedLineId(l.id);
                          seekTo(w.start + 0.02);
                          setPopoverState({
                            lineId: l.id,
                            wordIdx: wIdx,
                            rect: ev.currentTarget.getBoundingClientRect(),
                          });
                        }}
                        style={{ left, width }}
                        className={`absolute top-1 bottom-1 rounded px-1 truncate text-[10px] sinhala-text ${
                          active
                            ? 'bg-[#c8f53b] text-black font-bold'
                            : 'bg-[#c8f53b]/20 text-[#c8f53b] border border-[#c8f53b]/30'
                        }`}
                      >
                        {w.text}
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

  const popoverLine = popoverState
    ? project.lines.find((l) => l.id === popoverState.lineId)
    : null;
  const popoverWord =
    popoverState && popoverLine
      ? popoverLine.words[popoverState.wordIdx]
      : null;

  return (
    <div
      data-testid="editor-shell"
      className="fixed inset-0 z-50 bg-[#080808] flex flex-col overflow-hidden"
    >
      {/* Top Header */}
      <header className="h-14 shrink-0 border-b border-white/10 bg-[#0c0c0e] px-2.5 sm:px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              videoRef.current?.pause();
              onExit();
            }}
            aria-label="Back to home"
            className="p-2 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white transition"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <input
            type="text"
            aria-label="Project title"
            value={project.name}
            onChange={(e) =>
              onUpdateProject({ ...project, name: e.target.value })
            }
            className="bg-transparent text-sm font-semibold text-white focus:outline-none focus:bg-white/5 px-1.5 py-1 rounded-md w-28 sm:w-44 truncate"
          />
          <span className="hidden md:inline text-[11px] text-zinc-400">
            Saved
          </span>
        </div>

        <div className="flex items-center p-1 rounded-full bg-black border border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPopoverState(null);
              setEditorMode('quick');
            }}
            className={`px-3 sm:px-4 py-1 rounded-full text-xs font-semibold transition ${
              editorMode === 'quick'
                ? 'bg-[#c8f53b] text-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Quick
          </button>
          <button
            type="button"
            onClick={() => {
              setPopoverState(null);
              setEditorMode('studio');
            }}
            className={`px-3 sm:px-4 py-1 rounded-full text-xs font-semibold transition ${
              editorMode === 'studio'
                ? 'bg-[#c8f53b] text-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Studio
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPopoverState(null);
              const resetLines: CaptionLine[] = JSON.parse(
                JSON.stringify(SAMPLE_LINES)
              );
              commitLines(resetLines);
              seekTo((resetLines[0]?.words[0]?.start ?? 0) + 0.05);
              onToast('Reset to original sample captions');
            }}
            className="hidden md:inline-flex px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-xs text-zinc-300 transition"
          >
            Start over
          </button>
          <button
            type="button"
            onClick={() => {
              setPopoverState(null);
              setShowHelp(true);
            }}
            aria-label="Help and shortcuts"
            className="hidden sm:inline-flex p-2 rounded-lg hover:bg-white/10 text-zinc-300 transition"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setPopoverState(null);
              setFocusMode((v) => !v);
            }}
            className="hidden sm:inline-flex px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-xs text-zinc-200 transition"
          >
            {focusMode ? 'Show panels' : 'Preview'}
          </button>
          <button
            type="button"
            onClick={() => {
              setPopoverState(null);
              setPlaying(false);
              videoRef.current?.pause();
              setShowExport(true);
            }}
            className="px-3.5 sm:px-4 py-1.5 rounded-full bg-[#c8f53b] text-black font-bold text-xs sm:text-sm hover:brightness-105 transition flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden relative">
        {/* Desktop Tool Rail */}
        {!focusMode && (
          <aside className="hidden lg:flex flex-col items-center w-14 shrink-0 border-r border-white/10 bg-[#0b0b0d] py-2 gap-1 overflow-y-auto no-scrollbar">
            {TOOL_RAIL_ITEMS.map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.label}
                aria-label={t.label}
                onClick={() => {
                  if (t.id === 'surprise') {
                    const rand =
                      CAPTION_LOOKS[
                        Math.floor(Math.random() * CAPTION_LOOKS.length)
                      ];
                    applyLook(rand.id, true);
                  } else {
                    setActiveToolTab(t.id);
                  }
                }}
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition ${
                  activeToolTab === t.id
                    ? 'bg-[#c8f53b] text-black shadow'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {t.icon}
              </button>
            ))}
          </aside>
        )}

        {/* Desktop Left Panel */}
        {!focusMode && (
          <aside className="hidden lg:flex flex-col w-80 shrink-0 border-r border-white/10 bg-[#0e0e11] min-h-0 overflow-hidden">
            {renderToolPanelContent(activeToolTab)}
          </aside>
        )}

        {/* Center Video Canvas + Transport */}
        <section className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#070708] relative">
          <div className="flex-1 relative flex items-center justify-center p-3 sm:p-5 min-h-0 overflow-hidden">
            <div
              className="relative flex items-center justify-center max-h-full max-w-full transition-transform duration-150"
              style={{ transform: `scale(${canvasZoom})` }}
            >
              <canvas
                ref={canvasRef}
                data-testid="editor-canvas"
                width={canvasDimensions.w}
                height={canvasDimensions.h}
                className="rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.85)] border border-white/10 bg-black max-h-[38vh] lg:max-h-[calc(100vh-220px)] w-auto h-auto object-contain"
              />
              <video
                ref={videoRef}
                className="w-px h-px opacity-0 pointer-events-none absolute -z-10"
                playsInline
                preload="auto"
              />
            </div>

            <div className="hidden sm:flex flex-col gap-1.5 glass rounded-2xl p-1.5 absolute right-3 top-1/2 -translate-y-1/2 z-10">
              {(['9:16', '1:1', '16:9'] as const).map((ar) => (
                <button
                  key={ar}
                  type="button"
                  onClick={() => setAspectRatio(ar)}
                  className={`px-2 py-1.5 rounded-xl text-[11px] font-bold transition ${
                    project.aspectRatio === ar
                      ? 'bg-[#c8f53b] text-black'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {ar}
                </button>
              ))}
              <div className="border-t border-white/10 my-0.5" />
              <button
                type="button"
                onClick={() =>
                  setCanvasZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))
                }
                aria-label="Zoom in canvas"
                className="p-1.5 rounded-xl hover:bg-white/10 text-zinc-300"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setCanvasZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2))))
                }
                aria-label="Zoom out canvas"
                className="p-1.5 rounded-xl hover:bg-white/10 text-zinc-300"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCanvasZoom(1)}
                className="px-1.5 py-1 rounded-xl hover:bg-white/10 text-[10px] font-semibold text-zinc-300"
              >
                Fit
              </button>
            </div>
          </div>

          {/* Transport Bar */}
          <div className="shrink-0 border-t border-white/10 bg-[#0c0c0f] px-3 sm:px-5 py-2.5 flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <span className="font-mono tabular-nums text-[11px] text-[#c8f53b] w-14">
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                aria-label="Playback timeline scrubber"
                min={0}
                max={duration}
                step={0.05}
                value={currentTime}
                onChange={(e) => seekTo(parseFloat(e.target.value))}
                className="flex-1 h-1.5 bg-zinc-800 rounded-lg cursor-pointer"
              />
              <span className="font-mono tabular-nums text-[11px] text-zinc-400 w-12 text-right">
                {formatTime(duration)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 sm:gap-2">
                <button
                  type="button"
                  onClick={() => stepWord(-1)}
                  aria-label="Previous word"
                  className="p-2 rounded-lg hover:bg-white/10 text-zinc-300"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? 'Pause playback' : 'Play playback'}
                  className="w-9 h-9 rounded-full bg-[#c8f53b] text-black flex items-center justify-center hover:brightness-105 transition shadow"
                >
                  {playing ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => stepWord(1)}
                  aria-label="Next word"
                  className="p-2 rounded-lg hover:bg-white/10 text-zinc-300"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex sm:hidden items-center gap-1 bg-black/60 rounded-full p-0.5 border border-white/10">
                {(['9:16', '1:1', '16:9'] as const).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setAspectRatio(ar)}
                    className={`px-2 py-1 rounded-full text-[10px] font-bold ${
                      project.aspectRatio === ar
                        ? 'bg-[#c8f53b] text-black'
                        : 'text-zinc-300'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const nextMuted = !muted;
                      setMuted(nextMuted);
                      if (videoRef.current) {
                        videoRef.current.muted = nextMuted;
                        videoRef.current.volume = nextMuted ? 0 : volume;
                      }
                    }}
                    aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                    className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"
                  >
                    {muted ? (
                      <VolumeX className="w-4 h-4 text-red-400" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    aria-label="Volume"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => {
                      const nextVol = parseFloat(e.target.value);
                      setVolume(nextVol);
                      if (nextVol > 0 && muted) {
                        setMuted(false);
                      }
                      if (videoRef.current) {
                        videoRef.current.muted = nextVol === 0 ? true : false;
                        videoRef.current.volume = nextVol;
                      }
                    }}
                    className="hidden sm:block w-16 h-1 bg-zinc-800 rounded-lg"
                  />
                </div>
                <div className="hidden sm:flex items-center p-0.5 rounded-full bg-black border border-white/10 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setFocusMode(false)}
                    className={`px-2.5 py-1 rounded-full font-medium ${
                      !focusMode ? 'bg-white/10 text-white' : 'text-zinc-400'
                    }`}
                  >
                    Standard
                  </button>
                  <button
                    type="button"
                    onClick={() => setFocusMode(true)}
                    className={`px-2.5 py-1 rounded-full font-medium ${
                      focusMode ? 'bg-white/10 text-white' : 'text-zinc-400'
                    }`}
                  >
                    Focus
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Desktop Right Captions Panel */}
        {!focusMode && (
          <aside className="hidden lg:flex flex-col w-80 xl:w-96 shrink-0 border-l border-white/10 bg-[#0e0e11] min-h-0 overflow-hidden">
            {renderCaptionsPanel()}
          </aside>
        )}

        {/* Mobile Active Panel */}
        <div className="lg:hidden flex-1 min-h-0 bg-[#0e0e11] border-t border-white/10 overflow-y-auto pb-16">
          {mobileTab === 'looks' && renderToolPanelContent('looks')}
          {mobileTab === 'captions' && renderCaptionsPanel()}
          {mobileTab === 'tools' && (
            <div className="flex flex-col h-full">
              <div className="px-3 py-2 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: 'typography', label: 'Type' },
                    { id: 'colors', label: 'Colors' },
                    { id: 'position', label: 'Position' },
                    { id: 'fx', label: 'Audio' },
                    { id: 'customtext', label: 'Title' },
                    { id: 'media', label: 'Media' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveToolTab(t.id)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${
                      activeToolTab === t.id
                        ? 'bg-[#c8f53b] text-black'
                        : 'bg-white/5 text-zinc-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {renderToolPanelContent(
                activeToolTab === 'looks' ? 'typography' : activeToolTab
              )}
            </div>
          )}
          {mobileTab === 'timeline' && renderTimelineContent()}
        </div>
      </div>

      {/* Desktop Studio Bottom Timeline */}
      {editorMode === 'studio' && (
        <div className="hidden lg:flex h-56 shrink-0 border-t border-white/10 bg-[#0a0a0c] flex-col">
          {renderTimelineContent()}
        </div>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile editor dock"
        className="lg:hidden fixed bottom-0 left-0 right-0 h-14 bg-[#0c0c0f]/95 backdrop-blur-lg border-t border-white/10 flex items-center justify-around px-2 z-40"
      >
        {(
          [
            { id: 'looks', icon: <Wand2 className="w-4 h-4" />, label: 'Looks' },
            {
              id: 'captions',
              icon: <Subtitles className="w-4 h-4" />,
              label: 'Captions',
            },
            { id: 'tools', icon: <Sliders className="w-4 h-4" />, label: 'Tools' },
            {
              id: 'timeline',
              icon: <Layers className="w-4 h-4" />,
              label: 'Timeline',
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileTab(tab.id)}
            className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-medium min-h-[44px] ${
              mobileTab === tab.id ? 'text-[#c8f53b]' : 'text-zinc-400'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      {/* Inline Word Editor Popover */}
      {popoverState && popoverWord && (
        <WordPopover
          word={popoverWord}
          anchorRect={popoverState.rect}
          singlishEnabled={singlishEnabled}
          onSave={(newText) => {
            const next = project.lines.map((l) => {
              if (l.id !== popoverState.lineId) return l;
              return {
                ...l,
                words: l.words.map((w, idx) =>
                  idx === popoverState.wordIdx ? { ...w, text: newText } : w
                ),
              };
            });
            commitLines(next);
            setPopoverState(null);
          }}
          onNudgeTime={(ds, de) => {
            const next = nudgeWordTiming(
              project.lines,
              popoverState.lineId,
              popoverState.wordIdx,
              ds,
              de
            );
            commitLines(next);
          }}
          onClose={() => setPopoverState(null)}
        />
      )}

      {/* Export Modal */}
      {showExport && (
        <ExportModal
          project={project}
          duration={duration}
          canvasRef={canvasRef}
          videoRef={videoRef}
          hasVideoFile={Boolean(videoUrl)}
          onClose={() => setShowExport(false)}
          onToast={onToast}
        />
      )}

      {/* Help Modal */}
      {showHelp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Editor shortcuts and tips"
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowHelp(false);
          }}
        >
          <div className="glass rounded-2xl w-full max-w-md border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Editor Shortcuts &amp; Tips</h2>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                aria-label="Close help modal"
                className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <ul className="space-y-2.5 text-sm text-zinc-300">
              <li>
                <strong className="text-[#c8f53b]">Tap any word</strong> in the
                Captions panel or Timeline to edit it with live Singlish-to-Sinhala
                suggestions and fine-tune start/end time.
              </li>
              <li>
                <strong className="text-[#c8f53b]">Quick vs Studio:</strong> Use
                Quick for 1-minute styling; switch to Studio for multi-track
                timeline, Split, Join, Undo/Redo, and AI translation layers.
              </li>
              <li>
                <strong className="text-[#c8f53b]">Mobile Support:</strong> Use
                the bottom dock to switch between Looks, Captions, Tools, and
                Timeline.
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
