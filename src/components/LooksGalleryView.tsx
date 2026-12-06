import React, { useState } from 'react';
import { CAPTION_LOOKS } from '../constants/looks';
import { getLookDeckMedia } from '../constants/mediaAssets';
import { OptimizedImage } from './OptimizedImage';
import type { EditorMode } from '../types/capify';

interface LooksGalleryViewProps {
  onSelectLook: (mode: EditorMode, lookId: string) => void;
}

const CATEGORIES = ['All', 'Trending', 'Bold', 'Motion', 'Glow', 'Cinematic', 'Clean', 'Social'];

export const LooksGalleryView: React.FC<LooksGalleryViewProps> = ({ onSelectLook }) => {
  const [category, setCategory] = useState('All');

  const items =
    category === 'All'
      ? CAPTION_LOOKS
      : CAPTION_LOOKS.filter((l) => l.category === category);

  return (
    <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-xs font-semibold text-[#c8f53b]">Caption Looks</p>
          <h1 className="text-3xl sm:text-4xl font-bold mt-1">
            All 20 Sinhala-first caption styles
          </h1>
          <p className="text-zinc-400 text-sm mt-1">
            Tap any look to launch it directly in the editor.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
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
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {items.map((l, idx) => {
          const media = getLookDeckMedia(idx);
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => onSelectLook('quick', l.id)}
              className="glass rounded-2xl p-3 text-left hover:border-[#c8f53b]/60 transition group"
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
                <span className="text-[11px] text-zinc-400 shrink-0">{l.category}</span>
              </div>
            </button>
          );
        })}
      </div>
    </main>
  );
};
