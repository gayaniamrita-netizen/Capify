import React, { useEffect, useState } from 'react';
import { Star, Volume2, X } from 'lucide-react';
import { normalizeSinhalaText } from '../../shared/sinhalaNormalizer';
import { transliterateSinglish } from '../utils/sinhala';
import { speakWord } from '../utils/soundEngine';
import type { CaptionWord } from '../types/capify';

interface WordPopoverProps {
  word: CaptionWord;
  anchorRect: DOMRect;
  singlishEnabled: boolean;
  onSave: (newText: string) => void;
  onNudgeTime: (deltaStart: number, deltaEnd: number) => void;
  onToggleBigWord?: () => void;
  onClose: () => void;
}

export const WordPopover: React.FC<WordPopoverProps> = ({
  word,
  anchorRect,
  singlishEnabled,
  onSave,
  onNudgeTime,
  onToggleBigWord,
  onClose,
}) => {
  const [value, setValue] = useState(() => normalizeSinhalaText(word.text));

  useEffect(() => {
    setValue(normalizeSinhalaText(word.text));
  }, [word.text]);

  const candidates = singlishEnabled ? transliterateSinglish(value) : [];
  const left = Math.min(window.innerWidth - 304, Math.max(12, anchorRect.left - 36));
  const top = Math.min(window.innerHeight - 250, Math.max(64, anchorRect.bottom + 8));

  return (
    <div
      role="dialog"
      aria-label="Edit word"
      style={{ left, top }}
      className="fixed z-[90] glass rounded-2xl p-3.5 w-72 shadow-2xl border border-[#c8f53b]/35"
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-semibold text-[#c8f53b]">
          Edit word · Singlish
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close word editor"
          className="text-zinc-400 hover:text-white p-0.5"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <input
        type="text"
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            const pick = normalizeSinhalaText(candidates[0] || value).trim();
            if (pick) onSave(pick);
          } else if (e.key === 'Escape') {
            onClose();
          }
        }}
        placeholder="Type Singlish (e.g. niyamai)..."
        className="w-full rounded-xl bg-black/70 border border-white/15 px-3 py-2 text-sm text-white sinhala-text focus:outline-none focus:border-[#c8f53b]"
      />

      {candidates.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2.5">
          {candidates.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                const clean = normalizeSinhalaText(c).trim();
                if (clean) onSave(clean);
              }}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-[#c8f53b] hover:text-black text-xs sinhala-text font-semibold transition"
            >
              {c}
            </button>
          ))}
        </div>
      )}

      {/* Word timing fine-tuning */}
      <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-[11px] text-zinc-400">
        <span className="font-mono tabular-nums">
          {word.start.toFixed(2)}s → {word.end.toFixed(2)}s
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onNudgeTime(-0.1, -0.1)}
            className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-zinc-200"
          >
            -0.1s
          </button>
          <button
            type="button"
            onClick={() => onNudgeTime(0.1, 0.1)}
            className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-zinc-200"
          >
            +0.1s
          </button>
        </div>
      </div>

      <div className="border-t border-white/10 mt-2.5 pt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => speakWord(value || word.text)}
            className="text-xs text-zinc-300 hover:text-[#c8f53b] flex items-center gap-1"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Listen</span>
          </button>
          {onToggleBigWord && (
            <button
              type="button"
              onClick={onToggleBigWord}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition ${
                word.isBigWord
                  ? 'bg-[#c8f53b]/20 border-[#c8f53b] text-[#c8f53b]'
                  : 'bg-white/5 border-white/10 text-zinc-300 hover:text-white'
              }`}
            >
              <Star className="w-3 h-3" />
              <span>Big word</span>
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            const clean = normalizeSinhalaText(value).trim();
            if (clean) onSave(clean);
          }}
          className="px-3 py-1 rounded-lg bg-[#c8f53b] text-black font-bold text-xs"
        >
          Save
        </button>
      </div>
    </div>
  );
};
