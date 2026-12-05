import React from 'react';
import { Bookmark } from 'lucide-react';
import type { ApplyScope } from '../../types/capify';

interface ApplyScopeSelectorProps {
  title: string;
  scope: ApplyScope;
  onChangeScope: (scope: ApplyScope) => void;
  onSavePreset?: () => void;
  showScope?: boolean;
}

const SCOPE_OPTIONS: { id: ApplyScope; label: string; hint: string }[] = [
  {
    id: 'all',
    label: 'All',
    hint: 'Every caption in the video will change.',
  },
  {
    id: 'caption',
    label: 'Caption',
    hint: 'Only the active caption line will change.',
  },
  {
    id: 'selected',
    label: 'Selected',
    hint: 'Only selected caption lines will change.',
  },
  {
    id: 'word',
    label: 'Word',
    hint: 'Only the selected word will change.',
  },
];

export const ApplyScopeSelector: React.FC<ApplyScopeSelectorProps> = ({
  title,
  scope,
  onChangeScope,
  onSavePreset,
  showScope = true,
}) => {
  const activeHint =
    SCOPE_OPTIONS.find((o) => o.id === scope)?.hint || SCOPE_OPTIONS[0].hint;

  return (
    <div className="px-4 pt-3.5 pb-2.5 border-b border-white/10 shrink-0 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold text-sm text-white tracking-tight">{title}</h3>
        {onSavePreset && (
          <button
            type="button"
            onClick={onSavePreset}
            title="Save current style preset"
            aria-label="Save style preset"
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition"
          >
            <Bookmark className="w-4 h-4" />
          </button>
        )}
      </div>

      {showScope && (
        <div>
          <div className="text-[11px] text-zinc-400 mb-1.5">Apply changes to</div>
          <div
            role="radiogroup"
            aria-label="Apply changes scope"
            className="grid grid-cols-4 p-0.5 rounded-full bg-black/60 border border-white/15"
          >
            {SCOPE_OPTIONS.map((opt) => {
              const active = scope === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChangeScope(opt.id)}
                  className={`py-1.5 rounded-full text-[11px] font-semibold transition ${
                    active
                      ? 'bg-[#f4f1df] text-black shadow-sm'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1.5">{activeHint}</div>
        </div>
      )}
    </div>
  );
};
