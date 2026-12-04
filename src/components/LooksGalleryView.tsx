import React, { useState } from 'react';
import { CAPTION_LOOKS } from '../constants/looks';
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
        {items.map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => onSelectLook('quick', l.id)}
            className="glass rounded-2xl p-3 text-left hover:border-[#c8f53b]/60 transition group"
          >
            <div className="aspect-[9/13] rounded-xl bg-zinc-950 border border-white/10 flex flex-col items-center justify-center p-3 relative overflow-hidden">
              <div
                className="absolute inset-0 opacity-25"
                style={{
                  background: `radial-gradient(circle at 50% 40%, ${l.active}, transparent 70%)`,
                }}
              />
              <div
                className="relative z-10 text-center sinhala-text font-bold text-base"
                style={{ transform: `rotate(${l.tilt}deg)` }}
              >
                <span style={{ color: l.text }}>ඔයාගේ </span>
                <span
                  className="px-2 py-0.5 rounded-md"
                  style={{
                    color: l.active,
                    background: l.pill ? l.bg : 'transparent',
                    textShadow: `0 0 12px ${l.glow}`,
                  }}
                >
                  video
                </span>
                <span className="block mt-0.5" style={{ color: l.text }}>
                  එකට
                </span>
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white group-hover:text-[#c8f53b] truncate">
                {l.name}
              </span>
              <span className="text-[11px] text-zinc-400 shrink-0">{l.category}</span>
            </div>
          </button>
        ))}
      </div>
    </main>
  );
};
