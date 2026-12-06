import React, { useState } from 'react';
import { FileUp, Video } from 'lucide-react';
import { parseScriptOrSubtitles } from '../utils/sinhala';
import type { CaptionLine } from '../types/capify';

interface ScriptViewProps {
  onGenerateProject: (
    lines: CaptionLine[],
    title: string,
    videoUrl?: string,
    mediaFile?: File
  ) => void;
  onToast: (msg: string, type?: 'info' | 'error') => void;
}

export const ScriptView: React.FC<ScriptViewProps> = ({ onGenerateProject, onToast }) => {
  const [scriptText, setScriptText] = useState('');
  const [wordsPerLine, setWordsPerLine] = useState(4);
  const [pace, setPace] = useState(0.42);
  const [videoUrl, setVideoUrl] = useState<string | undefined>(undefined);
  const [videoFile, setVideoFile] = useState<File | undefined>(undefined);
  const [videoLabel, setVideoLabel] = useState('Use sample scene');

  const fillSample = () => {
    setScriptText(
      'ආයුබෝවන් ඔයාලට!\nඅද අපි අලුත් recipe එකක් හදමු.\nගෙදර තියෙන දේවල් විතරයි.\nඑහෙනම් බලමු කොහොමද හදන්නේ කියලා.'
    );
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setScriptText(String(reader.result || ''));
      onToast(`Imported ${file.name}`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleVideoAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVideoUrl(URL.createObjectURL(file));
    setVideoFile(file);
    setVideoLabel(file.name);
    e.target.value = '';
  };

  const handleSubmit = () => {
    if (!scriptText.trim()) {
      onToast('Please paste a script or import an SRT/VTT/TXT file first', 'error');
      return;
    }
    const lines = parseScriptOrSubtitles(scriptText, wordsPerLine, pace);
    if (!lines.length) {
      onToast('Could not parse any words from the script', 'error');
      return;
    }
    const cleanTitle = videoFile
      ? videoFile.name.replace(/\.[^/.]+$/, '') || 'Script project'
      : 'Script project';
    onGenerateProject(lines, cleanTitle, videoUrl, videoFile);
  };

  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 py-10">
      <div className="mb-8">
        <p className="text-xs font-semibold text-[#c8f53b] mb-2">No key needed</p>
        <h1 className="text-3xl sm:text-4xl font-bold">Script to captions</h1>
        <p className="text-zinc-400 text-sm sm:text-base mt-2">
          Paste your Sinhala, English, or Singlish script—or import an{' '}
          <code className="text-white">.srt</code>, <code className="text-white">.vtt</code>, or{' '}
          <code className="text-white">.txt</code> file. Capify splits and times every word
          automatically.
        </p>
      </div>

      <div className="glass rounded-3xl p-5 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label htmlFor="script-input-area" className="text-sm font-semibold text-zinc-200">
            Paste script or subtitle file
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fillSample}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-[#c8f53b] font-medium"
            >
              Load sample script
            </button>
            <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium flex items-center gap-1.5">
              <FileUp className="w-3.5 h-3.5" />
              <span>Import .SRT / .VTT / .TXT</span>
              <input
                type="file"
                accept=".srt,.vtt,.txt"
                className="hidden"
                onChange={handleFileImport}
              />
            </label>
          </div>
        </div>

        <textarea
          id="script-input-area"
          rows={8}
          value={scriptText}
          onChange={(e) => setScriptText(e.target.value)}
          placeholder="ආයුබෝවන් ඔයාලට! අද අපි අලුත් recipe එකක් හදමු. ගෙදර තියෙන දේවල් විතරයි..."
          className="w-full rounded-2xl bg-black/60 border border-white/10 p-4 text-sm sm:text-base sinhala-text text-white placeholder-zinc-500 focus:outline-none focus:border-[#c8f53b]"
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="script-words-per-line"
              className="block text-xs text-zinc-400 mb-1.5"
            >
              Words per line
            </label>
            <select
              id="script-words-per-line"
              value={wordsPerLine}
              onChange={(e) => setWordsPerLine(Number(e.target.value))}
              className="w-full rounded-xl bg-black/60 border border-white/10 px-3 py-2.5 text-sm text-white"
            >
              <option value={3}>3 words (Fast TikTok)</option>
              <option value={4}>4 words (Balanced)</option>
              <option value={6}>6 words (YouTube / Reels)</option>
            </select>
          </div>
          <div>
            <label htmlFor="script-pace" className="block text-xs text-zinc-400 mb-1.5">
              Speaking pace
            </label>
            <select
              id="script-pace"
              value={pace}
              onChange={(e) => setPace(Number(e.target.value))}
              className="w-full rounded-xl bg-black/60 border border-white/10 px-3 py-2.5 text-sm text-white"
            >
              <option value={0.32}>Fast (0.32s / word)</option>
              <option value={0.42}>Natural (0.42s / word)</option>
              <option value={0.55}>Relaxed (0.55s / word)</option>
            </select>
          </div>
          <div>
            <span className="block text-xs text-zinc-400 mb-1.5">Attach video (optional)</span>
            <label className="cursor-pointer w-full rounded-xl bg-black/60 border border-white/10 px-3 py-2.5 text-sm text-zinc-300 hover:border-[#c8f53b] flex items-center justify-between gap-2">
              <span className="truncate">{videoLabel}</span>
              <Video className="w-4 h-4 text-[#c8f53b] shrink-0" />
              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={handleVideoAttach}
              />
            </label>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSubmit}
          className="w-full py-3.5 rounded-full bg-[#c8f53b] text-black font-bold text-sm sm:text-base hover:brightness-105 transition lime-glow"
        >
          Time every word &amp; Open Editor →
        </button>
      </div>
    </main>
  );
};
