import type {
  ApplyScope,
  BigWordFrequency,
  CaptionLine,
  CaptionWord,
  LineLengthMode,
  PositionAnchor,
  Project,
  ProjectStyle,
  VideoEffect,
  VideoEffectType,
  WordsAppearMode,
} from '../types/capify';
import { DEFAULT_STYLE } from '../constants/looks';
import { resolveActiveWordIndexInLine } from './captions';

export interface VideoEffectDefinition {
  id: VideoEffectType;
  label: string;
  category: 'zoom' | 'transition';
  description: string;
  defaultDuration: number;
}

export const VIDEO_EFFECT_DEFS: VideoEffectDefinition[] = [
  {
    id: 'slow-zoom-in',
    label: 'Slow zoom in',
    category: 'zoom',
    description: 'Creeps closer, then cuts back',
    defaultDuration: 2.8,
  },
  {
    id: 'slow-zoom-out',
    label: 'Slow zoom out',
    category: 'zoom',
    description: 'Starts close, eases back out',
    defaultDuration: 2.8,
  },
  {
    id: 'zoom-in-out',
    label: 'Zoom in and out',
    category: 'zoom',
    description: 'In, hold, then back out',
    defaultDuration: 2.6,
  },
  {
    id: 'punch-in',
    label: 'Punch in',
    category: 'zoom',
    description: 'Snaps closer on a word',
    defaultDuration: 1.1,
  },
  {
    id: 'punch-out',
    label: 'Punch out',
    category: 'zoom',
    description: 'Starts close, snaps back out',
    defaultDuration: 1.1,
  },
  {
    id: 'slow-pan',
    label: 'Slow pan',
    category: 'zoom',
    description: 'Drifts gently across',
    defaultDuration: 3.0,
  },
  {
    id: 'white-flash',
    label: 'White flash',
    category: 'transition',
    description: 'A bright camera flash',
    defaultDuration: 0.55,
  },
  {
    id: 'fade-black',
    label: 'Fade through black',
    category: 'transition',
    description: 'Dips to black and back',
    defaultDuration: 0.75,
  },
  {
    id: 'zoom-blur',
    label: 'Zoom blur',
    category: 'transition',
    description: 'A blurred punch that lands sharp',
    defaultDuration: 0.65,
  },
  {
    id: 'whip-pan',
    label: 'Whip pan',
    category: 'transition',
    description: 'A fast blurred swipe',
    defaultDuration: 0.5,
  },
  {
    id: 'shake',
    label: 'Shake',
    category: 'transition',
    description: 'A quick camera shake',
    defaultDuration: 0.6,
  },
  {
    id: 'glitch',
    label: 'Glitch',
    category: 'transition',
    description: 'Broken-signal jumps',
    defaultDuration: 0.55,
  },
];

export const ALL_VIDEO_EFFECT_TYPES: VideoEffectType[] = VIDEO_EFFECT_DEFS.map(
  (d) => d.id
);

export function getVideoEffectDef(type: VideoEffectType): VideoEffectDefinition {
  return (
    VIDEO_EFFECT_DEFS.find((d) => d.id === type) ?? VIDEO_EFFECT_DEFS[0]
  );
}

export function resolveEffectiveStyle(
  project: Project,
  lineId?: string,
  wordIdx?: number
): ProjectStyle {
  const base: ProjectStyle = { ...DEFAULT_STYLE, ...project.style };
  const lineOver = lineId && project.lineOverrides?.[lineId];
  const wordKey =
    lineId !== undefined && wordIdx !== undefined
      ? `${lineId}:${wordIdx}`
      : '';
  const wordOver = wordKey && project.wordOverrides?.[wordKey];
  return {
    ...base,
    ...(lineOver || {}),
    ...(wordOver || {}),
  };
}

export function applyScopedStylePatch(
  project: Project,
  scope: ApplyScope,
  patch: Partial<ProjectStyle>,
  ctx: {
    activeLineId?: string;
    selectedLineIds?: string[];
    selectedWordKey?: string | null;
  }
): Project {
  if (scope === 'all') {
    const patchKeys = Object.keys(patch) as (keyof ProjectStyle)[];
    const stripPatchedKeys = <T extends Record<string, Partial<ProjectStyle>> | undefined>(
      overrides: T
    ): Record<string, Partial<ProjectStyle>> | undefined => {
      if (!overrides) return overrides;
      const next: Record<string, Partial<ProjectStyle>> = {};
      for (const [id, ov] of Object.entries(overrides)) {
        if (!ov) continue;
        const copy: Partial<ProjectStyle> = { ...ov };
        for (const k of patchKeys) {
          delete copy[k];
        }
        if (Object.keys(copy).length > 0) {
          next[id] = copy;
        }
      }
      return next;
    };

    return {
      ...project,
      style: { ...DEFAULT_STYLE, ...project.style, ...patch },
      lineOverrides: stripPatchedKeys(project.lineOverrides),
      wordOverrides: stripPatchedKeys(project.wordOverrides),
    };
  }

  if (scope === 'caption') {
    const targetId = ctx.activeLineId || project.lines[0]?.id;
    if (!targetId) return project;
    const prev = project.lineOverrides || {};
    return {
      ...project,
      lineOverrides: {
        ...prev,
        [targetId]: { ...(prev[targetId] || {}), ...patch },
      },
    };
  }

  if (scope === 'selected') {
    const ids =
      ctx.selectedLineIds && ctx.selectedLineIds.length > 0
        ? ctx.selectedLineIds
        : ctx.activeLineId
          ? [ctx.activeLineId]
          : [];
    if (!ids.length) return project;
    const nextOverrides = { ...(project.lineOverrides || {}) };
    ids.forEach((id) => {
      nextOverrides[id] = { ...(nextOverrides[id] || {}), ...patch };
    });
    return {
      ...project,
      lineOverrides: nextOverrides,
    };
  }

  // scope === 'word'
  if (ctx.selectedWordKey) {
    const prev = project.wordOverrides || {};
    return {
      ...project,
      wordOverrides: {
        ...prev,
        [ctx.selectedWordKey]: { ...(prev[ctx.selectedWordKey] || {}), ...patch },
      },
    };
  }

  return project;
}

export function generateAutoEditEffects(
  lines: CaptionLine[],
  duration: number,
  enabledTypes: VideoEffectType[],
  density: 'light' | 'medium' | 'lots',
  existingEffects: VideoEffect[] = []
): VideoEffect[] {
  const manualEffects = existingEffects.filter((e) => !e.autoGenerated);
  if (!enabledTypes.length || !lines.length) {
    return manualEffects;
  }

  const allowed = new Set<VideoEffectType>(enabledTypes);
  const zoomPool = enabledTypes.filter(
    (t) => getVideoEffectDef(t).category === 'zoom'
  );
  const transitionPool = enabledTypes.filter(
    (t) => getVideoEffectDef(t).category === 'transition'
  );

  const maxAuto =
    density === 'light'
      ? Math.max(2, Math.ceil(lines.length * 0.35))
      : density === 'medium'
        ? Math.max(4, Math.ceil(lines.length * 0.65))
        : Math.max(6, lines.length + 2);

  const candidates: VideoEffect[] = [];
  const occupies = (s: number, e: number) =>
    manualEffects.some((m) => s < m.end && e > m.start) ||
    candidates.some((c) => s < c.end && e > c.start);

  lines.forEach((line, idx) => {
    if (!line.words.length) return;
    const start = line.words[0].start;
    const end = line.words[line.words.length - 1].end;
    const lineDur = Math.max(0.4, end - start);

    // 1. Pauses between lines -> transitions
    if (idx > 0 && transitionPool.length > 0) {
      const prevEnd = lines[idx - 1].words.slice(-1)[0]?.end ?? start;
      const gap = start - prevEnd;
      if (gap >= 0.25) {
        const picked = transitionPool[idx % transitionPool.length];
        const def = getVideoEffectDef(picked);
        const effStart = Number(Math.max(0, start - def.defaultDuration * 0.45).toFixed(2));
        const effEnd = Number(Math.min(duration, effStart + def.defaultDuration).toFixed(2));
        if (!occupies(effStart, effEnd)) {
          candidates.push({
            id: `fx_auto_gap_${idx}_${picked}`,
            type: picked,
            start: effStart,
            end: effEnd,
            autoGenerated: true,
          });
        }
      }
    }

    // 2. Punchy words (short emphasis / exclamation / Latin keyword) -> punch-in / punch-out / shake / flash
    const punchWord = line.words.find(
      (w) => /[!?.]$/.test(w.text) || /^[A-Za-z0-9]{3,}$/.test(w.text)
    );
    if (punchWord) {
      const punchOptions: VideoEffectType[] = (
        ['punch-in', 'punch-out', 'zoom-blur', 'shake', 'white-flash'] as VideoEffectType[]
      ).filter((t) => allowed.has(t));
      if (punchOptions.length > 0) {
        const picked = punchOptions[idx % punchOptions.length];
        const def = getVideoEffectDef(picked);
        const effStart = Number(Math.max(0, punchWord.start).toFixed(2));
        const effEnd = Number(
          Math.min(duration, effStart + Math.min(def.defaultDuration, lineDur)).toFixed(2)
        );
        if (effEnd - effStart >= 0.3 && !occupies(effStart, effEnd)) {
          candidates.push({
            id: `fx_auto_punch_${idx}_${picked}`,
            type: picked,
            start: effStart,
            end: effEnd,
            autoGenerated: true,
          });
        }
      }
    }

    // 3. Long lines -> smooth zoom / pan
    if ((line.words.length >= 4 || lineDur >= 1.8) && zoomPool.length > 0) {
      const picked = zoomPool[idx % zoomPool.length];
      const effStart = Number(start.toFixed(2));
      const effEnd = Number(Math.min(duration, end).toFixed(2));
      if (effEnd - effStart >= 0.8 && !occupies(effStart, effEnd)) {
        candidates.push({
          id: `fx_auto_long_${idx}_${picked}`,
          type: picked,
          start: effStart,
          end: effEnd,
          autoGenerated: true,
        });
      }
    }
  });

  const selected = candidates.slice(0, maxAuto);
  return [...manualEffects, ...selected].sort((a, b) => a.start - b.start);
}

export interface VideoFrameTransform {
  scale: number;
  translateXFrac: number;
  translateYFrac: number;
  flashAlpha: number;
  blackAlpha: number;
  blurPx: number;
  glitchOffsetPx: number;
}

export function computeVideoEffectTransform(
  effects: VideoEffect[] | undefined,
  time: number
): VideoFrameTransform {
  const result: VideoFrameTransform = {
    scale: 1,
    translateXFrac: 0,
    translateYFrac: 0,
    flashAlpha: 0,
    blackAlpha: 0,
    blurPx: 0,
    glitchOffsetPx: 0,
  };
  if (!effects || !effects.length) return result;

  for (const fx of effects) {
    if (time < fx.start || time > fx.end) continue;
    const dur = Math.max(0.05, fx.end - fx.start);
    const p = Math.max(0, Math.min(1, (time - fx.start) / dur));
    const tri = 1 - Math.abs(p * 2 - 1); // 0 -> 1 -> 0
    const easeInOut = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;

    switch (fx.type) {
      case 'slow-zoom-in':
        result.scale *= 1 + 0.14 * easeInOut;
        break;
      case 'slow-zoom-out':
        result.scale *= 1.15 - 0.15 * easeInOut;
        break;
      case 'zoom-in-out':
        result.scale *= 1 + 0.16 * Math.sin(p * Math.PI);
        break;
      case 'punch-in': {
        const snap = p < 0.18 ? p / 0.18 : 1;
        result.scale *= 1 + 0.18 * snap;
        break;
      }
      case 'punch-out': {
        const snap = p < 0.2 ? 1 - p / 0.2 : 0;
        result.scale *= 1 + 0.18 * snap;
        break;
      }
      case 'slow-pan':
        result.scale *= 1.1;
        result.translateXFrac += (easeInOut - 0.5) * 0.08;
        break;
      case 'white-flash':
        result.flashAlpha = Math.max(result.flashAlpha, tri * 0.85);
        break;
      case 'fade-black':
        result.blackAlpha = Math.max(result.blackAlpha, tri * 0.92);
        break;
      case 'zoom-blur':
        result.scale *= 1 + 0.16 * (1 - p);
        result.blurPx = Math.max(result.blurPx, (1 - p) * 6);
        break;
      case 'whip-pan':
        result.scale *= 1.12;
        result.translateXFrac += Math.sin(p * Math.PI) * 0.14;
        result.blurPx = Math.max(result.blurPx, tri * 5);
        break;
      case 'shake':
        result.scale *= 1.06;
        result.translateXFrac += Math.sin(time * 52) * 0.018 * (1 - p * 0.5);
        result.translateYFrac += Math.cos(time * 47) * 0.015 * (1 - p * 0.5);
        break;
      case 'glitch':
        result.glitchOffsetPx = Math.round(Math.sin(time * 75) * 9);
        result.translateXFrac += (Math.sin(time * 80) > 0.4 ? 0.015 : -0.012);
        break;
    }
  }
  return result;
}

const FILLER_TOKENS = new Set([
  'um',
  'uh',
  'umm',
  'uhh',
  'ah',
  'er',
  'erm',
  'hmm',
  'basically',
  'actually',
  'ඉතින්',
  'මේ',
  'අර',
  'හරිද',
  'නේද',
]);

export function removeFillerWordsFromLines(
  lines: CaptionLine[],
  applyTo: 'all' | 'selected',
  selectedLineId?: string
): CaptionLine[] {
  return lines.map((line) => {
    if (applyTo === 'selected' && line.id !== selectedLineId) {
      return line;
    }
    const filtered = line.words.filter((w) => {
      const normalized = w.text.replace(/[.,!?'"…]+$/g, '').toLowerCase();
      return !FILLER_TOKENS.has(normalized);
    });
    if (filtered.length === 0) return line;
    return { ...line, words: filtered };
  });
}

export function reflowCaptionLines(
  lines: CaptionLine[],
  mode: LineLengthMode,
  exactWordsPerLine: number | 'auto',
  applyTo: 'all' | 'selected',
  selectedLineId?: string
): CaptionLine[] {
  const maxWords =
    exactWordsPerLine !== 'auto'
      ? Math.max(1, Math.min(6, exactWordsPerLine))
      : mode === 'tight'
        ? 2
        : mode === 'balanced'
          ? 4
          : 6;

  if (applyTo === 'selected' && selectedLineId) {
    const out: CaptionLine[] = [];
    for (const line of lines) {
      if (line.id !== selectedLineId || line.words.length <= maxWords) {
        out.push(line);
        continue;
      }
      for (let i = 0; i < line.words.length; i += maxWords) {
        out.push({
          id: i === 0 ? line.id : `${line.id}_rf_${i}`,
          behindPerson: line.behindPerson,
          muted: line.muted,
          words: line.words.slice(i, i + maxWords),
        });
      }
    }
    return out;
  }

  const allWords = lines.flatMap((l) => l.words);
  if (!allWords.length) return lines;

  const out: CaptionLine[] = [];
  let cursor = 0;
  while (cursor < allWords.length) {
    const chunk = allWords.slice(cursor, cursor + maxWords);
    const prevLine = lines[out.length];
    out.push({
      id: prevLine?.id || `l_rf_${out.length + 1}_${Date.now()}`,
      behindPerson: prevLine?.behindPerson ?? false,
      muted: prevLine?.muted ?? false,
      words: chunk,
    });
    cursor += maxWords;
  }
  return out;
}

export function shiftSingleLineTiming(
  lines: CaptionLine[],
  lineId: string,
  deltaSec: number
): CaptionLine[] {
  return lines.map((line) => {
    if (line.id !== lineId || !line.words.length) return line;
    const minStart = line.words[0].start;
    const effectiveDelta = minStart + deltaSec < 0 ? -minStart : deltaSec;
    return {
      ...line,
      words: line.words.map((w) => ({
        ...w,
        start: Number(Math.max(0, w.start + effectiveDelta).toFixed(2)),
        end: Number(Math.max(0.1, w.end + effectiveDelta).toFixed(2)),
      })),
    };
  });
}

export function chunkLineWordsForMotion(
  words: CaptionWord[],
  time: number,
  mode: WordsAppearMode,
  exactWordsPerChunk?: number | 'auto'
): CaptionWord[] {
  if (!words.length) return words;
  const hasExplicitChunk =
    mode === 'whole' &&
    typeof exactWordsPerChunk === 'number' &&
    exactWordsPerChunk >= 1 &&
    exactWordsPerChunk <= 8;

  if (mode === 'whole' && (!hasExplicitChunk || words.length <= (exactWordsPerChunk as number))) {
    return words;
  }

  let activeIdx = resolveActiveWordIndexInLine(words, time);
  if (activeIdx < 0) {
    if (time < words[0].start) activeIdx = 0;
    else {
      const passed = words.filter((w) => time >= w.start).length;
      activeIdx = Math.max(0, Math.min(words.length - 1, passed - 1));
    }
  }

  if (mode === 'buildup') {
    return words.slice(0, activeIdx + 1);
  }

  const groupSize = hasExplicitChunk
    ? (exactWordsPerChunk as number)
    : mode === 'one'
      ? 1
      : mode === 'two'
        ? 2
        : 3;
  const groupStart = Math.floor(activeIdx / groupSize) * groupSize;
  return words.slice(groupStart, groupStart + groupSize);
}

export function resolveBigWordIndex(
  line: CaptionLine,
  lineIdx: number,
  frequency: BigWordFrequency
): number {
  if (!line.words.length) return -1;
  const explicitIdx = line.words.findIndex((w) => w.isBigWord);
  if (explicitIdx >= 0) return explicitIdx;

  if (line.words.length < 3) return -1;
  if (frequency === 'few' && lineIdx % 3 !== 1) return -1;
  if (frequency === 'some' && lineIdx % 2 !== 1) return -1;

  // Pick longest meaningful word in line
  let bestIdx = 0;
  let bestScore = -1;
  line.words.forEach((w, i) => {
    const clean = w.text.replace(/[.,!?'"…]+$/g, '');
    const score = clean.length + (/[!]$/.test(w.text) ? 4 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  });
  return bestIdx;
}

export function anchorToCoordinates(anchor: PositionAnchor): {
  horizontalPos: number;
  verticalPos: number;
} {
  const horiz = anchor.endsWith('left') ? 22 : anchor.endsWith('right') ? 78 : 50;
  const vert = anchor.startsWith('top')
    ? 20
    : anchor.startsWith('middle')
      ? 50
      : 74;
  return { horizontalPos: horiz, verticalPos: vert };
}
