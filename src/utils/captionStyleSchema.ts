import type { CSSProperties } from 'react';
import { DEFAULT_STYLE } from '../constants/looks';
import type {
  CaptionLook,
  CaptionStyleSchema,
  FontWeightOption,
  ProjectStyle,
  StyleAnimationType,
  TextCaseMode,
} from '../types/capify';

export const CUSTOM_STYLES_STORAGE_KEY = 'capify_custom_styles_v1';

export const SINHALA_FONT_OPTIONS = [
  'Noto Sans Sinhala',
  'Abhaya Libre',
  'Gemunu Libre',
  'Yaldevi',
  'Noto Serif Sinhala',
] as const;

export const LATIN_FONT_OPTIONS = [
  'Montserrat',
  'Inter',
  'Poppins',
  'Plus Jakarta Sans',
  'DM Sans',
  'JetBrains Mono',
] as const;

export const ALL_CAPTION_FONT_OPTIONS = [
  ...SINHALA_FONT_OPTIONS,
  ...LATIN_FONT_OPTIONS,
] as const;

const SINHALA_CHAR_RE = /[\u0D80-\u0DFF]/;

export function applyTextCasing(
  text: string,
  textCase: TextCaseMode = 'normal'
): string {
  if (!text || textCase === 'normal') return text;
  if (textCase === 'uppercase') return text.toUpperCase();
  if (textCase === 'lowercase') return text.toLowerCase();
  if (textCase === 'capitalize') {
    return text
      .split(/(\s+)/)
      .map((part) => {
        if (!part.trim()) return part;
        return part.replace(/([a-zA-Z\u00C0-\u024F])/, (m) => m.toUpperCase());
      })
      .join('');
  }
  return text;
}

export function normalizeWeightNumber(
  weight: number | FontWeightOption | undefined
): number {
  if (typeof weight === 'number' && Number.isFinite(weight)) {
    return Math.max(300, Math.min(900, Math.round(weight / 100) * 100));
  }
  if (weight === 'heavy') return 900;
  if (weight === 'medium') return 600;
  return 800;
}

export function mapWeightNumberToOption(weight: number): FontWeightOption {
  if (weight >= 850) return 'heavy';
  if (weight <= 650) return 'medium';
  return 'bold';
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function asNumber(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return clamp(val, min, max);
  }
  return fallback;
}

function asString(val: unknown, fallback: string): string {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : fallback;
}

function hexOrColorToRgba(color: string, opacityFrac: number): string {
  const alpha = clamp(opacityFrac, 0, 1);
  const c = (color || '#000000').trim();
  if (!c.startsWith('#')) return c;
  const raw = c.slice(1);
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : raw.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
}

export function buildDefaultStyleSchema(name = 'My Custom Style'): CaptionStyleSchema {
  return {
    id: `custom_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    name,
    category: 'Custom',
    textCase: 'normal',
    typography: {
      fontFamily: 'Noto Sans Sinhala',
      latinFontFamily: 'Montserrat',
      fontWeight: 800,
      fontSize: 34,
      fontSizePercent: 100,
      lineHeight: 1.35,
      letterSpacing: 0,
    },
    colors: {
      text: '#ffffff',
      active: '#c8f53b',
      emphasis: '#c8f53b',
      glow: '#c8f53b',
      outline: '#000000',
      outlineWidth: 4,
      shadow: {
        x: 0,
        y: 3,
        blur: 10,
        color: '#000000',
        opacity: 88,
      },
      backgroundPill: {
        enabled: false,
        color: '#7c3aed',
        paddingX: 10,
        paddingY: 6,
        borderRadius: 12,
        opacity: 100,
      },
    },
    layout: {
      positionX: 50,
      positionY: 72,
      maxWidthPercent: 84,
      wordsPerChunk: 4,
      rotateDeg: 0,
      opacity: 100,
    },
    animation: {
      type: 'pop-scale',
      activeWordScale: 1.08,
    },
  };
}

export function projectStyleToCaptionStyleSchema(
  style: ProjectStyle,
  meta?: {
    id?: string;
    name?: string;
    category?: string;
    anim?: CaptionLook['anim'];
  }
): CaptionStyleSchema {
  const merged: ProjectStyle = { ...DEFAULT_STYLE, ...style };
  const weightNum = normalizeWeightNumber(
    merged.numericFontWeight ?? merged.fontWeight
  );

  let animType: StyleAnimationType = merged.styleAnimation || 'pop-scale';
  if (!merged.styleAnimation) {
    if (merged.comesIn === 'none') animType = 'none';
    else if (merged.comesIn === 'word-rise' || meta?.anim === 'rise') animType = 'rise';
    else if (merged.comesIn === 'slide-up' || merged.comesIn === 'slide-down') {
      animType = merged.comesIn === 'slide-up' ? 'fade-up' : 'slide';
    } else if (merged.comesIn === 'slam' || meta?.anim === 'slam') animType = 'slam';
    else if (meta?.anim === 'glow' || merged.highlightMode === 'glow') animType = 'glow';
    else animType = 'pop-scale';
  }

  const wordsPerChunk =
    merged.wordsAppear === 'one'
      ? 1
      : merged.wordsAppear === 'two'
        ? 2
        : merged.wordsAppear === 'three'
          ? 3
          : typeof merged.exactWordsPerLine === 'number'
            ? merged.exactWordsPerLine
            : 4;

  return {
    id: meta?.id,
    name: meta?.name || 'Custom Style',
    category: meta?.category || 'Custom',
    textCase: merged.textCase || 'normal',
    typography: {
      fontFamily: merged.fontFamily || 'Noto Sans Sinhala',
      latinFontFamily: merged.latinFontFamily || 'Montserrat',
      fontWeight: weightNum,
      fontSize: merged.fontSize || 34,
      fontSizePercent: merged.fontSizePercent ?? 100,
      lineHeight: merged.lineHeight ?? 1.35,
      letterSpacing: merged.letterSpacing ?? 0,
    },
    colors: {
      text: merged.textColor || '#ffffff',
      active: merged.activeColor || '#c8f53b',
      emphasis: merged.bigWordColor || merged.activeColor || '#c8f53b',
      glow: merged.glowColor || merged.activeColor || '#c8f53b',
      outline: merged.outlineColor || '#000000',
      outlineWidth: merged.strokeWidth ?? 4,
      shadow: {
        x: merged.shadowOffsetX ?? 0,
        y: merged.shadowOffsetY ?? 3,
        blur:
          merged.shadowBlur ??
          Math.round(((merged.shadowSoftness ?? 100) / 100) * 14),
        color: merged.shadowColor || '#000000',
        opacity: merged.shadowOpacity ?? 88,
      },
      backgroundPill: {
        enabled: Boolean(merged.bgEnabled),
        color:
          merged.bgColor && merged.bgColor !== 'rgba(0,0,0,0)'
            ? merged.bgColor
            : '#7c3aed',
        paddingX: merged.bgPaddingX ?? 10,
        paddingY: merged.bgPaddingY ?? 6,
        borderRadius: merged.bgRadius ?? 12,
        opacity: merged.bgOpacity ?? 100,
      },
    },
    layout: {
      positionX: merged.horizontalPos ?? 50,
      positionY: merged.verticalPos ?? 70,
      maxWidthPercent: merged.maxWidthPercent ?? 84,
      wordsPerChunk,
      rotateDeg: merged.rotateDeg ?? 0,
      opacity: merged.opacity ?? 100,
    },
    animation: {
      type: animType,
      activeWordScale:
        merged.activeWordScale ??
        (animType === 'slam' ? 1.14 : animType === 'pop-scale' ? 1.08 : 1.0),
    },
  };
}

export function applyCaptionStyleToProjectStyle(
  schema: CaptionStyleSchema,
  baseStyle?: Partial<ProjectStyle>
): ProjectStyle {
  const base: ProjectStyle = { ...DEFAULT_STYLE, ...(baseStyle || {}) };
  const weightNum = normalizeWeightNumber(schema.typography?.fontWeight);
  const pill = schema.colors?.backgroundPill;
  const shadow = schema.colors?.shadow;
  const animType = schema.animation?.type || 'pop-scale';
  const wordsPerChunk = clamp(
    Math.round(schema.layout?.wordsPerChunk ?? 4),
    1,
    8
  );

  const wordsAppear: ProjectStyle['wordsAppear'] =
    wordsPerChunk === 1
      ? 'one'
      : wordsPerChunk === 2
        ? 'two'
        : wordsPerChunk === 3
          ? 'three'
          : 'whole';

  const comesIn: ProjectStyle['comesIn'] =
    animType === 'none'
      ? 'none'
      : animType === 'pop-scale'
        ? 'pop'
        : animType === 'fade-up'
          ? 'slide-up'
          : animType === 'rise'
            ? 'word-rise'
            : animType === 'slam'
              ? 'slam'
              : animType === 'slide'
                ? 'slide-up'
                : 'fade';

  const glowColor =
    schema.colors?.glow || schema.colors?.emphasis || schema.colors?.active || '#c8f53b';
  const outlineW = asNumber(schema.colors?.outlineWidth, 4, 0, 14);
  const shadowBlur = asNumber(shadow?.blur, 10, 0, 40);

  return {
    ...base,
    fontFamily: asString(schema.typography?.fontFamily, 'Noto Sans Sinhala'),
    latinFontFamily: asString(
      schema.typography?.latinFontFamily,
      asString(schema.typography?.fontFamily, 'Montserrat')
    ),
    fontSize: asNumber(schema.typography?.fontSize, 34, 16, 72),
    fontSizePercent: asNumber(schema.typography?.fontSizePercent, 100, 50, 200),
    lineHeight: asNumber(schema.typography?.lineHeight, 1.35, 0.9, 2.2),
    letterSpacing: asNumber(schema.typography?.letterSpacing, 0, -4, 14),
    fontWeight: mapWeightNumberToOption(weightNum),
    numericFontWeight: weightNum,
    textCase: schema.textCase || 'normal',
    horizontalPos: asNumber(schema.layout?.positionX, 50, 10, 90),
    verticalPos: asNumber(schema.layout?.positionY, 72, 10, 92),
    maxWidthPercent: asNumber(schema.layout?.maxWidthPercent, 84, 35, 98),
    rotateDeg: asNumber(schema.layout?.rotateDeg, 0, -25, 25),
    opacity: asNumber(schema.layout?.opacity, 100, 20, 100),
    textColor: asString(schema.colors?.text, '#ffffff'),
    textColorMode: 'solid',
    activeColor: asString(schema.colors?.active, '#c8f53b'),
    bigWordColor: asString(
      schema.colors?.emphasis,
      asString(schema.colors?.active, '#c8f53b')
    ),
    bigWordColorMode: 'colour',
    glowColor,
    highlightMode:
      animType === 'glow'
        ? 'glow'
        : pill?.enabled
          ? 'fill'
          : 'colour',
    bgEnabled: Boolean(pill?.enabled),
    bgColor: asString(pill?.color, '#7c3aed'),
    bgPaddingX: asNumber(pill?.paddingX, 10, 0, 36),
    bgPaddingY: asNumber(pill?.paddingY, 6, 0, 28),
    bgRadius: asNumber(pill?.borderRadius, 12, 0, 40),
    bgOpacity: asNumber(pill?.opacity, 100, 0, 100),
    glowEnabled: Boolean(schema.colors?.glow) || animType === 'glow',
    glowIntensity: animType === 'glow' ? 28 : 18,
    strokeWidth: outlineW,
    outlineColor: asString(schema.colors?.outline, '#000000'),
    shadowMode: animType === 'glow' ? 'glow' : 'drop',
    shadowColor: asString(shadow?.color, '#000000'),
    shadowOffsetX: asNumber(shadow?.x, 0, -24, 24),
    shadowOffsetY: asNumber(shadow?.y, 3, -24, 24),
    shadowBlur,
    shadowSoftness: clamp(Math.round((shadowBlur / 18) * 100), 0, 100),
    shadowOpacity: asNumber(shadow?.opacity, 88, 0, 100),
    wordsAppear,
    exactWordsPerLine: wordsPerChunk,
    comesIn,
    styleAnimation: animType,
    activeWordScale: asNumber(schema.animation?.activeWordScale, 1.08, 1, 1.6),
    wordTiming: true,
  };
}

export function captionStyleSchemaToLook(schema: CaptionStyleSchema): CaptionLook {
  const animMap: Record<StyleAnimationType, CaptionLook['anim']> = {
    none: 'pop',
    'pop-scale': 'pop',
    'fade-up': 'rise',
    rise: 'rise',
    slam: 'slam',
    slide: 'slide',
    glow: 'glow',
  };
  const pill = schema.colors.backgroundPill;
  const stroke =
    (schema.colors.outlineWidth ?? 0) > 0
      ? schema.colors.outline || '#000000'
      : 'none';
  return {
    id:
      schema.id ||
      `custom_${schema.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()}`,
    name: schema.name,
    category: schema.category || 'Custom',
    text: schema.colors.text || '#ffffff',
    active: schema.colors.active || '#c8f53b',
    bg: pill?.enabled ? pill.color : 'rgba(0,0,0,0)',
    pill: Boolean(pill?.enabled),
    stroke,
    glow: schema.colors.glow || schema.colors.active || '#c8f53b',
    anim: animMap[schema.animation.type] || 'pop',
    tilt: schema.layout.rotateDeg ?? 0,
    isCustom: true,
    customStyle: {
      ...schema,
      id:
        schema.id ||
        `custom_${schema.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()}`,
    },
  };
}

const VALID_TEXT_CASES = new Set<TextCaseMode>([
  'normal',
  'uppercase',
  'lowercase',
  'capitalize',
]);

const VALID_ANIM_TYPES = new Set<StyleAnimationType>([
  'none',
  'pop-scale',
  'fade-up',
  'rise',
  'slam',
  'slide',
  'glow',
]);

function normalizeSingleRawStyle(
  raw: unknown,
  fallbackName?: string,
  indexHint = 0
): { ok: true; schema: CaptionStyleSchema } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      error: `Style #${indexHint + 1} must be a JSON object.`,
    };
  }
  const obj = raw as Record<string, unknown>;

  const hasName = typeof obj.name === 'string' && obj.name.trim().length > 0;
  const finalName = hasName
    ? (obj.name as string).trim()
    : fallbackName && fallbackName.trim().length > 0
      ? fallbackName.trim()
      : '';

  if (!finalName) {
    return {
      ok: false,
      error: `Style #${indexHint + 1} is missing required key "name".`,
    };
  }

  const hasRecognizedSection =
    (obj.typography && typeof obj.typography === 'object') ||
    (obj.colors && typeof obj.colors === 'object') ||
    (obj.layout && typeof obj.layout === 'object') ||
    (obj.animation && typeof obj.animation === 'object') ||
    typeof obj.fontFamily === 'string' ||
    typeof obj.textColor === 'string' ||
    typeof obj.activeColor === 'string' ||
    typeof obj.text === 'string' ||
    typeof obj.active === 'string' ||
    typeof obj.fontSize === 'number';

  if (!hasRecognizedSection) {
    return {
      ok: false,
      error: `Style "${finalName}" is missing style properties (expected "typography", "colors", "layout", or "animation").`,
    };
  }

  const defaults = buildDefaultStyleSchema(finalName);
  const typo =
    obj.typography && typeof obj.typography === 'object'
      ? (obj.typography as Record<string, unknown>)
      : obj;
  const cols =
    obj.colors && typeof obj.colors === 'object'
      ? (obj.colors as Record<string, unknown>)
      : obj;
  const lay =
    obj.layout && typeof obj.layout === 'object'
      ? (obj.layout as Record<string, unknown>)
      : obj;
  const animObj =
    obj.animation && typeof obj.animation === 'object'
      ? (obj.animation as Record<string, unknown>)
      : null;

  const rawCase =
    typeof obj.textCase === 'string'
      ? (obj.textCase.toLowerCase() as TextCaseMode)
      : 'normal';
  const textCase: TextCaseMode = VALID_TEXT_CASES.has(rawCase)
    ? rawCase
    : 'normal';

  const rawShadow =
    cols.shadow && typeof cols.shadow === 'object'
      ? (cols.shadow as Record<string, unknown>)
      : null;
  const rawPill =
    cols.backgroundPill && typeof cols.backgroundPill === 'object'
      ? (cols.backgroundPill as Record<string, unknown>)
      : cols.pill && typeof cols.pill === 'object'
        ? (cols.pill as Record<string, unknown>)
        : null;

  const rawAnimType = animObj
    ? (String(animObj.type || 'pop-scale').toLowerCase() as StyleAnimationType)
    : typeof obj.anim === 'string'
      ? obj.anim === 'pop'
        ? 'pop-scale'
        : obj.anim === 'rise'
          ? 'rise'
          : obj.anim === 'slam'
            ? 'slam'
            : obj.anim === 'slide'
              ? 'slide'
              : obj.anim === 'glow'
                ? 'glow'
                : 'pop-scale'
      : defaults.animation.type;

  const animType: StyleAnimationType = VALID_ANIM_TYPES.has(rawAnimType)
    ? rawAnimType
    : 'pop-scale';

  const pillEnabled = rawPill
    ? rawPill.enabled !== false
    : typeof obj.pill === 'boolean'
      ? obj.pill
      : typeof cols.bgEnabled === 'boolean'
        ? cols.bgEnabled
        : defaults.colors.backgroundPill!.enabled;

  const pillColor = rawPill
    ? asString(rawPill.color, defaults.colors.backgroundPill!.color)
    : asString(cols.bg ?? cols.bgColor, defaults.colors.backgroundPill!.color);

  const schema: CaptionStyleSchema = {
    id:
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `custom_${finalName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()}_${indexHint}`,
    name: finalName,
    category: asString(obj.category, 'Custom'),
    textCase,
    typography: {
      fontFamily: asString(typo.fontFamily, defaults.typography.fontFamily),
      latinFontFamily: asString(
        typo.latinFontFamily,
        asString(typo.fontFamily, defaults.typography.latinFontFamily!)
      ),
      fontWeight: normalizeWeightNumber(
        (typo.fontWeight as number | FontWeightOption) ??
          defaults.typography.fontWeight
      ),
      fontSize: asNumber(typo.fontSize, defaults.typography.fontSize, 16, 72),
      fontSizePercent: asNumber(
        typo.fontSizePercent,
        defaults.typography.fontSizePercent ?? 100,
        50,
        200
      ),
      lineHeight: asNumber(
        typo.lineHeight,
        defaults.typography.lineHeight,
        0.9,
        2.2
      ),
      letterSpacing: asNumber(
        typo.letterSpacing,
        defaults.typography.letterSpacing,
        -4,
        14
      ),
    },
    colors: {
      text: asString(
        cols.text ?? cols.textColor,
        defaults.colors.text
      ),
      active: asString(
        cols.active ?? cols.activeColor,
        defaults.colors.active
      ),
      emphasis: asString(
        cols.emphasis ?? cols.bigWordColor ?? cols.active ?? cols.activeColor,
        defaults.colors.emphasis!
      ),
      glow: asString(
        cols.glow ?? cols.glowColor ?? cols.active ?? cols.activeColor,
        defaults.colors.glow!
      ),
      outline: asString(
        cols.outline ?? cols.outlineColor ?? cols.stroke,
        defaults.colors.outline!
      ),
      outlineWidth: asNumber(
        cols.outlineWidth ?? cols.strokeWidth,
        defaults.colors.outlineWidth!,
        0,
        14
      ),
      shadow: {
        x: asNumber(
          rawShadow?.x ?? cols.shadowOffsetX,
          defaults.colors.shadow!.x,
          -24,
          24
        ),
        y: asNumber(
          rawShadow?.y ?? cols.shadowOffsetY,
          defaults.colors.shadow!.y,
          -24,
          24
        ),
        blur: asNumber(
          rawShadow?.blur ?? cols.shadowBlur,
          defaults.colors.shadow!.blur,
          0,
          40
        ),
        color: asString(
          rawShadow?.color ?? cols.shadowColor,
          defaults.colors.shadow!.color
        ),
        opacity: asNumber(
          rawShadow?.opacity ?? cols.shadowOpacity,
          defaults.colors.shadow!.opacity ?? 88,
          0,
          100
        ),
      },
      backgroundPill: {
        enabled: pillEnabled,
        color: pillColor,
        paddingX: asNumber(
          rawPill?.paddingX ?? cols.bgPaddingX,
          defaults.colors.backgroundPill!.paddingX,
          0,
          36
        ),
        paddingY: asNumber(
          rawPill?.paddingY ?? cols.bgPaddingY,
          defaults.colors.backgroundPill!.paddingY,
          0,
          28
        ),
        borderRadius: asNumber(
          rawPill?.borderRadius ?? cols.bgRadius,
          defaults.colors.backgroundPill!.borderRadius,
          0,
          40
        ),
        opacity: asNumber(
          rawPill?.opacity ?? cols.bgOpacity,
          defaults.colors.backgroundPill!.opacity,
          0,
          100
        ),
      },
    },
    layout: {
      positionX: asNumber(
        lay.positionX ?? lay.horizontalPos,
        defaults.layout.positionX,
        10,
        90
      ),
      positionY: asNumber(
        lay.positionY ?? lay.verticalPos,
        defaults.layout.positionY,
        10,
        92
      ),
      maxWidthPercent: asNumber(
        lay.maxWidthPercent,
        defaults.layout.maxWidthPercent,
        35,
        98
      ),
      wordsPerChunk: asNumber(
        lay.wordsPerChunk ?? lay.exactWordsPerLine,
        defaults.layout.wordsPerChunk,
        1,
        8
      ),
      rotateDeg: asNumber(
        lay.rotateDeg ?? obj.tilt,
        defaults.layout.rotateDeg ?? 0,
        -25,
        25
      ),
      opacity: asNumber(
        lay.opacity,
        defaults.layout.opacity ?? 100,
        20,
        100
      ),
    },
    animation: {
      type: animType,
      activeWordScale: asNumber(
        animObj?.activeWordScale ?? obj.activeWordScale,
        animType === 'slam' ? 1.14 : animType === 'pop-scale' ? 1.08 : 1.04,
        1,
        1.6
      ),
    },
  };

  return { ok: true, schema };
}

export type ParseUploadedStyleResult =
  | { ok: true; schemas: CaptionStyleSchema[]; looks: CaptionLook[] }
  | { ok: false; error: string };

export function parseUploadedStyleJson(rawText: string): ParseUploadedStyleResult {
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: 'Uploaded JSON file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse file'}`,
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      error: 'JSON root must be a style preset object or a { "styles": ... } collection.',
    };
  }

  const schemas: CaptionStyleSchema[] = [];

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { ok: false, error: 'Styles array is empty.' };
    }
    for (let i = 0; i < parsed.length; i++) {
      const res = normalizeSingleRawStyle(parsed[i], undefined, i);
      if (!res.ok) return res;
      schemas.push(res.schema);
    }
  } else {
    const rootObj = parsed as Record<string, unknown>;
    if ('styles' in rootObj) {
      const stylesField = rootObj.styles;
      if (Array.isArray(stylesField)) {
        if (stylesField.length === 0) {
          return { ok: false, error: 'The "styles" array cannot be empty.' };
        }
        for (let i = 0; i < stylesField.length; i++) {
          const res = normalizeSingleRawStyle(stylesField[i], undefined, i);
          if (!res.ok) return res;
          schemas.push(res.schema);
        }
      } else if (stylesField && typeof stylesField === 'object') {
        const entries = Object.entries(stylesField as Record<string, unknown>);
        if (entries.length === 0) {
          return { ok: false, error: 'The "styles" dictionary cannot be empty.' };
        }
        for (let i = 0; i < entries.length; i++) {
          const [key, val] = entries[i];
          const res = normalizeSingleRawStyle(val, key, i);
          if (!res.ok) return res;
          schemas.push(res.schema);
        }
      } else {
        return {
          ok: false,
          error: 'Property "styles" must be an object dictionary or an array of style presets.',
        };
      }
    } else {
      const res = normalizeSingleRawStyle(rootObj, undefined, 0);
      if (!res.ok) return res;
      schemas.push(res.schema);
    }
  }

  const looks = schemas.map((s) => captionStyleSchemaToLook(s));
  return { ok: true, schemas, looks };
}

export function buildSampleStyleJson(): string {
  const sample = {
    version: 1,
    styles: {
      colombo_neon_pop: {
        name: 'Colombo Neon Pop',
        category: 'Custom',
        textCase: 'normal',
        typography: {
          fontFamily: 'Noto Sans Sinhala',
          latinFontFamily: 'Montserrat',
          fontWeight: 800,
          fontSize: 36,
          fontSizePercent: 100,
          lineHeight: 1.35,
          letterSpacing: 0,
        },
        colors: {
          text: '#ffffff',
          active: '#c8f53b',
          emphasis: '#38bdf8',
          glow: '#c8f53b',
          outline: '#000000',
          outlineWidth: 4,
          shadow: {
            x: 0,
            y: 4,
            blur: 12,
            color: '#000000',
            opacity: 90,
          },
          backgroundPill: {
            enabled: false,
            color: '#7c3aed',
            paddingX: 10,
            paddingY: 6,
            borderRadius: 12,
            opacity: 100,
          },
        },
        layout: {
          positionX: 50,
          positionY: 72,
          maxWidthPercent: 84,
          wordsPerChunk: 3,
          rotateDeg: 0,
          opacity: 100,
        },
        animation: {
          type: 'pop-scale',
          activeWordScale: 1.12,
        },
      },
      sinhala_royal_pill: {
        name: 'Sinhala Royal Pill',
        category: 'Custom',
        textCase: 'uppercase',
        typography: {
          fontFamily: 'Noto Sans Sinhala',
          latinFontFamily: 'Poppins',
          fontWeight: 900,
          fontSize: 34,
          fontSizePercent: 100,
          lineHeight: 1.4,
          letterSpacing: 0.5,
        },
        colors: {
          text: '#f8fafc',
          active: '#fde047',
          emphasis: '#fde047',
          glow: '#7c3aed',
          outline: '#000000',
          outlineWidth: 0,
          shadow: {
            x: 0,
            y: 3,
            blur: 10,
            color: '#000000',
            opacity: 85,
          },
          backgroundPill: {
            enabled: true,
            color: '#6d28d9',
            paddingX: 12,
            paddingY: 6,
            borderRadius: 14,
            opacity: 95,
          },
        },
        layout: {
          positionX: 50,
          positionY: 74,
          maxWidthPercent: 82,
          wordsPerChunk: 3,
          rotateDeg: -1,
          opacity: 100,
        },
        animation: {
          type: 'fade-up',
          activeWordScale: 1.08,
        },
      },
    },
  };

  return JSON.stringify(sample, null, 2);
}

export function captionStyleToCss(
  schema: CaptionStyleSchema,
  opts?: {
    wordText?: string;
    isActive?: boolean;
    isEmphasized?: boolean;
    scale?: number;
  }
): React.CSSProperties {
  const isActive = Boolean(opts?.isActive);
  const isEmphasized = Boolean(opts?.isEmphasized);
  const previewScale = opts?.scale ?? 1;
  const wordText = opts?.wordText || '';
  const isSinhala = SINHALA_CHAR_RE.test(wordText);

  const fontFam = isSinhala
    ? `"${schema.typography.fontFamily || 'Noto Sans Sinhala'}", sans-serif`
    : `"${schema.typography.latinFontFamily || schema.typography.fontFamily || 'Montserrat'}", "Noto Sans Sinhala", sans-serif`;

  const sizeMultiplier = (schema.typography.fontSizePercent ?? 100) / 100;
  const basePx = (schema.typography.fontSize || 34) * sizeMultiplier * previewScale;
  const emphScale = isEmphasized ? 1.18 : 1;
  const activeScale = isActive
    ? schema.animation.type === 'none'
      ? 1
      : schema.animation.activeWordScale || 1.08
    : 1;

  const pill = schema.colors.backgroundPill;
  const showPill = Boolean(pill?.enabled && isActive);
  const shadow = schema.colors.shadow;
  const shadowOpacity = (shadow?.opacity ?? 88) / 100;
  const shadowCss =
    shadow && (shadow.blur > 0 || shadow.x !== 0 || shadow.y !== 0)
      ? `${(shadow.x * previewScale).toFixed(1)}px ${(shadow.y * previewScale).toFixed(1)}px ${(shadow.blur * previewScale).toFixed(1)}px ${hexOrColorToRgba(shadow.color, shadowOpacity)}`
      : 'none';

  const glowColor = schema.colors.glow || schema.colors.active;
  const glowCss =
    (isActive || isEmphasized) &&
    (schema.animation.type === 'glow' || Boolean(schema.colors.glow))
      ? `, 0 0 ${(16 * previewScale).toFixed(1)}px ${hexOrColorToRgba(glowColor, 0.85)}`
      : '';

  const textShadow =
    shadowCss === 'none' && !glowCss
      ? undefined
      : shadowCss === 'none'
        ? glowCss.replace(/^,\s*/, '')
        : `${shadowCss}${glowCss}`;

  const outlineW = showPill ? 0 : (schema.colors.outlineWidth ?? 0) * previewScale;
  const strokeCss =
    outlineW > 0
      ? `${Math.max(0.5, outlineW * 0.45).toFixed(2)}px ${schema.colors.outline || '#000000'}`
      : undefined;

  const pillBg = showPill
    ? hexOrColorToRgba(pill!.color, (pill!.opacity ?? 100) / 100)
    : 'transparent';

  return {
    fontFamily: fontFam,
    fontWeight: normalizeWeightNumber(schema.typography.fontWeight),
    fontSize: `${(basePx * emphScale).toFixed(1)}px`,
    lineHeight: schema.typography.lineHeight || 1.35,
    letterSpacing: isSinhala
      ? '0px'
      : `${(schema.typography.letterSpacing || 0) * previewScale}px`,
    color: isActive
      ? schema.colors.active
      : isEmphasized
        ? schema.colors.emphasis || schema.colors.active
        : schema.colors.text,
    textShadow,
    WebkitTextStroke: strokeCss,
    paintOrder: 'stroke fill',
    backgroundColor: pillBg,
    padding: showPill
      ? `${Math.round((pill?.paddingY ?? 6) * previewScale)}px ${Math.round((pill?.paddingX ?? 10) * previewScale)}px`
      : '0px 2px',
    borderRadius: showPill
      ? `${Math.round((pill?.borderRadius ?? 12) * previewScale)}px`
      : '6px',
    display: 'inline-block',
    transform: `scale(${activeScale.toFixed(3)})`,
    transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms ease, background-color 140ms ease',
  };
}

export function loadSavedCustomStyles(): CaptionLook[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_STYLES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CaptionLook =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.name === 'string')
    );
  } catch {
    return [];
  }
}

export function saveCustomStylesList(looks: CaptionLook[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(CUSTOM_STYLES_STORAGE_KEY, JSON.stringify(looks));
  } catch {
    // ignore storage quota errors
  }
}

export function upsertCustomStyles(incoming: CaptionLook[]): CaptionLook[] {
  const existing = loadSavedCustomStyles();
  const byId = new Map<string, CaptionLook>();
  incoming.forEach((l) => {
    byId.set(l.id, { ...l, isCustom: true });
  });
  existing.forEach((l) => {
    if (!byId.has(l.id)) {
      byId.set(l.id, { ...l, isCustom: true });
    }
  });
  const merged = Array.from(byId.values());
  saveCustomStylesList(merged);
  return merged;
}

export function removeCustomStyle(lookId: string): CaptionLook[] {
  const next = loadSavedCustomStyles().filter((l) => l.id !== lookId);
  saveCustomStylesList(next);
  return next;
}
