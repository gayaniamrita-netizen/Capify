import { normalizeSinhalaText } from '../../shared/sinhalaNormalizer';
import { CAPTION_LOOKS, DEFAULT_STYLE } from '../constants/looks';
import {
  canDrawVideoFrame,
  findActiveCaptionLineIndex,
  resolveActiveWordIndexInLine,
} from './captions';
import {
  computeCyanRiseWordFrameState,
  isCyanRiseStyleActive,
  isWordCyanRiseEmphasized,
} from './cyanRiseEngine';
import { applyTextCasing, loadSavedCustomStyles } from './captionStyleSchema';
import {
  chunkLineWordsForMotion,
  computeVideoEffectTransform,
  resolveBigWordIndex,
  resolveEffectiveStyle,
} from './studioEffects';
import type { HeroLookPreset, HeroPreviewState } from './heroPreviewTimeline';
import type {
  BigWordColorMode,
  CaptionLine,
  CaptionWord,
  Project,
  ProjectStyle,
  TextColorMode,
} from '../types/capify';

export interface RenderCaptionStyle extends ProjectStyle {
  lookId?: string;
  tilt?: number;
  anim?: 'pop' | 'glow' | 'slide' | 'rise' | 'slam';
}

const SINHALA_CHAR_RE = /[\u0D80-\u0DFF]/;

function buildFillPaint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  mode: TextColorMode | BigWordColorMode,
  solidColor: string,
  topColor = '#fff7d6',
  bottomColor = '#a1a1aa'
): string | CanvasGradient {
  if (mode === 'gold') {
    const g = ctx.createLinearGradient(x, y - height / 2, x, y + height / 2);
    g.addColorStop(0, '#fef9c3');
    g.addColorStop(0.42, '#facc15');
    g.addColorStop(0.75, '#ca8a04');
    g.addColorStop(1, '#fef08a');
    return g;
  }
  if (mode === 'silver') {
    const g = ctx.createLinearGradient(x, y - height / 2, x, y + height / 2);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, '#cbd5e1');
    g.addColorStop(0.78, '#64748b');
    g.addColorStop(1, '#f1f5f9');
    return g;
  }
  if (mode === 'chrome') {
    const g = ctx.createLinearGradient(x, y - height / 2, x, y + height / 2);
    g.addColorStop(0, '#f8fafc');
    g.addColorStop(0.35, '#93c5fd');
    g.addColorStop(0.55, '#1e293b');
    g.addColorStop(0.78, '#e2e8f0');
    g.addColorStop(1, '#94a3b8');
    return g;
  }
  if (mode === 'gradient') {
    const g = ctx.createLinearGradient(x, y - height / 2, x, y + height / 2);
    g.addColorStop(0, topColor);
    g.addColorStop(1, bottomColor);
    return g;
  }
  return solidColor;
}

function resolveWordFont(
  wordText: string,
  style: ProjectStyle,
  scaledSize: number,
  weightOverride?: number
): string {
  const weightNum =
    weightOverride ??
    style.numericFontWeight ??
    (style.fontWeight === 'heavy' ? 900 : style.fontWeight === 'medium' ? 600 : 800);
  const family = SINHALA_CHAR_RE.test(wordText)
    ? style.fontFamily || 'Noto Sans Sinhala'
    : style.latinFontFamily || style.fontFamily || 'Montserrat';
  return `${weightNum} ${scaledSize}px "${family}", "Noto Sans Sinhala", sans-serif`;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
}

function lerpHexColor(fromHex: string, toHex: string, mix: number): string {
  const m = Math.max(0, Math.min(1, mix));
  if (m <= 0.001) return fromHex;
  if (m >= 0.999) return toHex;
  const [r1, g1, b1] = parseHexRgb(fromHex.startsWith('#') ? fromHex : '#ffffff');
  const [r2, g2, b2] = parseHexRgb(toHex.startsWith('#') ? toHex : '#00d4ff');
  const r = Math.round(r1 + (r2 - r1) * m);
  const g = Math.round(g1 + (g2 - g1) * m);
  const b = Math.round(b1 + (b2 - b1) * m);
  return `rgb(${r}, ${g}, ${b})`;
}

function hexToRgba(hex: string, alpha: number): string {
  if (!hex.startsWith('#')) return hex;
  const [r, g, b] = parseHexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

export function drawStylizedScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  drawPersonSilhouette = true
) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#12151f');
  grad.addColorStop(0.55, '#1a1126');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 3; i++) {
    const cx = w * (0.25 + i * 0.25) + Math.sin(t * 0.8 + i) * 30;
    const cy = h * (0.28 + (i % 2) * 0.2) + Math.cos(t * 0.6 + i) * 25;
    const rad = ctx.createRadialGradient(cx, cy, 10, cx, cy, w * 0.45);
    rad.addColorStop(
      0,
      i === 1 ? 'rgba(200,245,59,0.16)' : 'rgba(124,58,237,0.18)'
    );
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  if (drawPersonSilhouette) {
    ctx.save();
    ctx.fillStyle = '#0f1014';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.44, w * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.78, w * 0.28, w * 0.26, 0, Math.PI, 0, false);
    ctx.lineTo(w * 0.78, h);
    ctx.lineTo(w * 0.22, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export function drawCaptionLineOnCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  words: CaptionWord[],
  time: number,
  style: RenderCaptionStyle,
  overrideVerticalPos?: number,
  options?: {
    line?: CaptionLine;
    lineIdx?: number;
    project?: Project;
  }
) {
  if (!words || !words.length) return;
  ctx.save();

  const mergedStyle: ProjectStyle = { ...DEFAULT_STYLE, ...style };
  const opacityFrac = Math.max(0.05, Math.min(1, (mergedStyle.opacity ?? 100) / 100));
  ctx.globalAlpha = opacityFrac;

  const visibleWords = chunkLineWordsForMotion(
    words,
    time,
    mergedStyle.wordsAppear || 'whole',
    mergedStyle.styleAnimation !== undefined ? mergedStyle.exactWordsPerLine : 'auto'
  );
  if (!visibleWords.length) {
    ctx.restore();
    return;
  }

  const resScale = w / 540;
  const activeLookId = style.lookId ?? options?.project?.lookId;
  const isCyanRise = isCyanRiseStyleActive(activeLookId);

  const bigWordIdxInFull =
    !isCyanRise && options?.line
      ? resolveBigWordIndex(
          options.line,
          options.lineIdx ?? 0,
          mergedStyle.bigWordFrequency || 'some'
        )
      : -1;

  const lineStart = words[0]?.start ?? time;
  const lineElapsed = Math.max(0, time - lineStart);
  const comesIn = mergedStyle.comesIn || 'fade';

  const isTypeMode = !isCyanRise && comesIn === 'type';
  let typeActiveIdxInFull = visibleWords[visibleWords.length - 1]
    ? words.indexOf(visibleWords[visibleWords.length - 1])
    : -1;
  if (isTypeMode) {
    const resolvedIdx = resolveActiveWordIndexInLine(words, time);
    if (resolvedIdx >= 0) {
      typeActiveIdxInFull = resolvedIdx;
    } else if (time < (words[0]?.start ?? 0)) {
      typeActiveIdxInFull = 0;
    } else {
      const startedCount = words.filter((w) => time >= w.start).length;
      typeActiveIdxInFull = Math.max(0, startedCount - 1);
    }
  }

  let lineAlphaMul = 1;
  let lineOffsetY = 0;
  let lineScaleMul = 1;
  let lineBlurPx = 0;
  if (isCyanRise) {
    // Keep Cyan Rise normal line delivery calm & crisp without distracting whole-line bounce/slide
    lineAlphaMul = Math.min(1, 0.86 + (lineElapsed / 0.08) * 0.14);
  } else if (comesIn === 'fade') {
    lineAlphaMul = Math.min(1, 0.72 + (lineElapsed / 0.12) * 0.28);
  } else if (comesIn === 'blur') {
    const p = Math.min(1, lineElapsed / 0.24);
    lineBlurPx = (1 - p) * 7 * resScale;
    lineAlphaMul = Math.max(0.55, 0.55 + 0.45 * p);
  } else if (comesIn === 'rise' || comesIn === 'slide-up') {
    const p = Math.min(1, lineElapsed / 0.16);
    lineOffsetY = (1 - p) * (comesIn === 'slide-up' ? 22 : 12);
    lineAlphaMul = Math.max(0.75, p);
  } else if (comesIn === 'slide-down') {
    const p = Math.min(1, lineElapsed / 0.16);
    lineOffsetY = -(1 - p) * 20;
    lineAlphaMul = Math.max(0.75, p);
  } else if (comesIn === 'zoom' || comesIn === 'slam') {
    const p = Math.min(1, lineElapsed / 0.16);
    lineScaleMul = comesIn === 'slam' ? 1.2 - 0.2 * p : 0.8 + 0.2 * p;
  } else if (comesIn === 'bounce' || comesIn === 'pop') {
    const p = Math.min(1, lineElapsed / 0.2);
    lineScaleMul = p < 0.6 ? 0.85 + 0.25 * (p / 0.6) : 1.1 - 0.1 * ((p - 0.6) / 0.4);
  }
  ctx.globalAlpha = opacityFrac * Math.max(0.55, lineAlphaMul);
  if (lineBlurPx > 0.2 && 'filter' in ctx) {
    ctx.filter = `blur(${lineBlurPx.toFixed(1)}px)`;
  }

  const sizeMultiplier = (mergedStyle.fontSizePercent ?? 100) / 100;
  const baseFontSize = Math.round(
    (mergedStyle.fontSize || 34) * sizeMultiplier * resScale
  );
  ctx.textBaseline = 'middle';

  const ctxAny = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in ctxAny && typeof mergedStyle.letterSpacing === 'number') {
    ctxAny.letterSpacing = `${mergedStyle.letterSpacing * resScale}px`;
  }

  const strokeClearance = Math.round((mergedStyle.strokeWidth || 0) * 2.1 * resScale);
  const spacing = (mergedStyle.wordSpacing || 10) * resScale + strokeClearance;
  const maxWidthFrac =
    Math.max(35, Math.min(98, mergedStyle.maxWidthPercent ?? 84)) / 100;
  const maxLineW = w * maxWidthFrac;
  const activeWordIdxInLine = mergedStyle.wordTiming
    ? resolveActiveWordIndexInLine(words, time)
    : -1;

  const measureWord = (wd: CaptionWord, idxInFull: number, wordStyle: ProjectStyle) => {
    const wordText = applyTextCasing(
      normalizeSinhalaText(wd.text),
      wordStyle.textCase
    );
    const isEmph = isCyanRise
      ? isWordCyanRiseEmphasized(wd, idxInFull, words)
      : idxInFull === bigWordIdxInFull;
    const cyanTargetScale = Math.max(
      1.08,
      Math.min(1.45, (wordStyle.cyanRiseScalePercent ?? 122) / 100)
    );
    const wdScale = isCyanRise
      ? isEmph
        ? cyanTargetScale
        : 1
      : isEmph
        ? 1.24
        : 1;
    const sz = Math.round(
      (wordStyle.fontSize || mergedStyle.fontSize || 34) *
        ((wordStyle.fontSizePercent ?? 100) / 100) *
        resScale *
        wdScale
    );
    const weightOverride = isCyanRise ? (isEmph ? 900 : 700) : undefined;
    ctx.font = resolveWordFont(wordText, wordStyle, sz, weightOverride);
    if ('letterSpacing' in ctxAny) {
      ctxAny.letterSpacing = SINHALA_CHAR_RE.test(wordText)
        ? '0px'
        : `${(wordStyle.letterSpacing ?? 0) * resScale}px`;
    }
    return {
      width: ctx.measureText(wordText).width,
      fontSize: sz,
      isBig: isEmph,
      cyanTargetScale,
    };
  };

  interface MeasuredWord {
    word: CaptionWord;
    idxInFull: number;
    width: number;
    fontSize: number;
    isBig: boolean;
    cyanTargetScale: number;
    wordStyle: ProjectStyle;
  }

  const rows: MeasuredWord[][] = [[]];
  let curW = 0;

  visibleWords.forEach((wd) => {
    const idxInFull = words.indexOf(wd);
    const wordStyle =
      options?.project && options?.line
        ? resolveEffectiveStyle(options.project, options.line.id, idxInFull)
        : mergedStyle;
    const m = measureWord(wd, idxInFull, wordStyle);
    const entry: MeasuredWord = {
      word: wd,
      idxInFull,
      width: m.width,
      fontSize: m.fontSize,
      isBig: m.isBig,
      cyanTargetScale: m.cyanTargetScale,
      wordStyle,
    };
    if (rows[rows.length - 1].length > 0 && curW + m.width + spacing > maxLineW) {
      rows.push([entry]);
      curW = m.width;
    } else {
      rows[rows.length - 1].push(entry);
      curW += m.width + spacing;
    }
  });

  const vPos = overrideVerticalPos ?? mergedStyle.verticalPos ?? 70;
  const hPos = mergedStyle.horizontalPos ?? 50;
  const centerX = w * (hPos / 100);
  const baseY = h * (vPos / 100) + lineOffsetY;
  const lineH = baseFontSize * (mergedStyle.lineHeight || 1.35);
  const startY = baseY - ((rows.length - 1) * lineH) / 2;

  const totalTilt = (style.tilt || 0) + (mergedStyle.rotateDeg || 0);
  if (totalTilt || lineScaleMul !== 1) {
    ctx.translate(centerX, baseY);
    if (totalTilt) ctx.rotate((totalTilt * Math.PI) / 180);
    if (lineScaleMul !== 1) ctx.scale(lineScaleMul, lineScaleMul);
    ctx.translate(-centerX, -baseY);
  }

  const drawTextPill = (
    boxW: number,
    fSize: number,
    padX: number,
    padY: number,
    radius: number,
    bgColor: string,
    bgAlpha: number
  ) => {
    ctx.fillStyle = hexToRgba(bgColor, bgAlpha);
    ctx.beginPath();
    ctx.roundRect(
      -boxW / 2 - padX,
      -fSize / 2 - padY,
      boxW + padX * 2,
      fSize + padY * 2,
      radius
    );
    ctx.fill();
  };

  rows.forEach((row, rIdx) => {
    const rowWidth = row.reduce(
      (acc, item, i) => acc + item.width + (i > 0 ? spacing : 0),
      0
    );
    const minX = w * 0.06;
    const maxX = w * 0.94 - rowWidth;
    let x = Math.max(minX, Math.min(maxX, centerX - rowWidth / 2));
    const y = startY + rIdx * lineH;

    row.forEach((item) => {
      const { word: wd, width: ww, fontSize: fSize, isBig, cyanTargetScale, wordStyle } = item;
      const fullWordText = applyTextCasing(
        normalizeSinhalaText(wd.text),
        wordStyle.textCase
      );

      if (isTypeMode && item.idxInFull > typeActiveIdxInFull) {
        x += ww + spacing;
        return;
      }

      let wordText = fullWordText;
      if (isTypeMode && item.idxInFull === typeActiveIdxInFull && wd.end > wd.start) {
        const typeProg = Math.max(0.2, Math.min(1, (time - wd.start) / (wd.end - wd.start)));
        const SegmenterCtor = (Intl as unknown as { Segmenter?: new (loc?: string, opts?: { granularity: 'grapheme' }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
        const clusters = SegmenterCtor
          ? Array.from(new SegmenterCtor(undefined, { granularity: 'grapheme' }).segment(fullWordText), (s) => s.segment)
          : Array.from(fullWordText);
        const keepCount = Math.max(1, Math.ceil(clusters.length * typeProg));
        wordText = clusters.slice(0, keepCount).join('');
      }

      const safeLetterSpacing = SINHALA_CHAR_RE.test(wordText)
        ? '0px'
        : `${(wordStyle.letterSpacing ?? 0) * resScale}px`;

      if (isCyanRise) {
        const cyanState = computeCyanRiseWordFrameState(wd, isBig, time, wordStyle, w);
        const transformScale = isBig ? cyanState.scale / cyanTargetScale : 1;

        ctx.save();
        if ('letterSpacing' in ctxAny) {
          ctxAny.letterSpacing = safeLetterSpacing;
        }
        ctx.font = resolveWordFont(wordText, wordStyle, fSize, cyanState.fontWeight);
        ctx.translate(x + ww / 2, y + cyanState.offsetY);
        ctx.scale(transformScale, transformScale);
        ctx.globalAlpha = opacityFrac * Math.max(0.75, lineAlphaMul) * cyanState.textAlpha;

        if (wordStyle.bgEnabled) {
          drawTextPill(
            ww,
            fSize,
            (wordStyle.bgPaddingX ?? 10) * resScale,
            (wordStyle.bgPaddingY ?? 6) * resScale,
            (wordStyle.bgRadius ?? 10) * resScale,
            wordStyle.bgColor || '#7c3aed',
            (wordStyle.bgOpacity ?? 100) / 100
          );
        }

        const useShadow = (wordStyle.shadowMode ?? 'drop') !== 'none';
        const strokeW = wordStyle.strokeWidth ?? 4;
        if (strokeW > 0) {
          ctx.shadowColor = useShadow ? 'rgba(0,0,0,0.88)' : 'transparent';
          ctx.shadowBlur = useShadow ? 4 * resScale : 0;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = useShadow ? 2.5 * resScale : 0;
          ctx.lineWidth = strokeW * 1.9 * resScale;
          ctx.strokeStyle = wordStyle.outlineColor || '#000000';
          ctx.lineJoin = 'round';
          ctx.strokeText(wordText, -ww / 2, 0);
        }

        if (cyanState.isEmphasized && cyanState.hasActivated && cyanState.colorMix > 0.02) {
          const cyanTop = lerpHexColor('#ffffff', '#80f4ff', cyanState.colorMix);
          const cyanMid = lerpHexColor('#ffffff', wordStyle.activeColor || '#00d4ff', cyanState.colorMix);
          const cyanBot = lerpHexColor('#ffffff', '#0099ff', cyanState.colorMix);

          const cyanGrad = ctx.createLinearGradient(0, -fSize / 2, 0, fSize / 2);
          cyanGrad.addColorStop(0, cyanTop);
          cyanGrad.addColorStop(0.5, cyanMid);
          cyanGrad.addColorStop(1, cyanBot);

          ctx.shadowColor = `rgba(0, 212, 255, ${cyanState.glowAlpha.toFixed(3)})`;
          ctx.shadowBlur = 22 * resScale;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = cyanGrad;
          ctx.fillText(wordText, -ww / 2, 0);

          ctx.shadowColor = `rgba(125, 249, 255, ${(cyanState.glowAlpha * 0.72).toFixed(3)})`;
          ctx.shadowBlur = 9 * resScale;
          ctx.fillText(wordText, -ww / 2, 0);
        } else {
          if (useShadow) {
            ctx.shadowColor = hexToRgba(
              wordStyle.shadowColor || '#000000',
              (wordStyle.shadowOpacity ?? 92) / 100
            );
            ctx.shadowBlur = 6 * resScale;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 3 * resScale;
          } else {
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 0;
          }
          ctx.fillStyle = buildFillPaint(
            ctx,
            0,
            0,
            fSize,
            wordStyle.textColorMode || 'solid',
            wordStyle.textColor || '#ffffff',
            wordStyle.textGradientTop || '#fff7d6',
            wordStyle.textGradientBottom || '#a1a1aa'
          );
          ctx.fillText(wordText, -ww / 2, 0);
        }

        ctx.restore();
        x += ww + spacing;
        return;
      }

      const isActive = wordStyle.wordTiming
        ? item.idxInFull === activeWordIdxInLine
        : true;
      const wordProgress =
        isActive && wd.end > wd.start
          ? Math.max(0, Math.min(1, (time - wd.start) / (wd.end - wd.start)))
          : 0;

      let wordOffsetY = 0;
      const animStyle = wordStyle.styleAnimation;
      if (isActive && (comesIn === 'word-rise' || animStyle === 'fade-up' || animStyle === 'rise')) {
        wordOffsetY = (1 - Math.min(1, wordProgress * 3.2)) * 10 * resScale;
      }

      const targetActiveScale = wordStyle.activeWordScale ?? (
        style.anim === 'slam' ? 1.12 : style.anim === 'pop' || comesIn === 'pop' ? 1.07 : 1
      );
      let scaleX =
        animStyle === 'none'
          ? 1
          : isActive
            ? animStyle === 'pop-scale' || animStyle === 'slam'
              ? targetActiveScale
              : animStyle
                ? Math.max(1, targetActiveScale * 0.98)
                : targetActiveScale
            : 1;
      let scaleY = scaleX;
      let bigRotRad = 0;
      let bigAlphaMul = 1;
      let bigWipeFrac = 1;
      let showMarkerSwipe = false;

      if (isBig) {
        const bigMode = wordStyle.bigWordComesIn || 'from-line';
        const bigClock = time >= wd.start ? time - wd.start : lineElapsed;
        const bigP = Math.max(0, Math.min(1, bigClock / 0.24));
        if (bigMode === 'rise') {
          wordOffsetY += (1 - bigP) * 16 * resScale;
          scaleX *= 0.9 + 0.1 * bigP;
          scaleY = scaleX;
        } else if (bigMode === 'fade') {
          bigAlphaMul = 0.25 + 0.75 * bigP;
        } else if (bigMode === 'tilt-up') {
          bigRotRad = ((1 - bigP) * -8 * Math.PI) / 180;
          wordOffsetY += (1 - bigP) * 10 * resScale;
        } else if (bigMode === 'open') {
          scaleX *= 0.35 + 0.65 * bigP;
        } else if (bigMode === 'settle') {
          const settleMul =
            bigP < 0.6
              ? 1.24 - 0.1 * (bigP / 0.6)
              : 1.14 - 0.14 * ((bigP - 0.6) / 0.4);
          scaleX *= settleMul;
          scaleY = scaleX;
        } else if (bigMode === 'wipe') {
          bigWipeFrac = Math.max(0.18, bigP);
        } else if (bigMode === 'marker') {
          bigRotRad = (-3.2 * Math.PI) / 180;
          showMarkerSwipe = true;
        } else if (bigMode === 'from-line') {
          const fromScale = 0.84 + 0.16 * bigP;
          scaleX *= fromScale;
          scaleY = scaleX;
        }
      }

      ctx.save();
      if ('letterSpacing' in ctxAny) {
        ctxAny.letterSpacing = safeLetterSpacing;
      }
      ctx.font = resolveWordFont(wordText, wordStyle, fSize);
      ctx.translate(x + ww / 2, y + wordOffsetY);
      if (bigRotRad !== 0) {
        ctx.rotate(bigRotRad);
      }
      ctx.scale(scaleX, scaleY);
      if (bigAlphaMul < 1) {
        ctx.globalAlpha *= bigAlphaMul;
      }
      if (bigWipeFrac < 1) {
        ctx.beginPath();
        ctx.rect(-ww / 2 - 6 * resScale, -fSize, (ww + 12 * resScale) * bigWipeFrac, fSize * 2);
        ctx.clip();
      }

      if (showMarkerSwipe) {
        ctx.fillStyle = hexToRgba(wordStyle.bigWordColor || wordStyle.activeColor || '#c8f53b', 0.28);
        ctx.beginPath();
        ctx.roundRect(-ww / 2 - 4 * resScale, 2 * resScale, ww + 8 * resScale, fSize * 0.48, 4 * resScale);
        ctx.fill();
      }

      const hlMode = wordStyle.highlightMode || 'fill';
      const showPill =
        (wordStyle.bgEnabled && (isActive || !wordStyle.wordTiming)) ||
        (hlMode === 'fill' && isActive && wordStyle.bgEnabled);

      if (showPill) {
        drawTextPill(
          ww,
          fSize,
          (wordStyle.bgPaddingX ?? 10) * resScale,
          (wordStyle.bgPaddingY ?? 6) * resScale,
          (wordStyle.bgRadius ?? 10) * resScale,
          wordStyle.bgColor || '#7c3aed',
          (wordStyle.bgOpacity ?? 100) / 100
        );
      } else if (isActive && hlMode === 'fill' && !wordStyle.bgEnabled) {
        drawTextPill(
          ww,
          fSize,
          (wordStyle.bgPaddingX ?? 8) * resScale,
          (wordStyle.bgPaddingY ?? 4) * resScale,
          (wordStyle.bgRadius ?? 8) * resScale,
          wordStyle.activeColor || '#c8f53b',
          0.24
        );
      }

      // Shadow & glow setup (scaled cleanly with canvas resolution)
      const shadowMode = wordStyle.shadowMode ?? 'drop';
      const shadowAlpha = (wordStyle.shadowOpacity ?? 88) / 100;
      const shadowBlurPx =
        wordStyle.shadowBlur !== undefined
          ? wordStyle.shadowBlur * resScale
          : ((wordStyle.shadowSoftness ?? 100) / 100) * 18 * resScale;

      if (shadowMode === '3d') {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        const depthCol = hexToRgba(wordStyle.shadowColor || '#000000', Math.max(0.45, shadowAlpha));
        [5, 3].forEach((step) => {
          const dx = step * 0.85 * resScale;
          const dy = step * 1.15 * resScale;
          if ((wordStyle.strokeWidth ?? 0) > 0) {
            ctx.lineWidth = wordStyle.strokeWidth * 1.9 * resScale;
            ctx.strokeStyle = depthCol;
            ctx.lineJoin = 'round';
            ctx.strokeText(wordText, -ww / 2 + dx, dy);
          }
          ctx.fillStyle = depthCol;
          ctx.fillText(wordText, -ww / 2 + dx, dy);
        });
      }

      if (
        (isActive || isBig) &&
        wordStyle.glowEnabled &&
        shadowMode !== 'none' &&
        (hlMode === 'glow' || shadowMode === 'glow' || wordStyle.glowColor)
      ) {
        const gCol =
          shadowMode === 'glow'
            ? wordStyle.shadowColor || wordStyle.glowColor || wordStyle.activeColor || '#c8f53b'
            : wordStyle.glowColor || wordStyle.activeColor || '#c8f53b';
        ctx.shadowColor = hexToRgba(gCol, Math.max(0.35, shadowAlpha));
        ctx.shadowBlur = Math.max(10 * resScale, shadowBlurPx * 1.2);
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      } else if (shadowMode === 'drop') {
        ctx.shadowColor = hexToRgba(wordStyle.shadowColor || '#000000', shadowAlpha);
        ctx.shadowBlur =
          wordStyle.shadowBlur !== undefined
            ? shadowBlurPx
            : Math.max(2 * resScale, shadowBlurPx * 0.65);
        ctx.shadowOffsetX = (wordStyle.shadowOffsetX ?? 0) * resScale;
        ctx.shadowOffsetY = (wordStyle.shadowOffsetY ?? 3) * resScale;
      } else if (shadowMode === 'glow') {
        ctx.shadowColor = hexToRgba(
          wordStyle.shadowColor || wordStyle.glowColor || wordStyle.activeColor || '#c8f53b',
          shadowAlpha
        );
        ctx.shadowBlur = Math.max(8 * resScale, shadowBlurPx);
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      } else {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }

      // Outline stroke (honor even when pill background is enabled)
      if ((wordStyle.strokeWidth ?? 0) > 0) {
        ctx.lineWidth = wordStyle.strokeWidth * 1.9 * resScale;
        ctx.strokeStyle = wordStyle.outlineColor || '#000000';
        ctx.lineJoin = 'round';
        ctx.strokeText(wordText, -ww / 2, 0);
      }

      // Text or Big-word colour fill
      let fillStyle: string | CanvasGradient;
      if (isActive && hlMode !== 'none' && (hlMode === 'colour' || hlMode === 'fill' || hlMode === 'glow')) {
        fillStyle = isBig
          ? buildFillPaint(
              ctx,
              0,
              0,
              fSize,
              wordStyle.bigWordColorMode || 'colour',
              wordStyle.bigWordColor || wordStyle.activeColor,
              '#fef9c3',
              wordStyle.bigWordColor || '#38bdf8'
            )
          : wordStyle.activeColor || '#c8f53b';
      } else if (isBig) {
        fillStyle = buildFillPaint(
          ctx,
          0,
          0,
          fSize,
          wordStyle.bigWordColorMode || 'colour',
          wordStyle.bigWordColor || '#99f6e4',
          '#fef9c3',
          wordStyle.bigWordColor || '#38bdf8'
        );
      } else {
        fillStyle = buildFillPaint(
          ctx,
          0,
          0,
          fSize,
          wordStyle.textColorMode || 'solid',
          wordStyle.textColor || '#ffffff',
          wordStyle.textGradientTop || '#fff7d6',
          wordStyle.textGradientBottom || '#a1a1aa'
        );
      }

      ctx.fillStyle = fillStyle;
      ctx.fillText(wordText, -ww / 2, 0);

      // Underline or Fill-up progressive sweep
      if (isActive && hlMode === 'underline') {
        ctx.shadowBlur = 6 * resScale;
        ctx.fillStyle = wordStyle.activeColor || '#c8f53b';
        ctx.fillRect(-ww / 2, fSize / 2 + 2 * resScale, ww, Math.max(3 * resScale, fSize * 0.09));
      } else if (isActive && hlMode === 'fill-up') {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-ww / 2, -fSize, ww * Math.max(0.15, wordProgress), fSize * 2);
        ctx.clip();
        ctx.fillStyle = wordStyle.activeColor || '#c8f53b';
        ctx.fillText(wordText, -ww / 2, 0);
        ctx.restore();
      }

      ctx.restore();
      x += ww + spacing;
    });
  });

  if ('filter' in ctx) {
    ctx.filter = 'none';
  }
  if ('letterSpacing' in ctxAny) {
    ctxAny.letterSpacing = '0px';
  }
  ctx.restore();
}

export function drawAudioStageScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  accentHex = '#c8f53b'
) {
  ctx.save();
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#0a0b10');
  bg.addColorStop(0.55, '#11131d');
  bg.addColorStop(1, '#07080c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const glowColor = accentHex.startsWith('#') ? accentHex : '#c8f53b';
  const rad = ctx.createRadialGradient(w * 0.5, h * 0.42, 12, w * 0.5, h * 0.42, w * 0.52);
  rad.addColorStop(0, hexToRgba(glowColor, 0.16));
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient equalizer bars in upper/mid stage behind captions
  const barCount = 28;
  const totalBarsW = w * 0.62;
  const barSlot = totalBarsW / barCount;
  const barW = Math.max(2, barSlot * 0.48);
  const startX = (w - totalBarsW) / 2;
  const centerY = h * 0.38;

  for (let i = 0; i < barCount; i++) {
    const wave =
      0.28 +
      0.42 * Math.abs(Math.sin(t * 2.4 + i * 0.48)) +
      0.22 * Math.abs(Math.cos(t * 3.8 - i * 0.31));
    const bell = 1 - Math.abs(i - (barCount - 1) / 2) / (barCount * 0.62);
    const barH = Math.max(8, h * 0.16 * wave * Math.max(0.28, bell));
    ctx.fillStyle = hexToRgba(glowColor, 0.24 + bell * 0.22);
    ctx.beginPath();
    ctx.roundRect(startX + i * barSlot, centerY - barH / 2, barW, barH, barW / 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawEditorFrame(
  canvas: HTMLCanvasElement,
  project: Project,
  time: number,
  videoEl: HTMLVideoElement | null,
  hasVideoFile: boolean,
  bgOverride: 'green' | 'blue' | null = null,
  sampleBgImage: HTMLImageElement | null = null,
  hasAudioFile = false
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const videoVisible = project.trackPrefs?.videoVisible !== false;

  const hasVisualVideo = Boolean(
    videoVisible &&
      videoEl &&
      canDrawVideoFrame(
        hasVideoFile,
        videoEl.readyState,
        videoEl.videoWidth,
        videoEl.videoHeight
      )
  );

  const audioOnlyNoVideo = Boolean(hasAudioFile && !hasVisualVideo);

  // Effects move the picture; captions stay put!
  const fxTransform = computeVideoEffectTransform(project.videoEffects, time);

  ctx.save();
  if (fxTransform.scale !== 1 || fxTransform.translateXFrac !== 0 || fxTransform.translateYFrac !== 0) {
    ctx.translate(
      w / 2 + fxTransform.translateXFrac * w,
      h / 2 + fxTransform.translateYFrac * h
    );
    ctx.scale(fxTransform.scale, fxTransform.scale);
    ctx.translate(-w / 2, -h / 2);
  }
  if (fxTransform.blurPx > 0 && 'filter' in ctx) {
    ctx.filter = `blur(${fxTransform.blurPx.toFixed(1)}px)`;
  }

  if (bgOverride === 'green') {
    ctx.fillStyle = '#00b140';
    ctx.fillRect(0, 0, w, h);
  } else if (bgOverride === 'blue') {
    ctx.fillStyle = '#0047bb';
    ctx.fillRect(0, 0, w, h);
  } else if (!videoVisible) {
    ctx.fillStyle = '#060608';
    ctx.fillRect(0, 0, w, h);
  } else if (hasVisualVideo && videoEl) {
    const vRatio = videoEl.videoWidth / videoEl.videoHeight;
    const cRatio = w / h;
    let dw = w;
    let dh = h;
    let dx = 0;
    let dy = 0;
    if (vRatio > cRatio) {
      dh = h;
      dw = h * vRatio;
      dx = (w - dw) / 2;
    } else {
      dw = w;
      dh = w / vRatio;
      dy = (h - dh) / 2;
    }
    ctx.drawImage(videoEl, dx, dy, dw, dh);
  } else if (audioOnlyNoVideo) {
    drawAudioStageScene(ctx, w, h, time, project.style?.activeColor);
  } else if (sampleBgImage && sampleBgImage.complete && sampleBgImage.naturalWidth > 0) {
    drawHeroCookingScene(ctx, w, h, time, sampleBgImage);
  } else {
    drawStylizedScene(ctx, w, h, time, false);
  }

  if ('filter' in ctx) {
    ctx.filter = 'none';
  }
  ctx.restore();

  // Picture-only glitch slices & flash/black transitions (behind captions!)
  if (fxTransform.glitchOffsetPx !== 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(34,211,238,0.18)';
    ctx.fillRect(fxTransform.glitchOffsetPx, h * 0.28, w, 14);
    ctx.fillStyle = 'rgba(244,63,94,0.18)';
    ctx.fillRect(-fxTransform.glitchOffsetPx, h * 0.56, w, 10);
    ctx.restore();
  }
  if (fxTransform.flashAlpha > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(255,255,255,${fxTransform.flashAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  if (fxTransform.blackAlpha > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(0,0,0,${fxTransform.blackAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  const activeLineIdx = findActiveCaptionLineIndex(project.lines, time);
  const activePrimaryLine = activeLineIdx >= 0 ? project.lines[activeLineIdx] : undefined;

  const allAvailableLooks = [
    ...loadSavedCustomStyles(),
    ...(project.savedCustomLooks || []),
    ...CAPTION_LOOKS,
  ];
  const look =
    allAvailableLooks.find((x) => x.id === project.lookId) || CAPTION_LOOKS[0];
  const resolvedBaseStyle = resolveEffectiveStyle(project, activePrimaryLine?.id);
  const renderStyle: RenderCaptionStyle = {
    ...resolvedBaseStyle,
    lookId: look.id,
    tilt: look.tilt,
    anim: look.anim,
  };

  const behindActive =
    activePrimaryLine &&
    (resolvedBaseStyle.behindPerson || activePrimaryLine.behindPerson) &&
    !bgOverride &&
    !hasVisualVideo &&
    !audioOnlyNoVideo &&
    !(sampleBgImage && sampleBgImage.complete && sampleBgImage.naturalWidth > 0);

  if (behindActive && activePrimaryLine) {
    drawCaptionLineOnCanvas(ctx, w, h, activePrimaryLine.words, time, renderStyle, undefined, {
      line: activePrimaryLine,
      lineIdx: activeLineIdx,
      project,
    });
    ctx.save();
    ctx.fillStyle = '#13141a';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.44, w * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.78, w * 0.28, w * 0.26, 0, Math.PI, 0, false);
    ctx.lineTo(w * 0.78, h);
    ctx.lineTo(w * 0.22, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else {
    if (
      videoVisible &&
      !bgOverride &&
      !hasVisualVideo &&
      !audioOnlyNoVideo &&
      !(sampleBgImage && sampleBgImage.complete && sampleBgImage.naturalWidth > 0)
    ) {
      drawStylizedScene(ctx, w, h, time, true);
    }
    if (activePrimaryLine) {
      drawCaptionLineOnCanvas(ctx, w, h, activePrimaryLine.words, time, renderStyle, undefined, {
        line: activePrimaryLine,
        lineIdx: activeLineIdx,
        project,
      });
    }
  }

  // Render additional visible caption layers (e.g. translated English subtitles)
  if (project.layers && project.layers.length > 1) {
    project.layers.slice(1).forEach((layer, idx) => {
      if (!layer.visible) return;
      const layerLineIdx = findActiveCaptionLineIndex(layer.lines, time);
      const layerLine = layerLineIdx >= 0 ? layer.lines[layerLineIdx] : undefined;
      if (layerLine) {
        drawCaptionLineOnCanvas(
          ctx,
          w,
          h,
          layerLine.words,
          time,
          {
            ...renderStyle,
            lookId: undefined,
            fontSize: Math.max(18, Math.round(renderStyle.fontSize * 0.68)),
            textColor: '#e4e4e7',
            activeColor: '#ffffff',
            bgEnabled: true,
            bgColor: 'rgba(10,10,14,0.75)',
          },
          Math.min(92, renderStyle.verticalPos + (layer.offsetY || (idx + 1) * 10))
        );
      }
    });
  }

  if (project.style.customText) {
    const cleanCustomText = normalizeSinhalaText(project.style.customText);
    const ctxAny = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
    ctx.save();
    if ('letterSpacing' in ctxAny) {
      ctxAny.letterSpacing = '0px';
    }
    ctx.font = `700 ${Math.round(22 * (w / 540))}px "Plus Jakarta Sans", "Noto Sans Sinhala", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 10;
    ctx.fillText(
      cleanCustomText,
      w / 2,
      h * ((project.style.customTextPos || 14) / 100)
    );
    ctx.restore();
  }
}

export function drawHeroCookingScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  bgImage?: HTMLImageElement | null
) {
  ctx.save();

  if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
    // Gentle subtle breathing zoom + pan so the real studio portrait feels like a live reel
    const zoom = 1.035 + Math.sin(t * 0.75) * 0.012;
    const panX = Math.sin(t * 0.5) * 4;
    const panY = Math.cos(t * 0.65) * 3;
    const imgRatio = bgImage.naturalWidth / bgImage.naturalHeight;
    const canvasRatio = w / h;
    let dw = w * zoom;
    let dh = h * zoom;
    if (imgRatio > canvasRatio) {
      dh = h * zoom;
      dw = dh * imgRatio;
    } else {
      dw = w * zoom;
      dh = dw / imgRatio;
    }
    const dx = (w - dw) / 2 + panX;
    const dy = (h - dh) / 2 + panY;
    ctx.drawImage(bgImage, dx, dy, dw, dh);

    // Top subtle vignette for Dynamic Island + bottom dark scrim for Sinhala captions
    const topVignette = ctx.createLinearGradient(0, 0, 0, h * 0.25);
    topVignette.addColorStop(0, 'rgba(6, 7, 9, 0.52)');
    topVignette.addColorStop(1, 'rgba(6, 7, 9, 0)');
    ctx.fillStyle = topVignette;
    ctx.fillRect(0, 0, w, h * 0.25);

    const bottomScrim = ctx.createLinearGradient(0, h * 0.45, 0, h);
    bottomScrim.addColorStop(0, 'rgba(7, 8, 10, 0)');
    bottomScrim.addColorStop(0.45, 'rgba(7, 8, 10, 0.55)');
    bottomScrim.addColorStop(0.75, 'rgba(6, 7, 9, 0.88)');
    bottomScrim.addColorStop(1, 'rgba(5, 6, 8, 0.96)');
    ctx.fillStyle = bottomScrim;
    ctx.fillRect(0, h * 0.45, w, h * 0.55);

    ctx.restore();
    return;
  }

  // Warm studio-lit home kitchen backdrop (instant fallback before image decodes)
  const wallGrad = ctx.createLinearGradient(0, 0, w, h);
  wallGrad.addColorStop(0, '#23241d');
  wallGrad.addColorStop(0.38, '#362c20');
  wallGrad.addColorStop(0.7, '#1d1813');
  wallGrad.addColorStop(1, '#09090b');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, w, h);

  const vignette = ctx.createLinearGradient(0, h * 0.44, 0, h);
  vignette.addColorStop(0, 'rgba(8, 9, 12, 0.04)');
  vignette.addColorStop(0.38, 'rgba(8, 9, 12, 0.46)');
  vignette.addColorStop(0.7, 'rgba(7, 8, 10, 0.88)');
  vignette.addColorStop(1, 'rgba(6, 7, 9, 0.96)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, h * 0.44, w, h * 0.56);

  ctx.restore();
}

export function drawHeroProgressiveCaption(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: HeroPreviewState,
  look: HeroLookPreset
) {
  const words = state.visibleWords;
  if (!words.length) return;

  ctx.save();
  const fontSize = Math.round(26 * (w / 360));
  ctx.font = `800 ${fontSize}px "Noto Sans Sinhala", "Plus Jakarta Sans", sans-serif`;
  ctx.textBaseline = 'middle';

  const ctxAny = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in ctxAny) {
    ctxAny.letterSpacing = '0px';
  }
  const spacing = Math.round(8 * (w / 360));
  const maxLineW = w * 0.84;
  const rows: CaptionWord[][] = [[]];
  let curW = 0;

  for (const wd of words) {
    const wordText = normalizeSinhalaText(wd.text);
    const ww = ctx.measureText(wordText).width;
    if (rows[rows.length - 1].length > 0 && curW + ww + spacing > maxLineW) {
      rows.push([wd]);
      curW = ww;
    } else {
      rows[rows.length - 1].push(wd);
      curW += ww + spacing;
    }
  }

  const lineH = fontSize * 1.42;
  const baseY = h * 0.72;
  const startY = baseY - ((rows.length - 1) * lineH) / 2;

  const activeWord = state.activeWord;
  const bounce =
    state.wordProgress < 0.25
      ? 1 + (0.25 - state.wordProgress) * 0.42
      : look.anim === 'slam'
        ? 1.09
        : 1.03;

  rows.forEach((row, rIdx) => {
    const sparkleExtra =
      look.sparkle && rIdx === rows.length - 1 ? fontSize * 0.72 : 0;
    const rowWidth =
      row.reduce(
        (acc, wd, i) =>
          acc + ctx.measureText(normalizeSinhalaText(wd.text)).width + (i > 0 ? spacing : 0),
        0
      ) + sparkleExtra;
    let x = (w - rowWidth) / 2;
    const y = startY + rIdx * lineH;

    row.forEach((wd) => {
      const wordText = normalizeSinhalaText(wd.text);
      const ww = ctx.measureText(wordText).width;
      const isActive = wd === activeWord;
      const scale = isActive ? bounce : 1;

      ctx.save();
      ctx.translate(x + ww / 2, y);
      ctx.scale(scale, scale);

      if (look.pill && isActive) {
        const padX = 9 * (w / 360);
        const padY = 5 * (w / 360);
        if (look.gradientPill) {
          const g = ctx.createLinearGradient(-ww / 2 - padX, 0, ww / 2 + padX, 0);
          g.addColorStop(0, '#ec4899');
          g.addColorStop(1, '#7c3aed');
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = look.pillBg;
        }
        ctx.beginPath();
        ctx.roundRect(
          -ww / 2 - padX,
          -fontSize / 2 - padY,
          ww + padX * 2,
          fontSize + padY * 2,
          9
        );
        ctx.fill();
      }

      if (look.strokeColor !== 'none' && !(look.pill && isActive)) {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = look.strokeColor;
        ctx.lineJoin = 'round';
        ctx.strokeText(wordText, -ww / 2, 0);
      }

      if (isActive) {
        ctx.shadowColor = look.glowColor;
        ctx.shadowBlur = 16;
      }

      ctx.fillStyle = isActive ? look.activeColor : look.textColor;
      ctx.fillText(wordText, -ww / 2, 0);
      ctx.restore();

      x += ww + spacing;
    });

    if (look.sparkle && rIdx === rows.length - 1) {
      ctx.save();
      ctx.font = `${Math.round(fontSize * 0.72)}px sans-serif`;
      ctx.shadowColor = 'rgba(200,245,59,0.75)';
      ctx.shadowBlur = 10;
      ctx.fillText('✨', x - 2, y - 2);
      ctx.restore();
    }
  });

  ctx.restore();
}
