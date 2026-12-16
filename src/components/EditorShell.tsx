import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  AudioLines,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Contrast,
  Download,
  FastForward,
  Film,
  Heading,
  HelpCircle,
  Highlighter,
  KeyRound,
  Languages,
  Layers,
  Move,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  Rewind,
  Rows3,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Star,
  Subtitles,
  Trash2,
  Type,
  UploadCloud,
  Volume2,
  VolumeX,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CAPTION_LOOKS,
  DEFAULT_STYLE,
  SAMPLE_LINES,
  applyLookToProjectStyle,
} from '../constants/looks';
import { normalizeSinhalaText } from '../../shared/sinhalaNormalizer';
import {
  computeProjectDuration,
  findActiveLineAndWord,
  joinWithNextLine,
  linesNeedSinhalaNormalization,
  normalizeCaptionLines,
  nudgeWordTiming,
  reconcileCaptionLineText,
  resolveActiveWordIndexInLine,
  splitLineAtWord,
} from '../utils/captions';
import {
  alignCaptionLinesToAudioPcm,
  retimeCaptionLinesByWeight,
} from '../utils/captionTiming';
import { extractMonoPcmFromUrl } from '../utils/audioResample';
import {
  analyzeAudioPcmForWords,
  detectCyanRiseEmphasis,
  type CyanRiseSensitivity,
} from '../utils/cyanRiseEngine';
import {
  applyScopedStylePatch,
  generateAutoEditEffects,
  getVideoEffectDef,
  reflowCaptionLines,
  removeFillerWordsFromLines,
  resolveEffectiveStyle,
  shiftSingleLineTiming,
} from '../utils/studioEffects';
import {
  buildProviderRequestHeaders,
  getGeminiModelDisplayLabel,
  isGeminiProvider,
  resolveTaskGeminiModel,
} from '../utils/aiProviderConfig';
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
import {
  StudioBigWordPanel,
  StudioColorPanel,
  StudioHighlightPanel,
  StudioMotionPanel,
  StudioOutlineShadowPanel,
  StudioPositionPanel,
  StudioStylesPanel,
  StudioTextPanel,
} from './studio/StudioStylePanels';
import {
  StudioLineSettingsPanel,
  StudioVideoEffectsPanel,
} from './studio/StudioVideoAndLinePanels';
import {
  applyCaptionStyleToProjectStyle,
  buildSampleStyleJson,
  captionStyleSchemaToLook,
  loadSavedCustomStyles,
  parseUploadedStyleJson,
  projectStyleToCaptionStyleSchema,
  removeCustomStyle,
  upsertCustomStyles,
} from '../utils/captionStyleSchema';
import { CustomStyleBuilderModal } from './studio/CustomStyleBuilderModal';
import { StudioTimeline } from './studio/StudioTimeline';
import { ProjectFilesPanel } from './studio/ProjectFilesPanel';
import { EditorMicModal } from './studio/EditorMicModal';
import { SITE_MEDIA } from '../constants/mediaAssets';
import {
  computeSyncedVideoTime,
  downsampleWaveformBars,
  isAudioMimeOrName,
  resolveStoredMediaSlots,
} from '../utils/mediaSlots';
import {
  deleteVideoClip,
  resolveVideoSourceTimeForTimeline,
  splitVideoClipAtTime,
} from '../utils/timelineHelpers';
import { mergeTranscriptLinesIntoProject } from '../utils/liveCaptureHelpers';
import { loadProjectMedia, type ProjectMediaPreview } from '../utils/projectMediaStore';
import type {
  AiProviderSettings,
  ApplyScope,
  AspectRatio,
  CaptionLine,
  CaptionLook,
  CaptionStyleSchema,
  EditorMode,
  LineLengthMode,
  MobileEditorTab,
  Project,
  ProjectStyle,
  StudioTrackPrefs,
  ToolTabId,
  VideoClip,
  VideoEffect,
  VideoEffectType,
} from '../types/capify';

interface EditorShellProps {
  project: Project;
  initialMode: EditorMode;
  initialVideoUrl?: string | null;
  initialAudioUrl?: string | null;
  mediaPreview?: ProjectMediaPreview;
  aiSettings: AiProviderSettings;
  onUpdateAiSettings?: (next: AiProviderSettings) => void;
  onOpenAiSettings?: () => void;
  onUpdateProject: (updated: Project) => void;
  onMediaAttached?: (
    projectId: string,
    file: File,
    slot?: 'video' | 'audio' | 'auto'
  ) => void | Promise<void>;
  onMediaSlotRemoved?: (
    projectId: string,
    slot: 'video' | 'audio'
  ) => void | Promise<void>;
  onExit: () => void;
  onOpenLive: () => void;
  onToast: (msg: string, type?: 'info' | 'error') => void;
}

const TOOL_RAIL_ITEMS: { id: ToolTabId; icon: React.ReactNode; label: string }[] = [
  { id: 'looks', icon: <Wand2 className="w-4 h-4" />, label: 'Styles' },
  { id: 'surprise', icon: <Shuffle className="w-4 h-4" />, label: 'Surprise me' },
  { id: 'typography', icon: <Type className="w-4 h-4" />, label: 'Text' },
  { id: 'colors', icon: <Palette className="w-4 h-4" />, label: 'Colour and fill' },
  { id: 'glow', icon: <Highlighter className="w-4 h-4" />, label: 'Highlight' },
  { id: 'bg', icon: <Contrast className="w-4 h-4" />, label: 'Outline and shadow' },
  { id: 'motion', icon: <Sparkles className="w-4 h-4" />, label: 'Motion' },
  { id: 'bigword', icon: <Star className="w-4 h-4" />, label: 'Big word' },
  { id: 'position', icon: <Move className="w-4 h-4" />, label: 'Position' },
  { id: 'layout', icon: <Rows3 className="w-4 h-4" />, label: 'Line settings' },
  { id: 'videoeffects', icon: <Clapperboard className="w-4 h-4" />, label: 'Video effects' },
  { id: 'fx', icon: <Volume2 className="w-4 h-4" />, label: 'Sound FX' },
  { id: 'music', icon: <Music className="w-4 h-4" />, label: 'Music' },
  { id: 'customtext', icon: <Heading className="w-4 h-4" />, label: 'Custom text' },
  { id: 'layers', icon: <Layers className="w-4 h-4" />, label: 'Caption layers' },
  { id: 'media', icon: <Film className="w-4 h-4" />, label: 'Media' },
];

export const EditorShell: React.FC<EditorShellProps> = ({
  project,
  initialMode,
  initialVideoUrl = null,
  initialAudioUrl = null,
  mediaPreview,
  aiSettings,
  onUpdateAiSettings,
  onOpenAiSettings,
  onUpdateProject,
  onMediaAttached,
  onMediaSlotRemoved,
  onExit,
  onOpenLive,
  onToast,
}) => {
  const [editorMode, setEditorMode] = useState<EditorMode>(initialMode);
  const [activeToolTab, setActiveToolTab] = useState<ToolTabId>('looks');
  const [applyScope, setApplyScope] = useState<ApplyScope>('all');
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
  const [selectedVideoClipId, setSelectedVideoClipId] = useState<string | null>(null);
  const [selectedWordKey, setSelectedWordKey] = useState<string | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [canvasZoom, setCanvasZoom] = useState(1);
  const [isDraggingCaption, setIsDraggingCaption] = useState(false);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => {
    const firstWord = project.lines[0]?.words[0];
    if (!firstWord) return 0;
    const quarterDur = Math.max(0.01, (firstWord.end - firstWord.start) * 0.25);
    return Number((firstWord.start + Math.min(0.05, quarterDur)).toFixed(2));
  });
  const [duration, setDuration] = useState(() =>
    computeProjectDuration(project.lines, mediaPreview?.durationSec || 0)
  );
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(initialVideoUrl);
  const [audioUrl, setAudioUrl] = useState<string | null>(initialAudioUrl);
  const [waveformBars, setWaveformBars] = useState<number[] | undefined>(undefined);
  const [showExport, setShowExport] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showMicModal, setShowMicModal] = useState(false);
  const [savedCustomLooks, setSavedCustomLooks] = useState<CaptionLook[]>(() =>
    loadSavedCustomStyles()
  );
  const [showStyleBuilder, setShowStyleBuilder] = useState(false);
  const [builderSeedSchema, setBuilderSeedSchema] = useState<
    CaptionStyleSchema | undefined
  >(undefined);
  const [translatingLayer, setTranslatingLayer] = useState(false);
  const [fixingSinhala, setFixingSinhala] = useState(false);
  const [analyzingVoice, setAnalyzingVoice] = useState(false);
  const [syncingTiming, setSyncingTiming] = useState(false);

  const [history, setHistory] = useState<
    { lines: CaptionLine[]; videoClips?: VideoClip[] }[]
  >([{ lines: project.lines, videoClips: project.videoClips }]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const [popoverState, setPopoverState] = useState<{
    lineId: string;
    wordIdx: number;
    rect: DOMRect;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sampleBgRef = useRef<HTMLImageElement | null>(null);
  const ownedVideoBlobUrlRef = useRef<string | null>(null);
  const ownedAudioBlobUrlRef = useRef<string | null>(null);
  const preBuilderSnapshotRef = useRef<{
    lookId: string;
    style: ProjectStyle;
  } | null>(null);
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
    const mediaDur = Math.max(
      Number.isFinite(videoRef.current?.duration) ? videoRef.current?.duration || 0 : 0,
      Number.isFinite(audioRef.current?.duration) ? audioRef.current?.duration || 0 : 0,
      mediaPreview?.durationSec || 0
    );
    setDuration(computeProjectDuration(project.lines, mediaDur));
  }, [project.lines, mediaPreview?.durationSec]);

  // Restore saved uploaded video & audio slots from IndexedDB when reopening a project
  useEffect(() => {
    let active = true;
    if (initialVideoUrl || initialAudioUrl) {
      if (initialVideoUrl) setVideoUrl(initialVideoUrl);
      if (initialAudioUrl) setAudioUrl(initialAudioUrl);
      return () => {
        active = false;
      };
    }

    void (async () => {
      const saved = await loadProjectMedia(project.id);
      if (!active) return;
      if (ownedVideoBlobUrlRef.current) {
        URL.revokeObjectURL(ownedVideoBlobUrlRef.current);
        ownedVideoBlobUrlRef.current = null;
      }
      if (ownedAudioBlobUrlRef.current) {
        URL.revokeObjectURL(ownedAudioBlobUrlRef.current);
        ownedAudioBlobUrlRef.current = null;
      }

      const slots = resolveStoredMediaSlots(saved);
      if (slots.video?.blob) {
        const nextV = URL.createObjectURL(slots.video.blob);
        ownedVideoBlobUrlRef.current = nextV;
        setVideoUrl(nextV);
      } else {
        setVideoUrl(null);
      }

      if (slots.audio?.blob) {
        const nextA = URL.createObjectURL(slots.audio.blob);
        ownedAudioBlobUrlRef.current = nextA;
        setAudioUrl(nextA);
      } else {
        setAudioUrl(null);
      }

      if (slots.durationSec > 0) {
        setDuration(computeProjectDuration(projectRef.current.lines, slots.durationSec));
      }
    })();

    return () => {
      active = false;
    };
  }, [project.id, initialVideoUrl, initialAudioUrl]);

  useEffect(() => {
    return () => {
      if (ownedVideoBlobUrlRef.current) {
        URL.revokeObjectURL(ownedVideoBlobUrlRef.current);
        ownedVideoBlobUrlRef.current = null;
      }
      if (ownedAudioBlobUrlRef.current) {
        URL.revokeObjectURL(ownedAudioBlobUrlRef.current);
        ownedAudioBlobUrlRef.current = null;
      }
    };
  }, []);

  // Automatically repair broken Sinhala Unicode sequences (e.g. dotted circles / detached vowels)
  // in previously saved projects without modifying user word timings.
  useEffect(() => {
    if (!linesNeedSinhalaNormalization(project.lines)) return;
    const cleanedLines = normalizeCaptionLines(project.lines);
    const updatedLayers = [...(project.layers || [])];
    if (updatedLayers[0]) {
      updatedLayers[0] = { ...updatedLayers[0], lines: cleanedLines };
    }
    onUpdateProject({ ...project, lines: cleanedLines, layers: updatedLayers });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, project.lines]);

  const effectiveAudioMuted =
    muted || Boolean(project.trackPrefs?.soundMuted);

  // Extract real waveform peaks whenever the primary audio or video track changes
  useEffect(() => {
    const src = audioUrl || videoUrl;
    if (!src) {
      setWaveformBars(undefined);
      return;
    }
    let cancelled = false;
    void extractMonoPcmFromUrl(src)
      .then((pcm) => {
        if (!cancelled && pcm && pcm.samples.length > 0) {
          setWaveformBars(downsampleWaveformBars(pcm.samples, 110));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [audioUrl, videoUrl]);

  useEffect(() => {
    const v = videoRef.current;
    if (v) {
      // When a dedicated voice/audio track exists, mute visual video so original voice plays cleanly
      const muteVideo = effectiveAudioMuted || Boolean(audioUrl);
      v.muted = muteVideo;
      v.volume = muteVideo ? 0 : volume;
    }
    const a = audioRef.current;
    if (a) {
      a.muted = effectiveAudioMuted;
      a.volume = effectiveAudioMuted ? 0 : volume;
    }
  }, [effectiveAudioMuted, volume, videoUrl, audioUrl]);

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
    const muteVideo = effectiveAudioMuted || Boolean(audioUrl);
    v.muted = muteVideo;
    v.volume = muteVideo ? 0 : volume;
    v.load();

    v.onloadedmetadata = () => {
      const aDur =
        audioRef.current && Number.isFinite(audioRef.current.duration)
          ? audioRef.current.duration
          : 0;
      const nextDuration = computeProjectDuration(
        projectRef.current.lines,
        Math.max(v.duration || 0, aDur)
      );
      setDuration(nextDuration);
      if (Number.isFinite(v.duration) && v.duration > 0) {
        const resolved = resolveVideoSourceTimeForTimeline(
          projectRef.current.videoClips,
          nextDuration,
          timeRef.current,
          v.duration,
          Boolean(audioUrl)
        );
        v.currentTime = resolved.sourceTime;
      }
      redraw();
    };

    v.onloadeddata = () => {
      redraw();
    };

    const onSeeked = () => {
      redraw(audioUrl && audioRef.current ? timeRef.current : v.currentTime);
    };
    v.addEventListener('seeked', onSeeked);

    return () => {
      v.pause();
      v.removeEventListener('seeked', onSeeked);
      v.onloadedmetadata = null;
      v.onloadeddata = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoUrl]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;

    if (!audioUrl) {
      a.pause();
      a.removeAttribute('src');
      a.load();
      return;
    }

    a.src = audioUrl;
    a.muted = effectiveAudioMuted;
    a.volume = effectiveAudioMuted ? 0 : volume;
    a.load();

    a.onloadedmetadata = () => {
      const vDur =
        videoRef.current && Number.isFinite(videoRef.current.duration)
          ? videoRef.current.duration
          : 0;
      const nextDuration = computeProjectDuration(
        projectRef.current.lines,
        Math.max(a.duration || 0, vDur)
      );
      setDuration(nextDuration);
      if (Number.isFinite(a.duration) && a.duration > 0) {
        a.currentTime = Math.min(timeRef.current, Math.max(0, a.duration - 0.05));
      }
      redraw();
    };

    return () => {
      a.pause();
      a.onloadedmetadata = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl]);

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
      sampleBgRef.current,
      Boolean(audioUrl)
    );
  };

  useEffect(() => {
    if (!playing) {
      redraw(currentTime);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, currentTime, videoUrl, audioUrl, playing]);

  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.load) return;
    const f1 = project.style.fontFamily || 'Noto Sans Sinhala';
    const f2 = project.style.latinFontFamily || 'Montserrat';
    void Promise.all([
      document.fonts.load(`700 40px "${f1}"`, 'ආයුබෝවන් Hello').catch(() => []),
      document.fonts.load(`800 40px "${f1}"`, 'ආයුබෝවන් Hello').catch(() => []),
      document.fonts.load(`700 40px "${f2}"`, 'Hello World 0123').catch(() => []),
    ]).then(() => {
      redraw(timeRef.current);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.style.fontFamily, project.style.latinFontFamily, videoUrl]);

  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.addEventListener) return;
    const onFontsLoaded = () => redraw(timeRef.current);
    document.fonts.addEventListener('loadingdone', onFontsLoaded);
    return () => document.fonts.removeEventListener('loadingdone', onFontsLoaded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoUrl]);

  useEffect(() => {
    if (!playing) {
      stopBackgroundMusicLoop();
      return;
    }

    const musicTrack = project.trackPrefs?.musicMuted
      ? 'none'
      : project.style.musicTrack;
    startBackgroundMusicLoop(musicTrack, volume, effectiveAudioMuted);
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      const v = videoRef.current;
      const a = audioRef.current;
      let nextTime = timeRef.current + dt;

      if (audioUrl && a && !a.paused && !a.ended) {
        nextTime = a.currentTime;
      } else if (
        videoUrl &&
        v &&
        !v.paused &&
        !v.ended &&
        !(projectRef.current.videoClips && projectRef.current.videoClips.length > 1)
      ) {
        nextTime = v.currentTime;
      }

      if (videoUrl && v && Number.isFinite(v.duration) && v.duration > 0.25) {
        const clips = projectRef.current.videoClips;
        if (clips && clips.length > 0) {
          const clipPos = resolveVideoSourceTimeForTimeline(
            clips,
            duration,
            nextTime,
            v.duration,
            Boolean(audioUrl)
          );
          if (clipPos.inClip && Math.abs(v.currentTime - clipPos.sourceTime) > 0.25) {
            v.currentTime = clipPos.sourceTime;
          }
        } else if (audioUrl && v.ended && nextTime < duration - 0.1) {
          v.currentTime = computeSyncedVideoTime(nextTime, v.duration, true);
          v.play().catch(() => {});
        }
      }

      if (nextTime >= duration) {
        nextTime = 0;
        if (audioUrl && a) {
          a.currentTime = 0;
          a.muted = effectiveAudioMuted;
          a.volume = effectiveAudioMuted ? 0 : volume;
          a.play().catch(() => {});
        }
        if (videoUrl && v) {
          v.currentTime = 0;
          const muteVideo = effectiveAudioMuted || Boolean(audioUrl);
          v.muted = muteVideo;
          v.volume = muteVideo ? 0 : volume;
          v.play().catch(() => {});
        }
      }
      timeRef.current = nextTime;
      // Draw immediately inside rAF so caption highlights never lag by a React render cycle
      redraw(nextTime);
      setCurrentTime(nextTime);

      const sfxMuted =
        effectiveAudioMuted || Boolean(projectRef.current.trackPrefs?.soundFxMuted);
      const active = findActiveLineAndWord(projectRef.current.lines, nextTime);
      const wordKey = active.line ? `${active.line.id}:${active.wordIndex}` : '';
      if (wordKey && active.wordIndex >= 0 && wordKey !== lastWordKeyRef.current) {
        lastWordKeyRef.current = wordKey;
        playSynthCue(projectRef.current.style.soundFx, volume, sfxMuted);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      stopBackgroundMusicLoop();
    };
  }, [
    playing,
    duration,
    videoUrl,
    audioUrl,
    project.style.musicTrack,
    project.trackPrefs?.musicMuted,
    volume,
    effectiveAudioMuted,
  ]);

  const commitTimelineSnapshot = (
    nextLines: CaptionLine[],
    nextVideoClips: VideoClip[] | undefined = projectRef.current.videoClips
  ) => {
    const nextHist = history.slice(0, historyIdx + 1);
    nextHist.push({ lines: nextLines, videoClips: nextVideoClips });
    setHistory(nextHist);
    setHistoryIdx(nextHist.length - 1);
    const updatedLayers = [...(projectRef.current.layers || [])];
    if (updatedLayers[0]) {
      updatedLayers[0] = { ...updatedLayers[0], lines: nextLines };
    }
    onUpdateProject({
      ...projectRef.current,
      lines: nextLines,
      layers: updatedLayers,
      videoClips: nextVideoClips,
    });
  };

  const commitLines = (nextLines: CaptionLine[]) => {
    commitTimelineSnapshot(nextLines, projectRef.current.videoClips);
  };

  const undo = () => {
    if (historyIdx > 0) {
      const nextIdx = historyIdx - 1;
      const snap = history[nextIdx];
      setHistoryIdx(nextIdx);
      const updatedLayers = [...(project.layers || [])];
      if (updatedLayers[0]) {
        updatedLayers[0] = { ...updatedLayers[0], lines: snap.lines };
      }
      onUpdateProject({
        ...project,
        lines: snap.lines,
        layers: updatedLayers,
        videoClips: snap.videoClips,
      });
      onToast('Undid last change');
    }
  };

  const redo = () => {
    if (historyIdx < history.length - 1) {
      const nextIdx = historyIdx + 1;
      const snap = history[nextIdx];
      setHistoryIdx(nextIdx);
      const updatedLayers = [...(project.layers || [])];
      if (updatedLayers[0]) {
        updatedLayers[0] = { ...updatedLayers[0], lines: snap.lines };
      }
      onUpdateProject({
        ...project,
        lines: snap.lines,
        layers: updatedLayers,
        videoClips: snap.videoClips,
      });
      onToast('Redid change');
    }
  };

  const seekTo = (t: number) => {
    const clamped = Math.max(0, Math.min(duration, t));
    timeRef.current = clamped;
    setCurrentTime(clamped);
    if (audioUrl && audioRef.current && Number.isFinite(audioRef.current.duration)) {
      audioRef.current.currentTime = Math.min(clamped, audioRef.current.duration);
    }
    if (videoUrl && videoRef.current && Number.isFinite(videoRef.current.duration)) {
      const resolved = resolveVideoSourceTimeForTimeline(
        projectRef.current.videoClips,
        duration,
        clamped,
        videoRef.current.duration,
        Boolean(audioUrl)
      );
      videoRef.current.currentTime = resolved.sourceTime;
    }
  };

  const togglePlay = () => {
    const next = !playing;
    const targetTime = timeRef.current >= duration - 0.05 ? 0 : timeRef.current;

    if (audioUrl && audioRef.current) {
      const a = audioRef.current;
      if (next) {
        a.muted = effectiveAudioMuted;
        a.volume = effectiveAudioMuted ? 0 : volume;
        a.currentTime =
          Number.isFinite(a.duration) && a.duration > 0
            ? Math.min(targetTime, a.duration)
            : targetTime;
        const ap = a.play();
        if (ap && typeof ap.catch === 'function') {
          ap.catch(() => {
            setPlaying(false);
            onToast('Tap Play again to enable audio', 'error');
          });
        }
      } else {
        a.pause();
      }
    }

    if (videoUrl && videoRef.current) {
      const v = videoRef.current;
      if (next) {
        const muteVideo = effectiveAudioMuted || Boolean(audioUrl);
        v.muted = muteVideo;
        v.volume = muteVideo ? 0 : volume;
        if (Number.isFinite(v.duration) && v.duration > 0) {
          const resolved = resolveVideoSourceTimeForTimeline(
            projectRef.current.videoClips,
            duration,
            targetTime,
            v.duration,
            Boolean(audioUrl)
          );
          v.currentTime = resolved.sourceTime;
        } else {
          v.currentTime = targetTime;
        }
        const playPromise = v.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            if (!audioUrl) {
              setPlaying(false);
              onToast('Tap Play again to enable audio', 'error');
            }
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
    let idx = resolveActiveWordIndexInLine(all, currentTime);
    if (idx < 0) {
      const nextUpcoming = all.findIndex((w) => w.start > currentTime);
      if (nextUpcoming >= 0) {
        idx = dir > 0 ? nextUpcoming - 1 : nextUpcoming;
      } else {
        idx = all.length - 1;
      }
    }
    const target = Math.max(0, Math.min(all.length - 1, idx + dir));
    seekTo(all[target].start + 0.01);
  };

  const runVoiceEmphasisAnalysis = async (
    sensitivityOverride?: CyanRiseSensitivity,
    notifyUser = true
  ) => {
    const activeProj = projectRef.current;
    const sens = sensitivityOverride ?? activeProj.style.cyanRiseSensitivity ?? 'balanced';
    setAnalyzingVoice(true);
    try {
      let baseLines = activeProj.lines;
      const speechSourceUrl = audioUrl || videoUrl;
      if (speechSourceUrl) {
        const pcm = await extractMonoPcmFromUrl(speechSourceUrl);
        if (pcm) {
          baseLines = analyzeAudioPcmForWords(pcm.samples, pcm.sampleRate, baseLines);
        }
      }
      const nextLines = detectCyanRiseEmphasis(baseLines, sens);
      const latestProj = projectRef.current;
      if (latestProj.id !== activeProj.id) return;
      const updatedLayers = [...(latestProj.layers || [])];
      if (updatedLayers[0]) {
        updatedLayers[0] = { ...updatedLayers[0], lines: nextLines };
      }
      onUpdateProject({
        ...latestProj,
        style: {
          ...DEFAULT_STYLE,
          ...latestProj.style,
          cyanRiseSensitivity: sens,
        },
        lines: nextLines,
        layers: updatedLayers,
      });
      if (notifyUser) {
        const count = nextLines.reduce(
          (acc, l) => acc + l.words.filter((w) => w.emphasized ?? w.isBigWord).length,
          0
        );
        onToast(`Cyan Rise emphasized ${count} spoken key words`);
      }
    } finally {
      setAnalyzingVoice(false);
    }
  };

  const applyLook = (lookId: string, toast = false) => {
    const allLooks = [
      ...savedCustomLooks,
      ...(project.savedCustomLooks || []),
      ...CAPTION_LOOKS,
    ];
    const l = allLooks.find((x) => x.id === lookId);
    if (!l) return;
    const nextStyle = applyLookToProjectStyle(l, project.style);
    if (l.id === 'cyan-rise') {
      const immediateLines = detectCyanRiseEmphasis(
        project.lines,
        nextStyle.cyanRiseSensitivity ?? 'balanced'
      );
      const updatedLayers = [...(project.layers || [])];
      if (updatedLayers[0]) {
        updatedLayers[0] = { ...updatedLayers[0], lines: immediateLines };
      }
      onUpdateProject({
        ...project,
        lookId: l.id,
        style: nextStyle,
        lines: immediateLines,
        layers: updatedLayers,
        lineOverrides: {},
        wordOverrides: {},
      });
      if (audioUrl || videoUrl) {
        void runVoiceEmphasisAnalysis(nextStyle.cyanRiseSensitivity, false);
      }
    } else {
      onUpdateProject({
        ...project,
        lookId: l.id,
        style: nextStyle,
        lineOverrides: {},
        wordOverrides: {},
      });
    }
    if (toast) onToast(`Applied "${l.name}"`);
  };

  const updateStyle = <K extends keyof ProjectStyle>(key: K, val: ProjectStyle[K]) => {
    onUpdateProject({
      ...project,
      style: { ...DEFAULT_STYLE, ...project.style, [key]: val },
    });
  };

  const activeWordMatch = findActiveLineAndWord(project.lines, currentTime);
  const activeCaptionLineId = activeWordMatch.line?.id || selectedLineId;

  const effectiveWordKey =
    selectedWordKey ||
    (activeWordMatch.line && activeWordMatch.wordIndex >= 0
      ? `${activeWordMatch.line.id}:${activeWordMatch.wordIndex}`
      : selectedLineId
        ? `${selectedLineId}:0`
        : null);

  const patchScopedStyle = (patch: Partial<ProjectStyle>) => {
    const updated = applyScopedStylePatch(project, applyScope, patch, {
      activeLineId: activeCaptionLineId,
      selectedLineIds: [selectedLineId],
      selectedWordKey: effectiveWordKey,
    });
    onUpdateProject(updated);
  };

  const scopedStyleView = resolveEffectiveStyle(
    project,
    applyScope === 'caption'
      ? activeCaptionLineId
      : applyScope === 'selected'
        ? selectedLineId || activeCaptionLineId
        : applyScope === 'word' && effectiveWordKey
          ? effectiveWordKey.split(':')[0]
          : undefined,
    applyScope === 'word' && effectiveWordKey
      ? parseInt(effectiveWordKey.split(':')[1] || '0', 10)
      : undefined
  );

  const downloadJsonText = (filename: string, jsonText: string) => {
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const handleSaveCustomPreset = () => {
    const existing = savedCustomLooks;
    const schema = projectStyleToCaptionStyleSchema(project.style, {
      id: `custom_${Date.now()}`,
      name: `Custom #${existing.length + 1}`,
      category: 'Custom',
    });
    const customLook = captionStyleSchemaToLook(schema);
    const nextSaved = upsertCustomStyles([customLook]);
    setSavedCustomLooks(nextSaved);
    onUpdateProject({
      ...project,
      lookId: customLook.id,
      savedCustomLooks: nextSaved,
    });
    setFavorites((prev) => [customLook.id, ...prev]);
    onToast(`Saved "${customLook.name}" to Styles`);
  };

  const handleOpenStyleBuilder = (seedLook?: CaptionLook) => {
    preBuilderSnapshotRef.current = {
      lookId: project.lookId,
      style: { ...project.style },
    };
    if (seedLook) {
      if (seedLook.customStyle) {
        const cloned: CaptionStyleSchema = JSON.parse(
          JSON.stringify(seedLook.customStyle)
        );
        cloned.id = `custom_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        cloned.name = `${seedLook.name} Copy`;
        setBuilderSeedSchema(cloned);
      } else {
        const seedStyle = applyLookToProjectStyle(seedLook, project.style);
        setBuilderSeedSchema(
          projectStyleToCaptionStyleSchema(seedStyle, {
            id: `custom_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
            name: `${seedLook.name} Custom`,
            category: 'Custom',
            anim: seedLook.anim,
          })
        );
      }
    } else {
      setBuilderSeedSchema(
        projectStyleToCaptionStyleSchema(project.style, {
          id: `custom_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          name: `Custom Style #${savedCustomLooks.length + 1}`,
          category: 'Custom',
        })
      );
    }
    setShowStyleBuilder(true);
  };

  const handleLivePreviewBuilderSchema = (schema: CaptionStyleSchema) => {
    const active = projectRef.current;
    const previewStyle = applyCaptionStyleToProjectStyle(schema, active.style);
    onUpdateProject({
      ...active,
      style: previewStyle,
    });
  };

  const handleCancelStyleBuilder = () => {
    const snap = preBuilderSnapshotRef.current;
    preBuilderSnapshotRef.current = null;
    setShowStyleBuilder(false);
    if (snap) {
      onUpdateProject({
        ...projectRef.current,
        lookId: snap.lookId,
        style: snap.style,
      });
    }
  };

  const handleCommitCustomStyleSchema = (
    schema: CaptionStyleSchema,
    exportJson: boolean
  ) => {
    const look = captionStyleSchemaToLook(schema);
    const nextSaved = upsertCustomStyles([look]);
    setSavedCustomLooks(nextSaved);
    const active = projectRef.current;
    const nextStyle = applyLookToProjectStyle(look, active.style);
    preBuilderSnapshotRef.current = null;
    setShowStyleBuilder(false);
    onUpdateProject({
      ...active,
      lookId: look.id,
      style: nextStyle,
      lineOverrides: {},
      wordOverrides: {},
      savedCustomLooks: nextSaved,
    });

    if (exportJson) {
      const slug =
        look.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || 'caption_style';
      downloadJsonText(`${slug}.json`, JSON.stringify(schema, null, 2));
      onToast(`Saved "${look.name}" and exported ${slug}.json`);
    } else {
      onToast(`Applied and saved "${look.name}"`);
    }
  };

  const handleUploadStyleJson = (
    rawText: string,
    _fileName: string
  ): { ok: true } | { ok: false; error: string } => {
    const parsed = parseUploadedStyleJson(rawText);
    if (!parsed.ok) {
      onToast(parsed.error, 'error');
      return { ok: false, error: parsed.error };
    }

    const nextSaved = upsertCustomStyles(parsed.looks);
    setSavedCustomLooks(nextSaved);
    const primaryLook = parsed.looks[0];
    const active = projectRef.current;
    const nextStyle = applyLookToProjectStyle(primaryLook, active.style);
    onUpdateProject({
      ...active,
      lookId: primaryLook.id,
      style: nextStyle,
      lineOverrides: {},
      wordOverrides: {},
      savedCustomLooks: nextSaved,
    });
    onToast(
      `Applied "${primaryLook.name}"${
        parsed.looks.length > 1
          ? ` (+${parsed.looks.length - 1} more saved)`
          : ''
      }`
    );
    return { ok: true };
  };

  const handleDownloadSampleJson = () => {
    downloadJsonText('capify_sample_caption_styles.json', buildSampleStyleJson());
    onToast('Downloaded capify_sample_caption_styles.json');
  };

  const handleExportLookJson = (look: CaptionLook) => {
    const schema =
      look.customStyle ||
      projectStyleToCaptionStyleSchema(
        applyLookToProjectStyle(look, project.style),
        {
          id: look.id,
          name: look.name,
          category: look.category,
          anim: look.anim,
        }
      );
    const slug =
      look.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'caption_style';
    downloadJsonText(`${slug}.json`, JSON.stringify(schema, null, 2));
    onToast(`Exported ${slug}.json`);
  };

  const handleDeleteCustomLook = (lookId: string) => {
    const nextSaved = removeCustomStyle(lookId);
    setSavedCustomLooks(nextSaved);
    const remainingProjectCustom = (project.savedCustomLooks || []).filter(
      (l) => l.id !== lookId
    );
    if (project.lookId === lookId) {
      const fallback = CAPTION_LOOKS[0];
      onUpdateProject({
        ...project,
        lookId: fallback.id,
        style: applyLookToProjectStyle(fallback, project.style),
        savedCustomLooks: nextSaved.length ? nextSaved : remainingProjectCustom,
      });
    } else {
      onUpdateProject({
        ...project,
        savedCustomLooks: nextSaved.length ? nextSaved : remainingProjectCustom,
      });
    }
    onToast('Deleted custom style');
  };

  const handleRunAutoEdit = (
    enabledTypes: VideoEffectType[],
    density: 'light' | 'medium' | 'lots'
  ) => {
    const nextEffects = generateAutoEditEffects(
      project.lines,
      duration,
      enabledTypes,
      density,
      project.videoEffects || []
    );
    onUpdateProject({ ...project, videoEffects: nextEffects });
    onToast(`Auto edit placed ${nextEffects.length} video effects`);
  };

  const handleAddEffectAtTime = (type: VideoEffectType, startSec: number) => {
    const def = getVideoEffectDef(type);
    const start = Number(Math.max(0, Math.min(duration - 0.3, startSec)).toFixed(2));
    const end = Number(Math.min(duration, start + def.defaultDuration).toFixed(2));
    const nextFx: VideoEffect = {
      id: `fx_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type,
      start,
      end,
      autoGenerated: false,
    };
    onUpdateProject({
      ...project,
      videoEffects: [...(project.videoEffects || []), nextFx].sort(
        (a, b) => a.start - b.start
      ),
    });
    onToast(`Added "${def.label}" at ${formatTime(start)}`);
  };

  const handleDeleteEffect = (effectId: string) => {
    onUpdateProject({
      ...project,
      videoEffects: (project.videoEffects || []).filter((e) => e.id !== effectId),
    });
  };

  const handleUpdateTrackPrefs = (patch: Partial<StudioTrackPrefs>) => {
    onUpdateProject({
      ...project,
      trackPrefs: {
        videoVisible: project.trackPrefs?.videoVisible ?? true,
        soundFxMuted: project.trackPrefs?.soundFxMuted ?? false,
        soundMuted: project.trackPrefs?.soundMuted ?? false,
        musicMuted: project.trackPrefs?.musicMuted ?? false,
        ...patch,
      },
    });
  };

  const handleReflowLines = (
    mode: LineLengthMode,
    exactWords: number | 'auto',
    applyTo: 'all' | 'selected'
  ) => {
    const next = reflowCaptionLines(
      project.lines,
      mode,
      exactWords,
      applyTo,
      selectedLineId
    );
    commitLines(next);
    if (next.length > 0 && !next.some((l) => l.id === selectedLineId)) {
      setSelectedLineId(next[0].id);
    }
    onToast('Reflowed caption line lengths');
  };

  const handleRemoveFillerWords = (applyTo: 'all' | 'selected') => {
    const next = removeFillerWordsFromLines(
      project.lines,
      applyTo,
      selectedLineId
    );
    commitLines(next);
    onToast('Cleaned filler words');
  };

  const handleShiftSelectedLine = (deltaSec: number) => {
    const next = shiftSingleLineTiming(project.lines, selectedLineId, deltaSec);
    commitLines(next);
    onToast(`Shifted line ${deltaSec > 0 ? '+0.1s' : '-0.1s'}`);
  };

  const handleAutoSyncTiming = async () => {
    if (!project.lines.length || syncingTiming) return;
    setSyncingTiming(true);
    try {
      const activeProj = projectRef.current;
      let synced = activeProj.lines;
      let usedAudio = false;

      const speechSourceUrl = audioUrl || videoUrl;
      if (speechSourceUrl) {
        const pcm = await extractMonoPcmFromUrl(speechSourceUrl);
        if (pcm && pcm.samples.length > 0) {
          synced = alignCaptionLinesToAudioPcm(
            activeProj.lines,
            pcm.samples,
            pcm.sampleRate,
            duration
          );
          if (activeProj.lookId === 'cyan-rise') {
            synced = detectCyanRiseEmphasis(
              analyzeAudioPcmForWords(pcm.samples, pcm.sampleRate, synced),
              activeProj.style.cyanRiseSensitivity ?? 'balanced'
            );
          }
          usedAudio = true;
        }
      }

      if (!usedAudio) {
        synced = retimeCaptionLinesByWeight(activeProj.lines, 0);
      }

      if (projectRef.current.id !== activeProj.id) return;
      commitLines(synced);
      onToast(
        usedAudio
          ? 'Aligned caption timing to audio waveform'
          : 'Re-balanced caption timing by Sinhala syllable weight'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not auto-sync caption timing',
        'error'
      );
    } finally {
      setSyncingTiming(false);
    }
  };

  const handleCopySelectedLine = () => {
    const target = project.lines.find((l) => l.id === selectedLineId);
    if (!target) return;
    const lastEnd =
      project.lines[project.lines.length - 1]?.words.slice(-1)[0]?.end ?? 0;
    const origStart = target.words[0]?.start ?? 0;
    const offset = Number((lastEnd + 0.25 - origStart).toFixed(2));
    const copied: CaptionLine = {
      id: `l_copy_${Date.now()}`,
      behindPerson: target.behindPerson,
      muted: false,
      words: target.words.map((w) => ({
        ...w,
        start: Number((w.start + offset).toFixed(2)),
        end: Number((w.end + offset).toFixed(2)),
      })),
    };
    commitLines([...project.lines, copied]);
    setSelectedLineId(copied.id);
    onToast('Copied line to end');
  };

  const handleSplitLineAtTime = (lineId: string, time: number) => {
    const line = project.lines.find((l) => l.id === lineId);
    if (!line || line.words.length < 2) {
      onToast('Need at least 2 words to split', 'error');
      return;
    }
    const idx = resolveActiveWordIndexInLine(line.words, time);
    const splitAt = idx > 0 ? idx : Math.ceil(line.words.length / 2);
    const next = splitLineAtWord(project.lines, lineId, splitAt);
    if (next.length > project.lines.length) {
      commitLines(next);
      onToast('Split caption line');
    }
  };

  const handleSplitVideoClipAtTime = (clipId: string | null, time: number) => {
    const res = splitVideoClipAtTime(
      projectRef.current.videoClips,
      duration,
      time,
      clipId
    );
    if (!res.rightClipId) {
      onToast('Move the playhead inside a video clip to split it', 'error');
      return;
    }
    commitTimelineSnapshot(projectRef.current.lines, res.clips);
    setSelectedVideoClipId(res.rightClipId);
    onToast(`Split video into ${res.clips.length} clips at ${time.toFixed(1)}s`);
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
      const translateModel = resolveTaskGeminiModel(aiSettings, 'translation');
      const resp = await fetch('/api/translate-captions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildProviderRequestHeaders(aiSettings, 'translation'),
        },
        body: JSON.stringify({
          lines: lineTexts,
          targetLanguage: 'en',
          translateModel,
        }),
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

  const handleFixSinhalaCaptions = async () => {
    if (!project.lines.length || fixingSinhala) return;
    setFixingSinhala(true);
    try {
      const normalizedLines = normalizeCaptionLines(project.lines);
      const lineTexts = normalizedLines.map((l) =>
        l.words.map((w) => w.text).join(' ')
      );
      const fixSinhalaModel = resolveTaskGeminiModel(aiSettings, 'fixSinhala');
      const resp = await fetch('/api/proofread-sinhala', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildProviderRequestHeaders(aiSettings, 'fixSinhala'),
        },
        body: JSON.stringify({ lines: lineTexts, fixSinhalaModel }),
      });
      const data = await safeParseJsonResponse<{ lines?: string[] }>(resp);
      const repaired = Array.isArray(data.lines) ? data.lines : [];
      const nextLines = normalizedLines.map((line, idx) =>
        repaired[idx] ? reconcileCaptionLineText(line, repaired[idx]) : line
      );
      commitLines(nextLines);
      onToast(
        `Repaired Sinhala spelling with ${getGeminiModelDisplayLabel(fixSinhalaModel)}`
      );
    } catch (err) {
      const fallbackCleaned = normalizeCaptionLines(project.lines);
      if (linesNeedSinhalaNormalization(project.lines)) {
        commitLines(fallbackCleaned);
      }
      onToast(
        err instanceof Error ? err.message : 'Sinhala repair failed',
        'error'
      );
    } finally {
      setFixingSinhala(false);
    }
  };

  const addNewLine = () => {
    const lastEnd = project.lines.slice(-1)[0]?.words.slice(-1)[0]?.end ?? 0;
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

  const handleImportVideoFile = (f: File) => {
    setPlaying(false);
    videoRef.current?.pause();
    audioRef.current?.pause();
    if (ownedVideoBlobUrlRef.current) {
      URL.revokeObjectURL(ownedVideoBlobUrlRef.current);
      ownedVideoBlobUrlRef.current = null;
    }
    const nextUrl = URL.createObjectURL(f);
    ownedVideoBlobUrlRef.current = nextUrl;
    setVideoUrl(nextUrl);
    setSelectedVideoClipId(null);
    const nextPrefs = !projectRef.current.trackPrefs?.videoVisible
      ? {
          soundFxMuted: projectRef.current.trackPrefs?.soundFxMuted ?? false,
          soundMuted: projectRef.current.trackPrefs?.soundMuted ?? false,
          musicMuted: projectRef.current.trackPrefs?.musicMuted ?? false,
          videoVisible: true,
        }
      : projectRef.current.trackPrefs;
    onUpdateProject({
      ...projectRef.current,
      videoClips: undefined,
      ...(nextPrefs ? { trackPrefs: nextPrefs } : {}),
    });
    void onMediaAttached?.(project.id, f, 'video');
    onToast(
      audioUrl
        ? `Added video "${f.name}" (kept your uploaded audio track)`
        : `Saved video "${f.name}" to project`
    );
  };

  const handleImportAudioFile = (f: File) => {
    setPlaying(false);
    videoRef.current?.pause();
    audioRef.current?.pause();
    if (ownedAudioBlobUrlRef.current) {
      URL.revokeObjectURL(ownedAudioBlobUrlRef.current);
      ownedAudioBlobUrlRef.current = null;
    }
    const nextUrl = URL.createObjectURL(f);
    ownedAudioBlobUrlRef.current = nextUrl;
    setAudioUrl(nextUrl);
    void onMediaAttached?.(project.id, f, 'audio');
    onToast(`Attached audio "${f.name}" to project`);
  };

  const handleImportMediaFile = (f: File) => {
    if (isAudioMimeOrName(f.type, f.name)) {
      handleImportAudioFile(f);
    } else {
      handleImportVideoFile(f);
    }
  };

  const handleRemoveVideoTrack = () => {
    setPlaying(false);
    videoRef.current?.pause();
    if (ownedVideoBlobUrlRef.current) {
      URL.revokeObjectURL(ownedVideoBlobUrlRef.current);
      ownedVideoBlobUrlRef.current = null;
    }
    setVideoUrl(null);
    setSelectedVideoClipId(null);
    onUpdateProject({ ...projectRef.current, videoClips: undefined });
    void onMediaSlotRemoved?.(project.id, 'video');
    onToast('Removed video track from project');
  };

  const handleRemoveAudioTrack = () => {
    setPlaying(false);
    audioRef.current?.pause();
    if (ownedAudioBlobUrlRef.current) {
      URL.revokeObjectURL(ownedAudioBlobUrlRef.current);
      ownedAudioBlobUrlRef.current = null;
    }
    setAudioUrl(null);
    void onMediaSlotRemoved?.(project.id, 'audio');
    onToast('Removed separate audio track');
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDraggingCaption || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const relX = Math.max(12, Math.min(88, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const relY = Math.max(12, Math.min(90, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    patchScopedStyle({ horizontalPos: relX, verticalPos: relY });
  };

  const canvasDimensions =
    project.aspectRatio === '9:16'
      ? { w: 540, h: 960 }
      : project.aspectRatio === '1:1'
        ? { w: 720, h: 720 }
        : { w: 960, h: 540 };

  const renderToolPanelContent = (tab: ToolTabId) => {
    const s = scopedStyleView;

    if (tab === 'looks') {
      return (
        <StudioStylesPanel
          project={project}
          savedCustomLooks={savedCustomLooks}
          lookCategory={lookCategory}
          favorites={favorites}
          onSelectCategory={setLookCategory}
          onToggleFavorite={(id) =>
            setFavorites((prev) =>
              prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
            )
          }
          onApplyLook={(id) => applyLook(id)}
          onSurpriseMe={() => {
            const rand =
              CAPTION_LOOKS[Math.floor(Math.random() * CAPTION_LOOKS.length)];
            applyLook(rand.id, true);
          }}
          onSavePreset={handleSaveCustomPreset}
          onOpenStyleBuilder={handleOpenStyleBuilder}
          onUploadStyleJson={handleUploadStyleJson}
          onDownloadSampleJson={handleDownloadSampleJson}
          onExportLookJson={handleExportLookJson}
          onDeleteCustomLook={handleDeleteCustomLook}
        />
      );
    }

    if (tab === 'typography') {
      return (
        <StudioTextPanel
          project={project}
          style={s}
          scope={applyScope}
          onChangeScope={setApplyScope}
          onPatchStyle={patchScopedStyle}
          onSavePreset={handleSaveCustomPreset}
        />
      );
    }

    if (tab === 'colors') {
      return (
        <StudioColorPanel
          project={project}
          style={s}
          scope={applyScope}
          onChangeScope={setApplyScope}
          onPatchStyle={patchScopedStyle}
          onSavePreset={handleSaveCustomPreset}
        />
      );
    }

    if (tab === 'glow') {
      return (
        <StudioHighlightPanel
          project={project}
          style={s}
          scope={applyScope}
          onChangeScope={setApplyScope}
          onPatchStyle={patchScopedStyle}
          onSavePreset={handleSaveCustomPreset}
        />
      );
    }

    if (tab === 'bg') {
      return (
        <StudioOutlineShadowPanel
          project={project}
          style={s}
          scope={applyScope}
          onChangeScope={setApplyScope}
          onPatchStyle={patchScopedStyle}
          onSavePreset={handleSaveCustomPreset}
        />
      );
    }

    if (tab === 'motion') {
      return (
        <StudioMotionPanel
          project={project}
          style={s}
          scope={applyScope}
          onChangeScope={setApplyScope}
          onPatchStyle={patchScopedStyle}
          onSavePreset={handleSaveCustomPreset}
          onAnalyzeVoiceEmphasis={(sens) => void runVoiceEmphasisAnalysis(sens, true)}
          analyzingVoice={analyzingVoice}
        />
      );
    }

    if (tab === 'bigword') {
      return (
        <StudioBigWordPanel
          project={project}
          style={s}
          scope={applyScope}
          onChangeScope={setApplyScope}
          onPatchStyle={patchScopedStyle}
          onSavePreset={handleSaveCustomPreset}
          onAnalyzeVoiceEmphasis={(sens) => void runVoiceEmphasisAnalysis(sens, true)}
          analyzingVoice={analyzingVoice}
        />
      );
    }

    if (tab === 'position') {
      return (
        <StudioPositionPanel
          project={project}
          style={s}
          scope={applyScope}
          onChangeScope={setApplyScope}
          onPatchStyle={patchScopedStyle}
          onSavePreset={handleSaveCustomPreset}
        />
      );
    }

    if (tab === 'layout') {
      return (
        <StudioLineSettingsPanel
          style={project.style}
          onPatchStyle={(patch) =>
            onUpdateProject({
              ...project,
              style: { ...DEFAULT_STYLE, ...project.style, ...patch },
            })
          }
          onReflowLines={handleReflowLines}
          onRemoveFillerWords={handleRemoveFillerWords}
          onShiftSelectedLine={handleShiftSelectedLine}
          onAutoSyncTiming={() => void handleAutoSyncTiming()}
          syncingTiming={syncingTiming}
          hasMediaTrack={Boolean(videoUrl || audioUrl)}
          onSavePreset={handleSaveCustomPreset}
        />
      );
    }

    if (tab === 'videoeffects') {
      return (
        <StudioVideoEffectsPanel
          project={project}
          onRunAutoEdit={handleRunAutoEdit}
          onAddEffectAtPlayhead={(type) => handleAddEffectAtTime(type, currentTime)}
          onDeleteEffect={handleDeleteEffect}
          onSeekTo={seekTo}
          onSavePreset={handleSaveCustomPreset}
        />
      );
    }

    if (tab === 'layers') {
      const layers = project.layers || [];
      return (
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          <h3 className="font-bold text-sm border-b border-white/10 pb-2">
            Caption Layers ({layers.length}/5)
          </h3>
          <button
            type="button"
            disabled={translatingLayer}
            onClick={handleAddTranslationLayer}
            className="w-full py-2.5 rounded-xl bg-[#c8f53b] text-black text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>{translatingLayer ? 'Translating...' : '+ English Layer'}</span>
          </button>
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
              value={project.style.soundFx}
              onChange={(e) => {
                const v = e.target.value as ProjectStyle['soundFx'];
                updateStyle('soundFx', v);
                playSynthCue(v, volume, effectiveAudioMuted);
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
              value={project.style.musicTrack}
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
              value={project.style.customText}
              onChange={(e) => updateStyle('customText', e.target.value)}
              placeholder="e.g. Part 2 · Home Recipe"
              className="w-full rounded-xl bg-black/60 border border-white/10 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#c8f53b]"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Title Y-Position</span>
              <span className="font-mono text-[#c8f53b]">
                {project.style.customTextPos}%
              </span>
            </div>
            <input
              type="range"
              min={8}
              max={45}
              value={project.style.customTextPos}
              onChange={(e) =>
                updateStyle('customTextPos', parseInt(e.target.value, 10))
              }
              className="w-full"
            />
          </div>
        </div>
      );
    }

    const isAudioOnly = Boolean(audioUrl && !videoUrl);
    return (
      <div className="p-4 space-y-4 overflow-y-auto flex-1">
        <h3 className="font-bold text-sm border-b border-white/10 pb-2">
          Project media
        </h3>
        <div className="rounded-xl bg-black/50 border border-white/10 overflow-hidden">
          <div className="relative aspect-video bg-zinc-950 border-b border-white/10 flex items-center justify-center">
            {mediaPreview?.thumbnailDataUrl && videoUrl ? (
              <img
                src={mediaPreview.thumbnailDataUrl}
                alt={mediaPreview.videoFileName || mediaPreview.fileName || project.name}
                className="w-full h-full object-cover"
              />
            ) : videoUrl ? (
              <video
                src={videoUrl}
                muted
                playsInline
                preload="metadata"
                className="w-full h-full object-cover"
              />
            ) : isAudioOnly ? (
              <div className="flex flex-col items-center justify-center gap-1.5 text-[#c8f53b]">
                <AudioLines className="w-8 h-8" />
                <span className="text-xs font-semibold">Audio-only captions</span>
              </div>
            ) : (
              <img
                src={SITE_MEDIA.heroKitchen.webp}
                alt={project.name}
                className="w-full h-full object-cover opacity-80"
              />
            )}
            <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white">
              {formatTime(duration)}
            </span>
          </div>
          <div className="p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {videoUrl
                  ? mediaPreview?.videoFileName || mediaPreview?.fileName || project.name
                  : audioUrl
                    ? mediaPreview?.audioFileName || mediaPreview?.fileName || project.name
                    : project.name}
              </div>
              <div className="text-[11px] font-mono text-zinc-400">
                {videoUrl && audioUrl
                  ? 'Video + uploaded audio'
                  : videoUrl
                    ? 'Saved video in project'
                    : audioUrl
                      ? 'Audio saved · no video yet'
                      : 'Sample preview'}
              </div>
            </div>
            <span className="text-[11px] font-semibold text-[#c8f53b]">Active</span>
          </div>
        </div>

        {/* Video Track Picker */}
        <label className="cursor-pointer block rounded-2xl border border-dashed border-[#c8f53b]/40 hover:border-[#c8f53b] bg-[#c8f53b]/[0.04] p-4 text-center transition">
          <Film className="w-5 h-5 text-[#c8f53b] mx-auto mb-1.5" />
          <div className="text-xs font-semibold text-white">
            {videoUrl ? 'Replace video track' : 'Add video behind captions'}
          </div>
          <div className="text-[11px] text-zinc-400 mt-0.5">
            {audioUrl
              ? 'Keeps your uploaded audio & caption timing'
              : 'MP4, MOV, WebM · Saved locally in project'}
          </div>
          <input
            type="file"
            accept="video/*"
            data-testid="media-tab-add-video-input"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportVideoFile(f);
              e.target.value = '';
            }}
          />
        </label>

        {videoUrl && (
          <button
            type="button"
            onClick={handleRemoveVideoTrack}
            className="w-full py-2 rounded-xl border border-white/10 hover:border-red-500/40 hover:bg-red-500/10 text-xs text-zinc-300 hover:text-red-300 transition"
          >
            Remove video (keep captions / audio)
          </button>
        )}

        {/* Audio Track Picker */}
        <label className="cursor-pointer block rounded-2xl border border-dashed border-white/20 hover:border-[#c8f53b] p-4 text-center transition">
          <UploadCloud className="w-5 h-5 text-[#c8f53b] mx-auto mb-1.5" />
          <div className="text-xs font-semibold text-white">
            {audioUrl ? 'Replace uploaded audio track' : 'Import separate audio track'}
          </div>
          <div className="text-[11px] text-zinc-400 mt-0.5">
            MP3, WAV, M4A · Voiceover / podcast audio
          </div>
          <input
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportAudioFile(f);
              e.target.value = '';
            }}
          />
        </label>

        {audioUrl && videoUrl && (
          <button
            type="button"
            onClick={handleRemoveAudioTrack}
            className="w-full py-2 rounded-xl border border-white/10 hover:border-red-500/40 hover:bg-red-500/10 text-xs text-zinc-300 hover:text-red-300 transition"
          >
            Use video&apos;s own audio instead
          </button>
        )}
      </div>
    );
  };

  const renderRightFilesAndCaptions = () => (
    <ProjectFilesPanel
      project={project}
      duration={duration}
      selectedLineId={selectedLineId}
      currentTime={currentTime}
      singlishEnabled={singlishEnabled}
      searchQuery={searchQuery}
      hasVideoTrack={Boolean(videoUrl)}
      hasAudioTrack={Boolean(audioUrl)}
      videoThumbnailUrl={mediaPreview?.thumbnailDataUrl}
      videoUrl={videoUrl}
      videoFileName={mediaPreview?.videoFileName}
      audioFileName={mediaPreview?.audioFileName}
      mediaFileName={mediaPreview?.fileName}
      onSearchChange={setSearchQuery}
      onToggleSinglish={setSinglishEnabled}
      onImportMediaFile={handleImportMediaFile}
      onImportVideoFile={handleImportVideoFile}
      onImportAudioFile={handleImportAudioFile}
      onRemoveVideoTrack={handleRemoveVideoTrack}
      onSelectLine={setSelectedLineId}
      onSeekTo={seekTo}
      onToggleBehindPerson={(lineId) => {
        const next = project.lines.map((l) =>
          l.id === lineId ? { ...l, behindPerson: !l.behindPerson } : l
        );
        onUpdateProject({ ...project, lines: next });
      }}
      onDeleteLine={(lineId) => {
        if (project.lines.length <= 1) return;
        const next = project.lines.filter((l) => l.id !== lineId);
        commitLines(next);
        if (selectedLineId === lineId) {
          setSelectedLineId(next[0].id);
        }
      }}
      onAddLine={addNewLine}
      onOpenLive={() => {
        setPlaying(false);
        videoRef.current?.pause();
        audioRef.current?.pause();
        setShowMicModal(true);
      }}
      onFixSinhala={() => void handleFixSinhalaCaptions()}
      fixingSinhala={fixingSinhala}
      fixSinhalaModel={resolveTaskGeminiModel(aiSettings, 'fixSinhala')}
      isGeminiActive={
        isGeminiProvider(aiSettings.provider) || aiSettings.provider === 'elevenlabs'
      }
      onChangeFixSinhalaModel={(nextModel) => {
        onUpdateAiSettings?.({
          ...aiSettings,
          fixSinhalaModel: nextModel,
        });
        onToast(
          `Fix Sinhala model set to ${getGeminiModelDisplayLabel(nextModel)}`
        );
      }}
      onOpenAiSettings={onOpenAiSettings}
      onClickWord={(lineId, wordIdx, rect) => {
        setSelectedVideoClipId(null);
        setSelectedLineId(lineId);
        setSelectedWordKey(`${lineId}:${wordIdx}`);
        setPopoverState({ lineId, wordIdx, rect });
      }}
    />
  );

  const renderTimeline = () => (
    <StudioTimeline
      project={project}
      duration={duration}
      currentTime={currentTime}
      selectedLineId={selectedLineId}
      selectedVideoClipId={selectedVideoClipId}
      snapEnabled={snapEnabled}
      timelineZoom={timelineZoom}
      canUndo={historyIdx > 0}
      canRedo={historyIdx < history.length - 1}
      hasVideoTrack={Boolean(videoUrl)}
      hasAudioTrack={Boolean(audioUrl)}
      videoFileName={mediaPreview?.videoFileName || (videoUrl ? mediaPreview?.fileName : undefined)}
      audioFileName={mediaPreview?.audioFileName || (audioUrl && !videoUrl ? mediaPreview?.fileName : undefined)}
      waveformBars={waveformBars}
      videoThumbnailUrl={mediaPreview?.thumbnailDataUrl}
      onUndo={undo}
      onRedo={redo}
      onAddLine={addNewLine}
      onSplitSelected={() => {
        if (selectedVideoClipId) {
          handleSplitVideoClipAtTime(selectedVideoClipId, currentTime);
        } else {
          handleSplitLineAtTime(selectedLineId, currentTime);
        }
      }}
      onSplitLineAtTime={handleSplitLineAtTime}
      onSplitVideoClipAtTime={handleSplitVideoClipAtTime}
      onSelectVideoClip={setSelectedVideoClipId}
      onJoinSelected={() => {
        const next = joinWithNextLine(project.lines, selectedLineId);
        if (next.length < project.lines.length) {
          commitLines(next);
          onToast('Joined with next line');
        }
      }}
      onCopySelected={handleCopySelectedLine}
      onDeleteSelected={() => {
        if (selectedVideoClipId) {
          const currentClips = project.videoClips || [];
          if (currentClips.length <= 1) {
            onToast('Split video into clips first or remove video track to delete', 'error');
            return;
          }
          const remaining = deleteVideoClip(currentClips, duration, selectedVideoClipId);
          commitTimelineSnapshot(project.lines, remaining);
          setSelectedVideoClipId(remaining[0]?.id || null);
          onToast('Deleted selected video clip');
          return;
        }
        if (project.lines.length <= 1) return;
        const next = project.lines.filter((l) => l.id !== selectedLineId);
        commitLines(next);
        setSelectedLineId(next[0].id);
      }}
      onToggleSnap={() => setSnapEnabled((v) => !v)}
      onZoomChange={setTimelineZoom}
      onSeekTo={seekTo}
      onSelectLine={setSelectedLineId}
      onWordClick={(lineId, wordIdx, rect) => {
        setSelectedVideoClipId(null);
        setSelectedLineId(lineId);
        setSelectedWordKey(`${lineId}:${wordIdx}`);
        setPopoverState({ lineId, wordIdx, rect });
      }}
      onDropEffectOnTrack={(type, startSec) => handleAddEffectAtTime(type, startSec)}
      onDeleteEffect={handleDeleteEffect}
      onUpdateTrackPrefs={handleUpdateTrackPrefs}
      onAttachVideoFile={handleImportVideoFile}
      onAttachAudioFile={handleImportAudioFile}
      onRemoveVideoTrack={handleRemoveVideoTrack}
    />
  );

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
          <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Saved</span>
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
          {onOpenAiSettings && (
            <button
              type="button"
              data-testid="editor-ai-models-btn"
              onClick={() => {
                setPopoverState(null);
                onOpenAiSettings();
              }}
              title="Choose Gemini models per task"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200 transition"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#c8f53b]" />
              <span>AI Models</span>
            </button>
          )}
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
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition ${
                  activeToolTab === t.id
                    ? 'bg-[#f4f1df] text-black shadow'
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
          <aside className="hidden lg:flex flex-col w-80 shrink-0 border-r border-white/10 bg-[#121318] min-h-0 overflow-hidden">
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
                onPointerDown={() => setIsDraggingCaption(true)}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={() => setIsDraggingCaption(false)}
                onPointerLeave={() => setIsDraggingCaption(false)}
                title="Drag on video to reposition captions"
                className="rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.85)] border border-white/10 bg-black max-h-[38vh] lg:max-h-[calc(100vh-260px)] w-auto h-auto object-contain cursor-move"
              />
              <video
                ref={videoRef}
                className="w-px h-px opacity-0 pointer-events-none absolute -z-10"
                playsInline
                preload="auto"
              />
              <audio ref={audioRef} className="hidden" preload="auto" />
            </div>

            {audioUrl && !videoUrl && (
              <div
                data-testid="audio-only-add-video-banner"
                className="glass rounded-full px-3 py-1.5 border border-[#c8f53b]/35 flex items-center gap-2.5 absolute bottom-3 left-1/2 -translate-x-1/2 z-10 max-w-[92%] shadow-lg"
              >
                <AudioLines className="w-3.5 h-3.5 text-[#c8f53b] shrink-0" />
                <span className="text-[11px] text-zinc-200 truncate">
                  Audio track · Add background video
                </span>
                <label
                  data-testid="canvas-add-video-label"
                  className="cursor-pointer px-2.5 py-1 rounded-full bg-[#c8f53b] text-black text-[11px] font-bold hover:brightness-105 transition inline-flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add video</span>
                  <input
                    type="file"
                    accept="video/*"
                    data-testid="canvas-add-video-input"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImportVideoFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                {editorMode !== 'studio' && (
                  <button
                    type="button"
                    onClick={() => setEditorMode('studio')}
                    className="hidden lg:inline-flex px-2 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] text-zinc-200 transition shrink-0"
                  >
                    Timeline
                  </button>
                )}
              </div>
            )}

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

          {/* Transport Bar matching Studio layout */}
          <div className="shrink-0 border-t border-white/10 bg-[#0c0c0f] px-3 sm:px-5 py-2 flex flex-col gap-1.5">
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
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => seekTo(currentTime - 2)}
                  aria-label="Rewind 2 seconds"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"
                >
                  <Rewind className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => seekTo(currentTime + 2)}
                  aria-label="Forward 2 seconds"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"
                >
                  <FastForward className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono tabular-nums text-[11px] text-zinc-300 ml-1">
                  {formatTime(currentTime)} / {formatTime(duration)}
                </span>
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={() => seekTo(0)}
                  aria-label="Skip to start"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => stepWord(-1)}
                  aria-label="Previous word"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? 'Pause playback' : 'Play playback'}
                  className="w-9 h-9 rounded-full bg-[#e6dfa8] hover:bg-[#c8f53b] text-black flex items-center justify-center transition shadow"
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
                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => seekTo(duration)}
                  aria-label="Skip to end"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-2">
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
                  {effectiveAudioMuted ? (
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
                  }}
                  className="hidden sm:block w-20 h-1 bg-zinc-800 rounded-lg"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Desktop Right Project Files & Captions Panel */}
        {!focusMode && (
          <aside className="hidden lg:flex flex-col w-80 xl:w-96 shrink-0 border-l border-white/10 bg-[#121318] min-h-0 overflow-hidden">
            {renderRightFilesAndCaptions()}
          </aside>
        )}

        {/* Mobile Active Panel */}
        <div className="lg:hidden flex-1 min-h-0 bg-[#121318] border-t border-white/10 overflow-y-auto pb-16">
          {mobileTab === 'looks' && renderToolPanelContent('looks')}
          {mobileTab === 'captions' && renderRightFilesAndCaptions()}
          {mobileTab === 'tools' && (() => {
            const effectiveMobileToolTab: ToolTabId =
              activeToolTab === 'looks' || activeToolTab === 'surprise'
                ? 'typography'
                : activeToolTab;
            return (
              <div className="flex flex-col h-full">
                <div className="px-3 py-2 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'typography', label: 'Text' },
                      { id: 'colors', label: 'Colour' },
                      { id: 'glow', label: 'Highlight' },
                      { id: 'bg', label: 'Outline' },
                      { id: 'motion', label: 'Motion' },
                      { id: 'bigword', label: 'Big word' },
                      { id: 'position', label: 'Position' },
                      { id: 'layout', label: 'Lines' },
                      { id: 'videoeffects', label: 'Effects' },
                      { id: 'layers', label: 'Layers' },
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
                        effectiveMobileToolTab === t.id
                          ? 'bg-[#c8f53b] text-black'
                          : 'bg-white/5 text-zinc-300'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                {renderToolPanelContent(effectiveMobileToolTab)}
              </div>
            );
          })()}
          {mobileTab === 'timeline' && renderTimeline()}
        </div>
      </div>

      {/* Desktop Studio Bottom 7-Track Timeline */}
      {editorMode === 'studio' && (
        <div className="hidden lg:flex h-64 shrink-0 border-t border-white/10 bg-[#0a0a0c] flex-col">
          {renderTimeline()}
        </div>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile editor dock"
        className="lg:hidden fixed bottom-0 left-0 right-0 h-14 bg-[#0c0c0f]/95 backdrop-blur-lg border-t border-white/10 flex items-center justify-around px-2 z-40"
      >
        {(
          [
            { id: 'looks', icon: <Wand2 className="w-4 h-4" />, label: 'Styles' },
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
            const cleanWord = normalizeSinhalaText(newText).trim();
            if (!cleanWord) return;
            const next = project.lines.map((l) => {
              if (l.id !== popoverState.lineId) return l;
              return {
                ...l,
                words: l.words.map((w, idx) =>
                  idx === popoverState.wordIdx ? { ...w, text: cleanWord } : w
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
          onToggleBigWord={() => {
            const next = project.lines.map((l) => {
              if (l.id !== popoverState.lineId) return l;
              return {
                ...l,
                words: l.words.map((w, idx) => {
                  if (idx !== popoverState.wordIdx) return w;
                  const nextOn = !(w.emphasized ?? w.isBigWord);
                  return {
                    ...w,
                    isBigWord: nextOn,
                    emphasized: nextOn,
                    emphasisSource: 'manual' as const,
                    emphasisReason: nextOn ? 'manual' : undefined,
                  };
                }),
              };
            });
            commitLines(next);
            onToast('Updated word emphasis');
          }}
          onClose={() => setPopoverState(null)}
        />
      )}

      {/* Custom Caption Style Builder Modal */}
      {showStyleBuilder && (
        <CustomStyleBuilderModal
          initialSchema={builderSeedSchema}
          availableLooks={[...savedCustomLooks, ...CAPTION_LOOKS]}
          currentStyle={project.style}
          sampleWords={
            project.lines.find((l) => l.id === activeCaptionLineId)?.words ||
            project.lines[0]?.words
          }
          onLivePreview={handleLivePreviewBuilderSchema}
          onSaveAndApply={(schema) =>
            handleCommitCustomStyleSchema(schema, false)
          }
          onSaveAndExportJson={(schema) =>
            handleCommitCustomStyleSchema(schema, true)
          }
          onCancel={handleCancelStyleBuilder}
        />
      )}

      {/* Real-Time In-Editor Sinhala Mic Captions Modal */}
      {showMicModal && (
        <EditorMicModal
          aiSettings={aiSettings}
          currentTime={currentTime}
          onInsertLines={(newLines) => {
            const merged = mergeTranscriptLinesIntoProject(
              projectRef.current.lines,
              newLines,
              currentTime
            );
            commitLines(merged);
            setSelectedLineId(merged[merged.length - 1]?.id || selectedLineId);
            setShowMicModal(false);
            onToast(`Added ${newLines.length} live Sinhala caption line(s)`);
          }}
          onOpenFullLiveView={onOpenLive}
          onClose={() => setShowMicModal(false)}
        />
      )}

      {/* Export Modal */}
      {showExport && (
        <ExportModal
          project={project}
          duration={duration}
          canvasRef={canvasRef}
          videoRef={videoRef}
          audioRef={audioRef}
          hasVideoFile={Boolean(videoUrl)}
          hasAudioFile={Boolean(audioUrl)}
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
              <h2 className="text-lg font-bold">Studio Shortcuts &amp; Tips</h2>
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
                <strong className="text-[#c8f53b]">Scope edits:</strong> Switch between
                All, Caption, Selected, or Word inside any Studio styling panel.
              </li>
              <li>
                <strong className="text-[#c8f53b]">Auto edit &amp; Effects:</strong> Use
                Video effects to auto-place zoom moves and transitions, or drag them onto
                the Effects row of the timeline.
              </li>
              <li>
                <strong className="text-[#c8f53b]">Singlish &amp; Big word:</strong> Tap
                any word to convert Singlish, nudge timing, or promote it to a Big word.
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
