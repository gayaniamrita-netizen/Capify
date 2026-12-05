import { CAPTION_LOOKS } from '../constants/looks';
import { canDrawVideoFrame } from './captions';
import type { HeroLookPreset, HeroPreviewState } from './heroPreviewTimeline';
import type { CaptionWord, Project, ProjectStyle } from '../types/capify';

export interface RenderCaptionStyle extends ProjectStyle {
  tilt?: number;
  anim?: 'pop' | 'glow' | 'slide' | 'rise' | 'slam';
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
  overrideVerticalPos?: number
) {
  if (!words || !words.length) return;
  ctx.save();
  const fontSize = Math.round((style.fontSize || 34) * (w / 540));
  ctx.font = `800 ${fontSize}px "${style.fontFamily || 'Noto Sans Sinhala'}", sans-serif`;
  ctx.textBaseline = 'middle';

  const spacing = (style.wordSpacing || 10) * (w / 540);
  const maxLineW = w * 0.84;
  const rows: CaptionWord[][] = [[]];
  let curW = 0;

  for (const word of words) {
    const ww = ctx.measureText(word.text).width;
    if (rows[rows.length - 1].length > 0 && curW + ww + spacing > maxLineW) {
      rows.push([word]);
      curW = ww;
    } else {
      rows[rows.length - 1].push(word);
      curW += ww + spacing;
    }
  }

  const vPos = overrideVerticalPos ?? style.verticalPos ?? 74;
  const baseY = h * (vPos / 100);
  const lineH = fontSize * 1.45;
  const startY = baseY - ((rows.length - 1) * lineH) / 2;

  if (style.tilt) {
    ctx.translate(w / 2, baseY);
    ctx.rotate((style.tilt * Math.PI) / 180);
    ctx.translate(-w / 2, -baseY);
  }

  rows.forEach((row, rIdx) => {
    const rowWidth = row.reduce(
      (acc, wd, i) => acc + ctx.measureText(wd.text).width + (i > 0 ? spacing : 0),
      0
    );
    let x = (w - rowWidth) / 2;
    const y = startY + rIdx * lineH;

    row.forEach((wd) => {
      const ww = ctx.measureText(wd.text).width;
      const isActive = style.wordTiming
        ? time >= wd.start && time <= wd.end
        : true;
      const scale =
        isActive && style.anim === 'slam'
          ? 1.12
          : isActive && style.anim === 'pop'
            ? 1.06
            : 1;

      ctx.save();
      ctx.translate(x + ww / 2, y);
      ctx.scale(scale, scale);

      if (style.bgEnabled && (isActive || !style.wordTiming)) {
        const padX = 10 * (w / 540);
        const padY = 6 * (w / 540);
        ctx.fillStyle = style.bgColor || '#7c3aed';
        ctx.beginPath();
        ctx.roundRect(
          -ww / 2 - padX,
          -fontSize / 2 - padY,
          ww + padX * 2,
          fontSize + padY * 2,
          style.bgRadius || 10
        );
        ctx.fill();
      }

      if (style.glowEnabled && isActive) {
        ctx.shadowColor = style.activeColor || '#c8f53b';
        ctx.shadowBlur = style.glowIntensity || 18;
      }

      if (style.strokeWidth > 0 && !style.bgEnabled) {
        ctx.lineWidth = style.strokeWidth * 2;
        ctx.strokeStyle = '#000000';
        ctx.lineJoin = 'round';
        ctx.strokeText(wd.text, -ww / 2, 0);
      }

      ctx.fillStyle = isActive
        ? style.activeColor || '#c8f53b'
        : style.textColor || '#ffffff';
      ctx.fillText(wd.text, -ww / 2, 0);
      ctx.restore();

      x += ww + spacing;
    });
  });

  ctx.restore();
}

export function drawEditorFrame(
  canvas: HTMLCanvasElement,
  project: Project,
  time: number,
  videoEl: HTMLVideoElement | null,
  hasVideoFile: boolean,
  bgOverride: 'green' | 'blue' | null = null,
  sampleBgImage: HTMLImageElement | null = null
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;

  const hasVisualVideo = Boolean(
    videoEl &&
      canDrawVideoFrame(
        hasVideoFile,
        videoEl.readyState,
        videoEl.videoWidth,
        videoEl.videoHeight
      )
  );

  if (bgOverride === 'green') {
    ctx.fillStyle = '#00b140';
    ctx.fillRect(0, 0, w, h);
  } else if (bgOverride === 'blue') {
    ctx.fillStyle = '#0047bb';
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
  } else if (sampleBgImage && sampleBgImage.complete && sampleBgImage.naturalWidth > 0) {
    drawHeroCookingScene(ctx, w, h, time, sampleBgImage);
  } else {
    drawStylizedScene(ctx, w, h, time, false);
  }

  const activePrimaryLine = project.lines.find((l) => {
    const s = l.words[0]?.start ?? 0;
    const e = l.words[l.words.length - 1]?.end ?? 0;
    return time >= s && time <= e + 0.15;
  });

  const look = CAPTION_LOOKS.find((x) => x.id === project.lookId) || CAPTION_LOOKS[0];
  const renderStyle: RenderCaptionStyle = {
    ...project.style,
    tilt: look.tilt,
    anim: look.anim,
  };

  const behindActive =
    activePrimaryLine &&
    (project.style.behindPerson || activePrimaryLine.behindPerson) &&
    !bgOverride &&
    !hasVisualVideo &&
    !(sampleBgImage && sampleBgImage.complete && sampleBgImage.naturalWidth > 0);

  if (behindActive && activePrimaryLine) {
    drawCaptionLineOnCanvas(ctx, w, h, activePrimaryLine.words, time, renderStyle);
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
      !bgOverride &&
      !hasVisualVideo &&
      !(sampleBgImage && sampleBgImage.complete && sampleBgImage.naturalWidth > 0)
    ) {
      drawStylizedScene(ctx, w, h, time, true);
    }
    if (activePrimaryLine) {
      drawCaptionLineOnCanvas(ctx, w, h, activePrimaryLine.words, time, renderStyle);
    }
  }

  // Render additional visible caption layers (e.g. translated English subtitles)
  if (project.layers && project.layers.length > 1) {
    project.layers.slice(1).forEach((layer, idx) => {
      if (!layer.visible) return;
      const layerLine = layer.lines.find((l) => {
        const s = l.words[0]?.start ?? 0;
        const e = l.words[l.words.length - 1]?.end ?? 0;
        return time >= s && time <= e + 0.15;
      });
      if (layerLine) {
        drawCaptionLineOnCanvas(
          ctx,
          w,
          h,
          layerLine.words,
          time,
          {
            ...renderStyle,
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
    ctx.save();
    ctx.font = `700 ${Math.round(22 * (w / 540))}px "Plus Jakarta Sans", "Noto Sans Sinhala", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 10;
    ctx.fillText(
      project.style.customText,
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

  // Subtle tile backsplash & upper cabinet depth
  ctx.fillStyle = 'rgba(18, 17, 15, 0.58)';
  ctx.fillRect(0, 0, w * 0.27, h * 0.43);
  ctx.fillRect(w * 0.74, 0, w * 0.26, h * 0.4);
  ctx.strokeStyle = 'rgba(255, 224, 178, 0.045)';
  ctx.lineWidth = 1;
  for (let row = 1; row <= 5; row++) {
    const gy = h * (0.12 + row * 0.075);
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  // Kitchen utensil rail & hanging copper/dark pans behind cook
  ctx.strokeStyle = 'rgba(212, 185, 148, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.08, h * 0.25);
  ctx.lineTo(w * 0.34, h * 0.25);
  ctx.stroke();
  [0.14, 0.22, 0.29].forEach((rx, idx) => {
    ctx.fillStyle = 'rgba(24, 24, 27, 0.75)';
    ctx.fillRect(w * rx - 1.5, h * 0.25, 3, h * (0.06 + idx * 0.012));
    ctx.beginPath();
    ctx.arc(w * rx, h * (0.33 + idx * 0.014), idx === 1 ? 10 : 7, 0, Math.PI * 2);
    ctx.fill();
  });

  // Soft warm overhead pendant lamp & counter key light
  const swayX = Math.sin(t * 0.55) * 5;
  const lampGlow = ctx.createRadialGradient(
    w * 0.54 + swayX,
    h * 0.14,
    8,
    w * 0.54 + swayX,
    h * 0.22,
    w * 0.72
  );
  lampGlow.addColorStop(0, 'rgba(255, 222, 160, 0.38)');
  lampGlow.addColorStop(0.42, 'rgba(234, 179, 98, 0.16)');
  lampGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = lampGlow;
  ctx.fillRect(0, 0, w, h * 0.65);

  // Subtle ambient bokeh lights on right shelf
  [
    { bx: w * 0.84, by: h * 0.24, br: 12 },
    { bx: w * 0.9, by: h * 0.29, br: 8 },
  ].forEach((b) => {
    const bg = ctx.createRadialGradient(b.bx, b.by, 1, b.bx, b.by, b.br);
    bg.addColorStop(0, 'rgba(255, 214, 140, 0.35)');
    bg.addColorStop(1, 'rgba(255, 214, 140, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(b.bx, b.by, b.br, 0, Math.PI * 2);
    ctx.fill();
  });

  // Gentle breathing & natural prep motion for the cook
  const breathY = Math.sin(t * 1.9) * 2.2;
  const handShift = Math.sin(t * 3.1) * 6;
  const cx = w * 0.56;

  // Sculpted shoulder hair wave & crown
  ctx.fillStyle = '#171210';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.295 + breathY, w * 0.125, w * 0.145, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx - w * 0.085, h * 0.355 + breathY, w * 0.055, w * 0.09, 0.22, 0, Math.PI * 2);
  ctx.ellipse(cx + w * 0.085, h * 0.355 + breathY, w * 0.055, w * 0.09, -0.22, 0, Math.PI * 2);
  ctx.fill();

  // Warm neck & chin shadow
  ctx.fillStyle = '#8b5a3d';
  ctx.beginPath();
  ctx.roundRect(cx - w * 0.038, h * 0.36 + breathY, w * 0.076, w * 0.09, 10);
  ctx.fill();

  // Olive-emerald casual t-shirt / apron torso
  const shirtGrad = ctx.createLinearGradient(cx - w * 0.25, h * 0.39, cx + w * 0.25, h * 0.63);
  shirtGrad.addColorStop(0, '#3e5a44');
  shirtGrad.addColorStop(0.55, '#2b4030');
  shirtGrad.addColorStop(1, '#1a271d');
  ctx.fillStyle = shirtGrad;
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.51 + breathY, w * 0.23, w * 0.155, 0, Math.PI, 0, false);
  ctx.lineTo(cx + w * 0.23, h * 0.61);
  ctx.lineTo(cx - w * 0.23, h * 0.61);
  ctx.closePath();
  ctx.fill();

  // Warm dark apron bib & straps over olive shirt
  ctx.fillStyle = 'rgba(18, 22, 19, 0.72)';
  ctx.beginPath();
  ctx.roundRect(cx - w * 0.13, h * 0.445 + breathY, w * 0.26, h * 0.16, 10);
  ctx.fill();

  // Soft portrait face with warm rim lighting
  const skinGrad = ctx.createRadialGradient(
    cx - 5,
    h * 0.295 + breathY,
    4,
    cx,
    h * 0.305 + breathY,
    w * 0.105
  );
  skinGrad.addColorStop(0, '#d2946d');
  skinGrad.addColorStop(0.72, '#a66f4d');
  skinGrad.addColorStop(1, '#73482f');
  ctx.fillStyle = skinGrad;
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.305 + breathY, w * 0.082, w * 0.102, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft hair bangs sweep
  ctx.fillStyle = '#171210';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.245 + breathY, w * 0.086, w * 0.048, -0.08, Math.PI, 0, false);
  ctx.fill();

  // Forearms & gesturing hands prepping over the cutting board
  ctx.fillStyle = '#b47a57';
  ctx.beginPath();
  ctx.roundRect(cx - w * 0.2 + handShift * 0.45, h * 0.495 + breathY, w * 0.14, w * 0.048, 12);
  ctx.roundRect(cx + w * 0.05 - handShift * 0.45, h * 0.488 + breathY, w * 0.14, w * 0.048, 12);
  ctx.fill();

  // Warm wooden kitchen counter positioned right in lower-middle frame (above caption strip)
  const woodGrad = ctx.createLinearGradient(0, h * 0.56, 0, h * 0.78);
  woodGrad.addColorStop(0, '#785136');
  woodGrad.addColorStop(0.35, '#523623');
  woodGrad.addColorStop(1, '#1d140e');
  ctx.fillStyle = woodGrad;
  ctx.fillRect(0, h * 0.56, w, h * 0.44);

  // Wooden cutting board + chopped red onions/shallots & fresh green herbs
  ctx.fillStyle = '#9c6b45';
  ctx.beginPath();
  ctx.roundRect(w * 0.29, h * 0.57, w * 0.46, h * 0.058, 9);
  ctx.fill();

  ctx.fillStyle = 'rgba(229, 224, 216, 0.9)';
  ctx.beginPath();
  ctx.ellipse(w * 0.64, h * 0.585, w * 0.072, h * 0.019, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#a855f7';
  ctx.beginPath();
  ctx.arc(w * 0.41, h * 0.59, 4, 0, Math.PI * 2);
  ctx.arc(w * 0.445, h * 0.595, 3.5, 0, Math.PI * 2);
  ctx.arc(w * 0.47, h * 0.587, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.arc(w * 0.51, h * 0.592, 3, 0, Math.PI * 2);
  ctx.arc(w * 0.535, h * 0.588, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Skillet / pan on left with subtle animated steam wisps
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.ellipse(w * 0.16, h * 0.595, w * 0.105, h * 0.023, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3f3f46';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(w * 0.07, h * 0.595);
  ctx.lineTo(w * 0.01, h * 0.61);
  ctx.stroke();

  for (let s = 0; s < 3; s++) {
    const phase = (t * 0.9 + s * 0.35) % 1;
    const sx = w * (0.13 + s * 0.03) + Math.sin(t * 2.5 + s) * 4;
    const sy = h * 0.57 - phase * 26;
    ctx.fillStyle = `rgba(255, 255, 255, ${(1 - phase) * 0.14})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 4 + phase * 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Deep bottom gradient scrim so Sinhala captions read cleanly above the strip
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

  const spacing = Math.round(8 * (w / 360));
  const maxLineW = w * 0.84;
  const rows: CaptionWord[][] = [[]];
  let curW = 0;

  for (const wd of words) {
    const ww = ctx.measureText(wd.text).width;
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
        (acc, wd, i) => acc + ctx.measureText(wd.text).width + (i > 0 ? spacing : 0),
        0
      ) + sparkleExtra;
    let x = (w - rowWidth) / 2;
    const y = startY + rIdx * lineH;

    row.forEach((wd) => {
      const ww = ctx.measureText(wd.text).width;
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

      // Draw crisp black outline without glow bleed, then apply highlight glow on fill
      if (look.strokeColor !== 'none' && !(look.pill && isActive)) {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = look.strokeColor;
        ctx.lineJoin = 'round';
        ctx.strokeText(wd.text, -ww / 2, 0);
      }

      if (isActive) {
        ctx.shadowColor = look.glowColor;
        ctx.shadowBlur = 16;
      }

      ctx.fillStyle = isActive ? look.activeColor : look.textColor;
      ctx.fillText(wd.text, -ww / 2, 0);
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
