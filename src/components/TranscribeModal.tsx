import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Check,
  FileAudio,
  FileVideo,
  Info,
  KeyRound,
  PencilLine,
  Timer,
  X,
} from 'lucide-react';
import {
  normalizeSinhalaText,
  normalizeSinhalaWordTokens,
} from '../../shared/sinhalaNormalizer';
import { buildProviderRequestHeaders, getProviderMeta } from '../utils/aiProviderConfig';
import { safeParseJsonResponse } from '../utils/api';
import { extractCompactWavFromFile } from '../utils/audioResample';
import {
  computeCaptionProgressSnapshot,
  formatByteSize,
  formatMediaDuration,
  type CaptionStageId,
} from '../utils/captionProgress';
import { isPlayableMediaFile, transcriptTextToLines } from '../utils/captions';
import { isAudioMimeOrName } from '../utils/mediaSlots';
import {
  alignCaptionLinesToAudioPcm,
  retimeCaptionLinesByWeight,
} from '../utils/captionTiming';
import {
  analyzeAudioPcmForWords,
  detectCyanRiseEmphasis,
} from '../utils/cyanRiseEngine';
import type { AiProviderSettings, CaptionLine, LanguageMode } from '../types/capify';

interface TranscribeModalProps {
  file: File;
  aiSettings: AiProviderSettings;
  onOpenAiSettings: () => void;
  onComplete: (
    lines: CaptionLine[],
    title: string,
    videoUrl?: string,
    mediaFile?: File
  ) => void;
  onClose: () => void;
}

interface TranscribeAudioApiResponse {
  transcript?: string;
  segments?: {
    startSec: number;
    endSec: number;
    text: string;
    words?: {
      text: string;
      start: number;
      end: number;
      emphasized?: boolean;
      emphasisReason?: string;
    }[];
  }[];
}

function StageIcon({
  id,
  status,
}: {
  id: CaptionStageId;
  status: 'completed' | 'active' | 'pending';
}) {
  if (status === 'completed') {
    return (
      <div className="w-8 h-8 rounded-full bg-[#c8f53b]/15 border border-[#c8f53b]/45 text-[#c8f53b] flex items-center justify-center shrink-0">
        <Check className="w-4 h-4 stroke-[2.5]" />
      </div>
    );
  }

  const iconCls = 'w-4 h-4';
  let glyph: React.ReactNode = <AudioLines className={iconCls} />;
  if (id === 'engine') glyph = <Info className={iconCls} />;
  else if (id === 'transcribe') glyph = <PencilLine className={iconCls} />;
  else if (id === 'timing') glyph = <Timer className={iconCls} />;

  return (
    <div
      className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
        status === 'active'
          ? 'border-white/50 bg-white/[0.08] text-white'
          : 'border-white/15 bg-transparent text-zinc-500'
      }`}
    >
      {glyph}
    </div>
  );
}

export const TranscribeModal: React.FC<TranscribeModalProps> = ({
  file,
  aiSettings,
  onOpenAiSettings,
  onComplete,
  onClose,
}) => {
  const [activeStage, setActiveStage] = useState<CaptionStageId>('audio');
  const [audioPercent, setAudioPercent] = useState(12);
  const [enginePercent, setEnginePercent] = useState(0);
  const [transcribeElapsedMs, setTranscribeElapsedMs] = useState(0);
  const [timingPercent, setTimingPercent] = useState(0);

  const [durationSec, setDurationSec] = useState(0);
  const [extractedBytes, setExtractedBytes] = useState<number | null>(null);
  const [usedCompactWav, setUsedCompactWav] = useState(false);

  const [languageMode] = useState<LanguageMode>('mixed');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<number | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const runSeqRef = useRef(0);

  const providerMeta = getProviderMeta(aiSettings.provider);
  const isAudioFile = isAudioMimeOrName(file.type, file.name);

  const stopActiveRun = (revokeMedia: boolean) => {
    runSeqRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (revokeMedia && objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  const handleCancel = () => {
    stopActiveRun(true);
    onClose();
  };

  const runTranscription = async (selectedMode: LanguageMode) => {
    stopActiveRun(true);
    const runId = runSeqRef.current;

    const controller = new AbortController();
    abortRef.current = controller;

    setErrorMsg(null);
    setActiveStage('audio');
    setAudioPercent(15);
    setEnginePercent(0);
    setTranscribeElapsedMs(0);
    setTimingPercent(0);
    setExtractedBytes(null);
    setUsedCompactWav(false);

    try {
      const maxSourceBytes = 90 * 1024 * 1024;
      if (file.size > maxSourceBytes) {
        throw new Error(
          'File is larger than 90 MB. Please trim the clip or choose a smaller file.'
        );
      }

      const objectUrl = URL.createObjectURL(file);
      objectUrlRef.current = objectUrl;
      const hasPlayableMedia = isPlayableMediaFile(file);
      let detectedDuration = 0;

      if (hasPlayableMedia) {
        detectedDuration = await new Promise<number>((resolve) => {
          const el = document.createElement(isAudioFile ? 'audio' : 'video');
          el.preload = 'metadata';
          el.src = objectUrl;
          el.onloadedmetadata = () => resolve(Number.isFinite(el.duration) ? el.duration : 0);
          el.onerror = () => resolve(0);
        });
        if (runSeqRef.current !== runId || controller.signal.aborted) return;
        setDurationSec(detectedDuration);
      }

      setAudioPercent(45);

      // Extract compact 16kHz mono WAV (~1.9 MB/min) in browser so large mobile videos
      // don't exceed reverse-proxy request size limits or stall mobile uploads.
      let payloadBuffer: ArrayBuffer;
      let payloadMime: string;
      let compactWav = false;

      const extracted = await extractCompactWavFromFile(file);
      if (runSeqRef.current !== runId || controller.signal.aborted) return;

      if (extracted && extracted.buffer.byteLength <= 24 * 1024 * 1024) {
        payloadBuffer = extracted.buffer;
        payloadMime = extracted.mimeType;
        compactWav = true;
        if (!detectedDuration && extracted.durationSec > 0) {
          detectedDuration = extracted.durationSec;
          setDurationSec(detectedDuration);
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

      if (runSeqRef.current !== runId || controller.signal.aborted) return;

      setAudioPercent(100);
      setExtractedBytes(payloadBuffer.byteLength);
      setUsedCompactWav(compactWav);

      // Brief engine-prep beat so users clearly see the active AI provider & payload size
      setActiveStage('engine');
      setEnginePercent(65);
      await new Promise((r) => window.setTimeout(r, 180));
      if (runSeqRef.current !== runId || controller.signal.aborted) return;
      setEnginePercent(100);
      await new Promise((r) => window.setTimeout(r, 140));
      if (runSeqRef.current !== runId || controller.signal.aborted) return;

      setActiveStage('transcribe');
      const transcribeStartedAt = performance.now();
      setTranscribeElapsedMs(150);
      timerRef.current = window.setInterval(() => {
        setTranscribeElapsedMs(performance.now() - transcribeStartedAt);
      }, 250);

      const resp = await fetch('/api/transcribe-audio', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-mime-type': payloadMime,
          'x-duration-sec': String(detectedDuration || 0),
          'x-language-mode': selectedMode,
          ...buildProviderRequestHeaders(aiSettings, 'transcription'),
        },
        body: payloadBuffer,
      });

      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }

      const data = await safeParseJsonResponse<TranscribeAudioApiResponse>(resp);
      if (runSeqRef.current !== runId || controller.signal.aborted) return;

      setActiveStage('timing');
      setTimingPercent(40);

      const segments = data.segments || [];
      let lines: CaptionLine[] = [];
      segments.forEach((seg, segIdx) => {
        if (Array.isArray(seg.words) && seg.words.length > 0) {
          const cleanWords = normalizeSinhalaWordTokens(seg.words);
          let group: typeof cleanWords = [];
          const flushChunk = (chunkIdx: number) => {
            if (!group.length) return;
            lines.push({
              id: `l_ai_${segIdx}_${chunkIdx}_${Math.floor((group[0].start ?? seg.startSec) * 100)}`,
              behindPerson: false,
              muted: false,
              words: group.map((w) => ({
                text: normalizeSinhalaText(w.text),
                start: w.start,
                end: w.end,
                emphasized: w.emphasized,
                isBigWord: w.emphasized,
                emphasisSource: w.emphasized ? 'ai' : undefined,
                emphasisReason: w.emphasisReason,
              })),
            });
            group = [];
          };
          cleanWords.forEach((w, idx) => {
            if (group.length > 0) {
              const prev = group[group.length - 1];
              const gap = w.start - prev.end;
              if (gap >= 0.4 || /[.!?।]$/.test(prev.text) || group.length >= 4) {
                flushChunk(idx);
              }
            }
            group.push(w);
          });
          flushChunk(cleanWords.length);
        } else {
          lines.push(...transcriptTextToLines(seg.text, seg.startSec, seg.endSec, 4));
        }
      });

      if (!lines.length && data.transcript) {
        lines.push(
          ...transcriptTextToLines(
            data.transcript,
            0.2,
            Math.max(4, detectedDuration || 8),
            4
          )
        );
      }

      if (!lines.length) {
        throw new Error('No Sinhala or English speech was detected in this file.');
      }

      // 1. Align caption line & word timestamps to real acoustic speech energy & syllable weights
      const totalDur = extracted?.durationSec || detectedDuration || 0;
      if (extracted?.mono16k) {
        lines = alignCaptionLinesToAudioPcm(
          lines,
          extracted.mono16k,
          extracted.sampleRate,
          totalDur
        );
      } else {
        lines = retimeCaptionLinesByWeight(lines, totalDur);
      }

      // 2. Run real acoustic pitch + RMS + onset analysis combined with prosody/context
      if (extracted?.mono16k) {
        lines = analyzeAudioPcmForWords(extracted.mono16k, extracted.sampleRate, lines);
      }
      lines = detectCyanRiseEmphasis(lines, 'balanced');

      setTimingPercent(100);
      await new Promise((r) => window.setTimeout(r, 200));
      if (runSeqRef.current !== runId || controller.signal.aborted) return;

      const cleanTitle = file.name.replace(/\.[^/.]+$/, '');
      const finalUrl = hasPlayableMedia ? objectUrlRef.current || objectUrl : undefined;
      objectUrlRef.current = null;
      onComplete(lines, cleanTitle, finalUrl, hasPlayableMedia ? file : undefined);
    } catch (err) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        controller.signal.aborted
      ) {
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Transcription failed');
    }
  };

  useEffect(() => {
    runTranscription(languageMode);
    return () => {
      stopActiveRun(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const snapshot = computeCaptionProgressSnapshot({
    activeStage,
    audioPercent,
    enginePercent,
    transcribeElapsedMs,
    timingPercent,
    durationSec,
    extractedBytes,
    usedCompactWav,
    providerId: aiSettings.provider,
    providerName: providerMeta.name,
    modelName: aiSettings.model || providerMeta.defaultModel,
    hasOwnKey: Boolean(aiSettings.apiKey.trim()),
  });

  const cleanFileTitle = file.name.replace(/\.[^/.]+$/, '') || file.name;
  const formattedDur = formatMediaDuration(durationSec);
  const fileMetaLine = [formattedDur, file.name, formatByteSize(file.size)]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Making your captions"
      className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-lg space-y-2.5 my-auto">
        {/* Top File Header Strip */}
        <div className="flex items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-zinc-300 shrink-0">
              {isAudioFile ? (
                <FileAudio className="w-4 h-4 text-[#c8f53b]" />
              ) : (
                <FileVideo className="w-4 h-4 text-[#c8f53b]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">
                {cleanFileTitle}
              </div>
              <div className="text-[11px] text-zinc-400 truncate tabular-nums">
                {fileMetaLine}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAiSettings}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#c8f53b] transition"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{providerMeta.shortLabel}</span>
            </button>
            <button
              type="button"
              onClick={handleCancel}
              aria-label="Close transcription modal"
              className="p-1.5 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Progress Card */}
        <div className="rounded-2xl bg-[#111114]/95 border border-white/12 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden">
          <div className="p-5 sm:p-7 space-y-5">
            {/* Title, Stage Subtitle, and Overall Percent */}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                  Making your captions
                </h2>
                <p
                  data-testid="caption-stage-headline"
                  className="text-xs sm:text-sm text-zinc-400 mt-1"
                >
                  {errorMsg ? 'Transcription paused · Needs attention' : snapshot.stageHeadline}
                </p>
              </div>
              <div
                data-testid="caption-overall-percent"
                className="text-2xl sm:text-3xl font-normal tracking-tight tabular-nums text-white shrink-0 leading-none pt-0.5"
              >
                {snapshot.overallPercent}%
              </div>
            </div>

            {/* Segmented / Striped Lime Progress Bar */}
            <div
              role="progressbar"
              aria-label="Caption generation progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={snapshot.overallPercent}
              className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden"
            >
              <div
                className={`h-full rounded-full transition-[width] duration-200 ease-out ${
                  errorMsg ? 'bg-red-500/80' : 'lime-striped-bar'
                }`}
                style={{ width: `${Math.max(4, snapshot.overallPercent)}%` }}
              />
            </div>

            {errorMsg ? (
              <div className="space-y-4 pt-1">
                <div className="rounded-xl bg-red-950/50 border border-red-500/40 p-3.5 text-xs text-red-200 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => runTranscription(languageMode)}
                    className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl bg-[#c8f53b] text-black font-bold text-xs hover:brightness-105 transition"
                  >
                    Retry transcription
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAiSettings}
                    className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-[#c8f53b] font-semibold text-xs transition"
                  >
                    Switch AI key
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopActiveRun(false);
                      const mediaUrl = isPlayableMediaFile(file)
                        ? objectUrlRef.current || URL.createObjectURL(file)
                        : undefined;
                      objectUrlRef.current = null;
                      onComplete(
                        [],
                        cleanFileTitle,
                        mediaUrl,
                        isPlayableMediaFile(file) ? file : undefined
                      );
                    }}
                    className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs transition"
                  >
                    Open in editor anyway
                  </button>
                </div>
              </div>
            ) : (
              /* 4-Stage Checklist */
              <div className="space-y-2 pt-1">
                {snapshot.stages.map((stage) => {
                  const isActive = stage.status === 'active';
                  return (
                    <div
                      key={stage.id}
                      data-testid={`caption-stage-${stage.id}`}
                      data-stage-status={stage.status}
                      className={`flex items-start justify-between gap-3 rounded-xl px-3.5 py-2.5 transition-all ${
                        isActive
                          ? 'border border-white/25 bg-white/[0.045] py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                          : 'border border-transparent'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <StageIcon id={stage.id} status={stage.status} />
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-semibold leading-snug ${
                              stage.status === 'pending' ? 'text-zinc-300' : 'text-white'
                            }`}
                          >
                            {stage.title}
                          </div>
                          {stage.subtitle && (
                            <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                              {stage.subtitle}
                            </p>
                          )}
                        </div>
                      </div>

                      {typeof stage.stepPercent === 'number' && (
                        <span className="text-xs font-medium tabular-nums text-zinc-300 shrink-0 pt-1">
                          {stage.stepPercent}%
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Card Footer */}
          <div className="border-t border-white/10 px-5 sm:px-7 py-3.5 flex items-center justify-between gap-3 bg-white/[0.015]">
            <p className="text-xs text-zinc-400">
              You can leave this tab open and do something else.
            </p>
            <button
              type="button"
              onClick={handleCancel}
              className="px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-white hover:bg-white/10 transition shrink-0"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
