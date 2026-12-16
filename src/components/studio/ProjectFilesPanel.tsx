import React, { useState } from 'react';
import {
  AudioLines,
  Film,
  KeyRound,
  Mic,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud,
  UserCheck,
} from 'lucide-react';
import { normalizeSinhalaText } from '../../../shared/sinhalaNormalizer';
import { SITE_MEDIA } from '../../constants/mediaAssets';
import {
  DEFAULT_FIX_SINHALA_GEMINI_MODEL,
  GEMINI_FIX_SINHALA_MODELS,
  getGeminiModelDisplayLabel,
} from '../../utils/aiProviderConfig';
import {
  findActiveCaptionLineIndex,
  resolveActiveWordIndexInLine,
} from '../../utils/captions';
import { formatTime } from '../../utils/sinhala';
import type { CaptionLine, Project } from '../../types/capify';

interface ProjectFilesPanelProps {
  project: Project;
  duration: number;
  selectedLineId: string;
  currentTime: number;
  singlishEnabled: boolean;
  searchQuery: string;
  hasVideoTrack: boolean;
  hasAudioTrack: boolean;
  videoThumbnailUrl?: string;
  videoUrl?: string | null;
  videoFileName?: string;
  audioFileName?: string;
  mediaFileName?: string;
  onSearchChange: (q: string) => void;
  onToggleSinglish: (v: boolean) => void;
  onImportMediaFile: (file: File) => void;
  onImportVideoFile?: (file: File) => void;
  onImportAudioFile?: (file: File) => void;
  onRemoveVideoTrack?: () => void;
  onSelectLine: (id: string) => void;
  onSeekTo: (t: number) => void;
  onToggleBehindPerson: (lineId: string) => void;
  onDeleteLine: (lineId: string) => void;
  onAddLine: () => void;
  onOpenLive: () => void;
  onFixSinhala?: () => void;
  fixingSinhala?: boolean;
  fixSinhalaModel?: string;
  isGeminiActive?: boolean;
  onChangeFixSinhalaModel?: (model: string) => void;
  onOpenAiSettings?: () => void;
  onClickWord: (lineId: string, wordIdx: number, rect: DOMRect) => void;
}

export const ProjectFilesPanel: React.FC<ProjectFilesPanelProps> = ({
  project,
  duration,
  selectedLineId,
  currentTime,
  singlishEnabled,
  searchQuery,
  hasVideoTrack,
  hasAudioTrack,
  videoThumbnailUrl,
  videoUrl,
  videoFileName,
  audioFileName,
  mediaFileName,
  onSearchChange,
  onToggleSinglish,
  onImportMediaFile,
  onImportVideoFile,
  onImportAudioFile,
  onRemoveVideoTrack,
  onSelectLine,
  onSeekTo,
  onToggleBehindPerson,
  onDeleteLine,
  onAddLine,
  onOpenLive,
  onFixSinhala,
  fixingSinhala = false,
  fixSinhalaModel = DEFAULT_FIX_SINHALA_GEMINI_MODEL,
  isGeminiActive = true,
  onChangeFixSinhalaModel,
  onOpenAiSettings,
  onClickWord,
}) => {
  const [rightTab, setRightTab] = useState<'captions' | 'files'>('captions');
  const isAudioOnly = hasAudioTrack && !hasVideoTrack;
  const wordCount = project.lines.reduce((a, l) => a + l.words.length, 0);
  const activeLineId =
    project.lines[findActiveCaptionLineIndex(project.lines, currentTime)]?.id || null;
  const filtered: CaptionLine[] = searchQuery
    ? project.lines.filter((l) =>
        l.words.some((w) =>
          w.text.toLowerCase().includes(searchQuery.toLowerCase())
        )
      )
    : project.lines;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Compact Project files bar matching Studio right column */}
      <div className="p-3 border-b border-white/10 bg-[#0c0c0f] shrink-0 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-white">Project files</span>
          <div className="flex items-center gap-1 p-0.5 rounded-full bg-black border border-white/10 text-[10px]">
            <button
              type="button"
              onClick={() => setRightTab('captions')}
              className={`px-2 py-0.5 rounded-full font-semibold ${
                rightTab === 'captions'
                  ? 'bg-[#c8f53b] text-black'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Captions
            </button>
            <button
              type="button"
              onClick={() => setRightTab('files')}
              className={`px-2 py-0.5 rounded-full font-semibold ${
                rightTab === 'files'
                  ? 'bg-[#c8f53b] text-black'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Files
            </button>
          </div>
        </div>

        <div className="flex items-stretch gap-2">
          <div className="relative w-24 h-16 rounded-xl overflow-hidden border border-white/15 shrink-0 bg-black flex items-center justify-center">
            {videoThumbnailUrl && hasVideoTrack ? (
              <img
                src={videoThumbnailUrl}
                alt={videoFileName || mediaFileName || project.name}
                className="w-full h-full object-cover"
              />
            ) : videoUrl && hasVideoTrack ? (
              <video
                src={videoUrl}
                muted
                playsInline
                preload="metadata"
                className="w-full h-full object-cover"
              />
            ) : isAudioOnly ? (
              <div className="w-full h-full flex flex-col items-center justify-start pt-2 bg-[#c8f53b]/10 text-[#c8f53b]">
                <AudioLines className="w-4 h-4" />
                <span className="text-[9px] font-bold tracking-wider mt-0.5">AUDIO</span>
              </div>
            ) : (
              <img
                src={SITE_MEDIA.heroKitchen.webp}
                alt={project.name}
                className="w-full h-full object-cover"
              />
            )}
            <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-[9px] font-mono text-white">
              {formatTime(duration)}
            </span>
          </div>

          <label className="flex-1 cursor-pointer rounded-xl border border-dashed border-white/20 hover:border-[#c8f53b] bg-white/[0.02] px-2.5 py-2 flex flex-col items-center justify-center text-center transition">
            <UploadCloud className="w-4 h-4 text-[#c8f53b] mb-1" />
            <span className="text-[11px] font-medium text-zinc-200 leading-tight">
              {isAudioOnly
                ? 'Add background video'
                : hasVideoTrack
                  ? 'Replace video or audio'
                  : 'Import videos or sounds'}
            </span>
            <input
              type="file"
              accept={isAudioOnly ? 'video/*' : 'video/*,audio/*'}
              data-testid="panel-add-media-input"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  if (isAudioOnly && onImportVideoFile) {
                    onImportVideoFile(f);
                  } else {
                    onImportMediaFile(f);
                  }
                }
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {rightTab === 'files' ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* Video Track Card */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5 text-[#c8f53b]" />
                <span>Video track</span>
              </span>
              {hasVideoTrack && onRemoveVideoTrack && (
                <button
                  type="button"
                  onClick={onRemoveVideoTrack}
                  className="text-[11px] text-zinc-400 hover:text-red-400"
                >
                  Remove
                </button>
              )}
            </div>
            <div className="text-[11px] text-zinc-400 truncate">
              {hasVideoTrack
                ? videoFileName || mediaFileName || 'Attached video'
                : isAudioOnly
                  ? 'No video attached yet — captions use audio track'
                  : 'Using sample preview background'}
            </div>
            <label className="cursor-pointer w-full py-2 rounded-lg bg-[#c8f53b]/15 hover:bg-[#c8f53b] text-[#c8f53b] hover:text-black border border-[#c8f53b]/35 text-xs font-bold flex items-center justify-center gap-1.5 transition">
              <Plus className="w-3.5 h-3.5" />
              <span>{hasVideoTrack ? 'Replace video' : 'Add video'}</span>
              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) (onImportVideoFile || onImportMediaFile)(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {/* Audio Track Card */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <AudioLines className="w-3.5 h-3.5 text-[#c8f53b]" />
              <span>Audio track</span>
            </div>
            <div className="text-[11px] text-zinc-400 truncate">
              {hasAudioTrack
                ? audioFileName || mediaFileName || 'Uploaded audio track'
                : hasVideoTrack
                  ? 'Using embedded video audio'
                  : `${project.aspectRatio} · ${formatTime(duration)} · ${project.lines.length} caption lines`}
            </div>
            <label className="cursor-pointer w-full py-2 rounded-lg bg-white/[0.06] hover:bg-white/15 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-1.5 transition">
              <UploadCloud className="w-3.5 h-3.5 text-[#c8f53b]" />
              <span>{hasAudioTrack ? 'Replace audio track' : 'Add audio track'}</span>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) (onImportAudioFile || onImportMediaFile)(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <button
            type="button"
            onClick={onOpenLive}
            className="w-full py-2.5 rounded-xl bg-white/[0.06] hover:bg-[#c8f53b] hover:text-black text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Record new audio track</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="font-bold text-xs flex items-center gap-1.5 min-w-0">
              <span>Captions</span>
              <span className="text-[11px] font-normal text-zinc-400 tabular-nums whitespace-nowrap">
                {project.lines.length}L · {wordCount}W
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {onFixSinhala && (
                <button
                  type="button"
                  data-testid="fix-sinhala-btn"
                  onClick={onFixSinhala}
                  disabled={fixingSinhala || project.lines.length === 0}
                  title={`Fix Sinhala Unicode & grammar (${getGeminiModelDisplayLabel(fixSinhalaModel)})`}
                  className="px-2 py-1 rounded-lg bg-[#c8f53b]/15 hover:bg-[#c8f53b] text-[#c8f53b] hover:text-black border border-[#c8f53b]/30 text-[11px] font-semibold transition flex items-center gap-1 whitespace-nowrap disabled:opacity-45"
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>{fixingSinhala ? 'Fixing...' : 'Fix Sinhala'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenLive}
                title="Open Live Mic Transcribe"
                className="px-2 py-1 rounded-lg bg-white/10 hover:bg-[#c8f53b] hover:text-black text-[11px] font-semibold transition flex items-center gap-1 whitespace-nowrap"
              >
                <Mic className="w-3 h-3 shrink-0" />
                <span>Mic</span>
              </button>
              <button
                type="button"
                onClick={onAddLine}
                className="px-2 py-1 rounded-lg bg-white/10 hover:bg-[#c8f53b] hover:text-black text-[11px] font-semibold transition flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3 h-3 shrink-0" />
                <span>Line</span>
              </button>
            </div>
          </div>

          <div className="px-3.5 py-2 border-b border-white/10 bg-black/30 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={singlishEnabled}
                  onChange={(e) => onToggleSinglish(e.target.checked)}
                  className="accent-[#c8f53b] w-3.5 h-3.5"
                />
                <span className="text-[11px] font-medium text-zinc-200">
                  Singlish typing
                </span>
              </label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search..."
                className="w-24 rounded-lg bg-black/60 border border-white/10 px-2 py-1 text-[11px] text-white focus:outline-none focus:border-[#c8f53b]"
              />
            </div>

            {isGeminiActive && onChangeFixSinhalaModel && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
                <span className="text-[10px] text-zinc-400 shrink-0">
                  Fix Sinhala AI
                </span>
                <div className="flex items-center gap-1.5 min-w-0 flex-1 justify-end">
                  <select
                    data-testid="fix-sinhala-model-select"
                    aria-label="Fix Sinhala Gemini model"
                    value={fixSinhalaModel}
                    onChange={(e) => onChangeFixSinhalaModel(e.target.value)}
                    className="max-w-[160px] rounded-md bg-black/70 border border-white/15 px-2 py-1 text-[10px] font-medium text-[#c8f53b] focus:outline-none focus:border-[#c8f53b] truncate"
                  >
                    {GEMINI_FIX_SINHALA_MODELS.map((m) => (
                      <option key={m.id} value={m.id} className="text-white bg-zinc-900">
                        {m.shortLabel}
                      </option>
                    ))}
                    {!GEMINI_FIX_SINHALA_MODELS.some((m) => m.id === fixSinhalaModel) && (
                      <option value={fixSinhalaModel} className="text-white bg-zinc-900">
                        {fixSinhalaModel}
                      </option>
                    )}
                  </select>
                  {onOpenAiSettings && (
                    <button
                      type="button"
                      onClick={onOpenAiSettings}
                      title="Configure all Gemini models"
                      className="px-1.5 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] text-zinc-300 hover:text-white inline-flex items-center gap-1 shrink-0"
                    >
                      <KeyRound className="w-2.5 h-2.5 text-[#c8f53b]" />
                      <span>All AI</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {filtered.map((line, idx) => {
              const start = line.words[0]?.start ?? 0;
              const end = line.words[line.words.length - 1]?.end ?? 0;
              const isSel = selectedLineId === line.id;
              return (
                <div
                  key={line.id}
                  className={`rounded-xl p-2.5 border transition ${
                    isSel
                      ? 'border-[#c8f53b]/60 bg-[#c8f53b]/[0.06]'
                      : 'border-white/10 bg-white/[0.02] hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectLine(line.id);
                        onSeekTo(start + 0.05);
                      }}
                      className="font-mono font-semibold text-zinc-300 hover:text-[#c8f53b] tabular-nums"
                    >
                      {String(idx + 1).padStart(2, '0')} · {formatTime(start)} →{' '}
                      {formatTime(end)}
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleBehindPerson(line.id)}
                        title="Text behind person"
                        className={`p-1 rounded hover:bg-white/10 ${
                          line.behindPerson ? 'text-[#c8f53b]' : 'text-zinc-500'
                        }`}
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLine(line.id)}
                        aria-label={`Delete line ${idx + 1}`}
                        className="p-1 rounded hover:bg-red-500/20 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(() => {
                      const activeIdx =
                        line.id === activeLineId
                          ? resolveActiveWordIndexInLine(line.words, currentTime)
                          : -1;
                      return line.words.map((w, wIdx) => {
                        const isActiveWord = wIdx === activeIdx;
                      return (
                        <button
                          key={`${line.id}-${wIdx}`}
                          type="button"
                          onClick={(ev) => {
                            onSelectLine(line.id);
                            onSeekTo(w.start + 0.02);
                            onClickWord(
                              line.id,
                              wIdx,
                              ev.currentTarget.getBoundingClientRect()
                            );
                          }}
                          className={`px-2 py-0.5 rounded-md text-sm sinhala-text transition ${
                            isActiveWord
                              ? 'bg-[#c8f53b] text-black font-bold'
                              : w.isBigWord
                                ? 'bg-teal-400/20 text-teal-200 border border-teal-400/40 font-semibold'
                                : 'bg-white/5 text-white hover:bg-white/15'
                          }`}
                        >
                          {normalizeSinhalaText(w.text)}
                        </button>
                      );
                      });
                    })()}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
