import React from 'react';
import { normalizeSinhalaText } from '../../../shared/sinhalaNormalizer';
import { applyTextCasing, captionStyleToCss } from '../../utils/captionStyleSchema';
import type { CaptionStyleSchema, CaptionWord } from '../../types/capify';

interface LiveCaptionOverlayProps {
  schema: CaptionStyleSchema;
  words: CaptionWord[];
  activeWordIndex: number;
  previewScale?: number;
}

export const LiveCaptionOverlay: React.FC<LiveCaptionOverlayProps> = ({
  schema,
  words,
  activeWordIndex,
  previewScale = 0.62,
}) => {
  if (!words.length) return null;

  const chunkSize = Math.max(1, Math.min(8, Math.round(schema.layout.wordsPerChunk || 4)));
  const clampedActive = Math.max(0, Math.min(words.length - 1, activeWordIndex));
  const chunkStart = Math.floor(clampedActive / chunkSize) * chunkSize;
  const visibleWords = words.slice(chunkStart, chunkStart + chunkSize);

  const rotate = schema.layout.rotateDeg ?? 0;
  const opacity = Math.max(0.2, Math.min(1, (schema.layout.opacity ?? 100) / 100));
  const maxWidthPct = Math.max(35, Math.min(98, schema.layout.maxWidthPercent ?? 84));
  const posX = Math.max(10, Math.min(90, schema.layout.positionX ?? 50));
  const posY = Math.max(10, Math.min(92, schema.layout.positionY ?? 72));

  const animClass =
    schema.animation.type === 'fade-up' || schema.animation.type === 'rise'
      ? 'translate-y-0 opacity-100'
      : '';

  return (
    <div
      data-testid="live-caption-overlay"
      className={`pointer-events-none absolute z-20 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center ${animClass}`}
      style={{
        left: `${posX}%`,
        top: `${posY}%`,
        width: `${maxWidthPct}%`,
        opacity,
        transform: `translate(-50%, -50%) rotate(${rotate}deg)`,
      }}
    >
      {visibleWords.map((wd, idx) => {
        const globalIdx = chunkStart + idx;
        const isActive = globalIdx === clampedActive;
        const isEmph = Boolean(wd.emphasized ?? wd.isBigWord);
        const cleanText = applyTextCasing(
          normalizeSinhalaText(wd.text),
          schema.textCase
        );
        const wordCss = captionStyleToCss(schema, {
          wordText: cleanText,
          isActive,
          isEmphasized: isEmph,
          scale: previewScale,
        });

        return (
          <span
            key={`${wd.text}_${globalIdx}`}
            data-active-word={isActive ? 'true' : 'false'}
            style={wordCss}
          >
            {cleanText}
          </span>
        );
      })}
    </div>
  );
};
