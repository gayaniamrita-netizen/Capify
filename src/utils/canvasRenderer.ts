import { CAPTION_LOOKS } from '../constants/looks';
import { canDrawVideoFrame } from './captions';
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
  bgOverride: 'green' | 'blue' | null = null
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
    !hasVisualVideo;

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
    if (!bgOverride && !hasVisualVideo) {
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
