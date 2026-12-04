import React, { useEffect, useState } from 'react';
import { AlertCircle, KeyRound, Loader2, X } from 'lucide-react';
import { buildProviderRequestHeaders, getProviderMeta } from '../utils/aiProviderConfig';
import { safeParseJsonResponse } from '../utils/api';
import { extractCompactWavFromFile } from '../utils/audioResample';
import { isPlayableMediaFile, transcriptTextToLines } from '../utils/captions';
import type { AiProviderSettings, CaptionLine, LanguageMode } from '../types/capify';

interface TranscribeModalProps {
  file: File;
  aiSettings: AiProviderSettings;
  onOpenAiSettings: () => void;
  onComplete: (lines: CaptionLine[], title: string, videoUrl?: string) => void;
  onClose: () => void;
}

interface TranscribeAudioApiResponse {
  transcript?: string;
  segments?: { startSec: number; endSec: number; text: string }[];
}

export const TranscribeModal: React.FC<TranscribeModalProps> = ({
  file,
  aiSettings,
  onOpenAiSettings,
  onComplete,
  onClose,
}) => {
  const [status, setStatus] = useState<'reading' | 'transcribing' | 'error'>('reading');
  const [languageMode, setLanguageMode] = useState<LanguageMode>('mixed');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const providerMeta = getProviderMeta(aiSettings.provider);

  const runTranscription = async (selectedMode: LanguageMode) => {
    setErrorMsg(null);
    setStatus('reading');

    try {
      const maxSourceBytes = 90 * 1024 * 1024;
      if (file.size > maxSourceBytes) {
        throw new Error(
          'File is larger than 90 MB. Please trim the clip or choose a smaller file.'
        );
      }

      const objectUrl = URL.createObjectURL(file);
      const hasPlayableMedia = isPlayableMediaFile(file);
      let durationSec = 0;
      if (hasPlayableMedia) {
        durationSec = await new Promise<number>((resolve) => {
          const isAudioOnly = file.type.startsWith('audio/');
          const el = document.createElement(isAudioOnly ? 'audio' : 'video');
          el.preload = 'metadata';
          el.src = objectUrl;
          el.onloadedmetadata = () => resolve(Number.isFinite(el.duration) ? el.duration : 0);
          el.onerror = () => resolve(0);
        });
      }

      // Extract compact 16kHz mono WAV (~1.9 MB/min) in browser so large mobile videos
      // don't exceed reverse-proxy request size limits or stall mobile uploads.
      let payloadBuffer: ArrayBuffer;
      let payloadMime: string;

      const extracted = await extractCompactWavFromFile(file);
      if (extracted && extracted.buffer.byteLength <= 24 * 1024 * 1024) {
        payloadBuffer = extracted.buffer;
        payloadMime = extracted.mimeType;
        if (!durationSec && extracted.durationSec > 0) {
          durationSec = extracted.durationSec;
        }
      } else {
        if (file.size > 20 * 1024 * 1024) {
          throw new Error(
            'Could not extract a compact audio track and the raw file exceeds 20 MB. Please try a shorter clip.'
          );
        }
        payloadBuffer = await file.arrayBuffer();
        payloadMime = (file.type || 'video/mp4').split(';')[0].trim();
      }

      setStatus('transcribing');
      const resp = await fetch('/api/transcribe-audio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-mime-type': payloadMime,
          'x-duration-sec': String(durationSec || 0),
          'x-language-mode': selectedMode,
          ...buildProviderRequestHeaders(aiSettings),
        },
        body: payloadBuffer,
      });

      const data = await safeParseJsonResponse<TranscribeAudioApiResponse>(resp);

      const segments = data.segments || [];
      const lines: CaptionLine[] = [];
      segments.forEach((seg) => {
        lines.push(...transcriptTextToLines(seg.text, seg.startSec, seg.endSec, 4));
      });

      if (!lines.length && data.transcript) {
        lines.push(
          ...transcriptTextToLines(data.transcript, 0.2, Math.max(4, durationSec || 8), 4)
        );
      }

      if (!lines.length) {
        throw new Error('No Sinhala or English speech was detected in this file.');
      }

      const cleanTitle = file.name.replace(/\.[^/.]+$/, '');
      onComplete(
        lines,
        cleanTitle,
        hasPlayableMedia ? objectUrl : undefined
      );
    } catch (err) {
      setStatus('error');
      setErrorMsg(err instanceof Error ? err.message : 'Transcription failed');
    }
  };

  useEffect(() => {
    runTranscription(languageMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Transcribing Sinhala audio"
      className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="glass rounded-2xl w-full max-w-md border border-white/10 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Transcribing Sinhala Audio</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close transcription modal"
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center justify-between text-xs text-zinc-400 gap-2">
          <span className="truncate">File: {file.name}</span>
          <button
            type="button"
            onClick={onOpenAiSettings}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[#c8f53b] font-semibold shrink-0"
          >
            <KeyRound className="w-3 h-3" />
            <span>{providerMeta.shortLabel}</span>
          </button>
        </div>

        {status !== 'error' ? (
          <div className="py-6 flex flex-col items-center gap-3 text-center">
            <Loader2 className="w-8 h-8 text-[#c8f53b] animate-spin" />
            <p className="text-sm font-medium text-white">
              {status === 'reading'
                ? 'Preparing audio...'
                : `Transcribing Sinhala & English words with ${providerMeta.shortLabel}...`}
            </p>
            <p className="text-xs text-zinc-400">
              Every word will be timed automatically to your audio.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-red-950/50 border border-red-500/40 p-3.5 text-xs text-red-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => runTranscription(languageMode)}
                className="flex-1 py-2.5 rounded-xl bg-[#c8f53b] text-black font-bold text-xs"
              >
                Retry transcription
              </button>
              <button
                type="button"
                onClick={onOpenAiSettings}
                className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-[#c8f53b] font-semibold text-xs"
              >
                Switch AI key
              </button>
              <button
                type="button"
                onClick={() => {
                  const cleanTitle = file.name.replace(/\.[^/.]+$/, '');
                  const mediaUrl = isPlayableMediaFile(file)
                    ? URL.createObjectURL(file)
                    : undefined;
                  onComplete([], cleanTitle, mediaUrl);
                }}
                className="flex-1 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs"
              >
                Open in editor anyway
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
