import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Mic,
  Plus,
  Square,
  X,
} from 'lucide-react';
import { sanitizeLiveSinhalaTranscript } from '../../../shared/sinhalaNormalizer';
import {
  buildProviderRequestHeaders,
  getProviderMeta,
  resolveTaskGeminiModel,
} from '../../utils/aiProviderConfig';
import { safeParseJsonResponse } from '../../utils/api';
import {
  computeRmsLevel,
  downsampleTo16kPCM,
  encodeWav16k,
  int16ToBase64,
} from '../../utils/audioResample';
import { segmentsToCaptionLines } from '../../utils/captions';
import {
  buildTimedTranscriptSegment,
  concatInt16Chunks,
} from '../../utils/liveCaptureHelpers';
import type {
  AiProviderSettings,
  CaptionLine,
  LanguageMode,
  LiveEngine,
  TranscriptSegment,
} from '../../types/capify';

interface EditorMicModalProps {
  aiSettings: AiProviderSettings;
  currentTime: number;
  onInsertLines: (lines: CaptionLine[]) => void;
  onOpenFullLiveView: () => void;
  onClose: () => void;
}

export const EditorMicModal: React.FC<EditorMicModalProps> = ({
  aiSettings,
  currentTime,
  onInsertLines,
  onOpenFullLiveView,
  onClose,
}) => {
  const providerMeta = getProviderMeta(aiSettings.provider);
  const [languageMode, setLanguageMode] = useState<LanguageMode>('sinhala');
  const [isRecording, setIsRecording] = useState(false);
  const [statusText, setStatusText] = useState('Ready — tap Start mic to speak Sinhala');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const chunkTimerRef = useRef<number | null>(null);
  const recordingFlagRef = useRef(false);
  const activeEngineRef = useRef<LiveEngine>('gemini-live');
  const startTimeRef = useRef(0);
  const utteranceStartRef = useRef<number | null>(null);
  const utteranceEndRef = useRef<number | null>(null);
  const interimRef = useRef('');
  const pcmBufferRef = useRef<Int16Array[]>([]);
  const chunkPeakRmsRef = useRef(0);
  const chunkSendingRef = useRef(false);
  const liveLastEventRef = useRef(0);
  const liveFirstVoiceRef = useRef(0);
  const switchingRef = useRef(false);

  const languageModeRef = useRef(languageMode);
  languageModeRef.current = languageMode;
  const aiSettingsRef = useRef(aiSettings);
  aiSettingsRef.current = aiSettings;

  useEffect(() => {
    return () => {
      stopCapture();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const appendFinal = (raw: string, eng: LiveEngine, translation?: string) => {
    const nowSec = Math.max(0.2, (performance.now() - startTimeRef.current) / 1000);
    const onset = utteranceStartRef.current;
    const offset = utteranceEndRef.current;
    utteranceStartRef.current = null;
    utteranceEndRef.current = null;
    setSegments((prev) => {
      const prevEnd = prev.length ? prev[prev.length - 1].endSec : 0;
      const seg = buildTimedTranscriptSegment(raw, eng, prevEnd, nowSec, onset, offset, translation);
      return seg ? [...prev, seg] : prev;
    });
  };

  const flushChunk = async (force = false) => {
    if (chunkSendingRef.current || !pcmBufferRef.current.length) return;
    const merged = concatInt16Chunks(pcmBufferRef.current);
    const peak = chunkPeakRmsRef.current;
    if (merged.length < 5600 || (!force && peak < 0.012)) {
      if (force || peak < 0.012) {
        pcmBufferRef.current = [];
        chunkPeakRmsRef.current = 0;
      }
      return;
    }
    pcmBufferRef.current = [];
    chunkPeakRmsRef.current = 0;
    chunkSendingRef.current = true;
    try {
      setInterimText((c) => c || 'Transcribing Sinhala...');
      const wav = encodeWav16k(merged, 16000);
      const resp = await fetch('/api/transcribe-chunk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-mime-type': 'audio/wav',
          'x-language-mode': languageModeRef.current,
          ...buildProviderRequestHeaders(aiSettingsRef.current, 'transcription'),
        },
        body: wav,
      });
      const data = await safeParseJsonResponse<{ text?: string; translation?: string }>(resp);
      setInterimText('');
      interimRef.current = '';
      if (data.text) {
        appendFinal(data.text, 'gemini-chunk', data.translation);
      }
    } catch (err) {
      setInterimText('');
      if (recordingFlagRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Transcription error');
      }
    } finally {
      chunkSendingRef.current = false;
    }
  };

  const switchToChunkMode = () => {
    if (!recordingFlagRef.current || switchingRef.current) return;
    switchingRef.current = true;
    activeEngineRef.current = 'gemini-chunk';
    setStatusText('Listening (Sinhala Precision AI)');
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }
    if (chunkTimerRef.current === null) {
      chunkTimerRef.current = window.setInterval(() => {
        if (recordingFlagRef.current) void flushChunk(false);
      }, 2600);
    }
    void flushChunk(true);
  };

  const stopCapture = () => {
    const leftover = sanitizeLiveSinhalaTranscript(interimRef.current).trim();
    const hadVoice = pcmBufferRef.current.length > 0 && chunkPeakRmsRef.current >= 0.015;
    const eng = activeEngineRef.current;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'flush' }));
      } catch {}
    }

    recordingFlagRef.current = false;
    setIsRecording(false);
    setMicLevel(0);

    if (chunkTimerRef.current !== null) {
      clearInterval(chunkTimerRef.current);
      chunkTimerRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {}
      processorRef.current = null;
    }
    if (gainNodeRef.current) {
      try {
        gainNodeRef.current.disconnect();
      } catch {}
      gainNodeRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {}
      audioCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (leftover && !leftover.startsWith('Transcribing')) {
      appendFinal(leftover, eng);
    } else if (hadVoice && eng === 'gemini-chunk') {
      void flushChunk(true);
    } else {
      pcmBufferRef.current = [];
      chunkPeakRmsRef.current = 0;
    }

    interimRef.current = '';
    setInterimText('');
    setStatusText('Stopped');
  };

  const handleToggleMic = async () => {
    if (isRecording) {
      stopCapture();
      return;
    }
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Microphone capture is not available in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      recordingFlagRef.current = true;
      setIsRecording(true);
      startTimeRef.current = performance.now();
      pcmBufferRef.current = [];
      chunkPeakRmsRef.current = 0;
      switchingRef.current = false;
      liveLastEventRef.current = performance.now();
      liveFirstVoiceRef.current = 0;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      const zeroGain = audioCtx.createGain();
      zeroGain.gain.value = 0;
      processorRef.current = processor;
      gainNodeRef.current = zeroGain;
      source.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(audioCtx.destination);

      if (providerMeta.supportsLiveWs) {
        activeEngineRef.current = 'gemini-live';
        setStatusText('Connecting Sinhala live mic...');
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws/live-transcribe`);
        wsRef.current = ws;

        ws.onopen = () => {
          const cfg = aiSettingsRef.current;
          ws.send(
            JSON.stringify({
              type: 'init',
              apiKey: cfg.provider === 'gemini' ? cfg.apiKey.trim() : '',
              model: resolveTaskGeminiModel(cfg, 'live'),
              languageMode: languageModeRef.current,
            })
          );
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === 'ready') {
              liveLastEventRef.current = performance.now();
              setStatusText('Listening live (Sinhala)');
            } else if (msg.type === 'interim') {
              liveLastEventRef.current = performance.now();
              liveFirstVoiceRef.current = 0;
              pcmBufferRef.current = [];
              chunkPeakRmsRef.current = 0;
              const clean = sanitizeLiveSinhalaTranscript(msg.text || '');
              interimRef.current = clean;
              setInterimText(clean);
            } else if (msg.type === 'final') {
              liveLastEventRef.current = performance.now();
              liveFirstVoiceRef.current = 0;
              pcmBufferRef.current = [];
              chunkPeakRmsRef.current = 0;
              interimRef.current = '';
              setInterimText('');
              appendFinal(msg.text || '', 'gemini-live');
            } else if (msg.type === 'error' || msg.type === 'closed') {
              if (recordingFlagRef.current) switchToChunkMode();
            }
          } catch {}
        };
        ws.onerror = () => {
          if (recordingFlagRef.current) switchToChunkMode();
        };
        ws.onclose = () => {
          if (recordingFlagRef.current && activeEngineRef.current === 'gemini-live') {
            switchToChunkMode();
          }
        };
      } else {
        activeEngineRef.current = 'gemini-chunk';
        setStatusText('Listening (Sinhala Precision AI)');
        chunkTimerRef.current = window.setInterval(() => {
          if (recordingFlagRef.current) void flushChunk(false);
        }, 2600);
      }

      processor.onaudioprocess = (ev) => {
        if (!recordingFlagRef.current) return;
        const input = ev.inputBuffer.getChannelData(0);
        const rms = computeRmsLevel(input);
        setMicLevel(rms);
        const nowSec = Math.max(0, (performance.now() - startTimeRef.current) / 1000);
        if (rms > 0.025) {
          if (utteranceStartRef.current === null) utteranceStartRef.current = nowSec;
          utteranceEndRef.current = nowSec;
          if (liveFirstVoiceRef.current === 0) liveFirstVoiceRef.current = performance.now();
        }
        const pcm16k = downsampleTo16kPCM(input, audioCtx.sampleRate, 16000);
        pcmBufferRef.current.push(pcm16k);
        if (rms > chunkPeakRmsRef.current) chunkPeakRmsRef.current = rms;
        if (pcmBufferRef.current.length > 36) pcmBufferRef.current.shift();

        if (activeEngineRef.current === 'gemini-live') {
          if (
            liveFirstVoiceRef.current > 0 &&
            performance.now() - liveFirstVoiceRef.current > 4000 &&
            performance.now() - liveLastEventRef.current > 4000
          ) {
            switchToChunkMode();
            return;
          }
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ audio: int16ToBase64(pcm16k) }));
          }
        }
      };
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start microphone');
      stopCapture();
    }
  };

  const handleInsertIntoProject = () => {
    stopCapture();
    if (!segments.length) return;
    const lines = segmentsToCaptionLines(segments, 4);
    onInsertLines(lines);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Real-time Sinhala mic captions"
      data-testid="editor-mic-modal"
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRecording) onClose();
      }}
    >
      <div className="glass rounded-2xl w-full max-w-lg border border-white/10 p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#c8f53b]" />
              <span>Real-Time Sinhala Mic Captions</span>
            </h2>
            <p className="text-xs text-zinc-400">
              Speak into your microphone and insert live Sinhala captions into this timeline.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCapture();
              onClose();
            }}
            aria-label="Close mic captions"
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/60 border border-white/10">
          {[
            { id: 'sinhala', label: 'සිංහල Only' },
            { id: 'mixed', label: 'Sinhala + Eng' },
            { id: 'translate', label: 'With English' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLanguageMode(opt.id as LanguageMode)}
              className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition ${
                languageMode === opt.id
                  ? 'bg-white text-black'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="rounded-xl bg-black/60 border border-white/10 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              data-testid="editor-mic-toggle"
              onClick={handleToggleMic}
              className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-2 transition ${
                isRecording
                  ? 'bg-red-500 text-white hover:bg-red-600'
                  : 'bg-[#c8f53b] text-black hover:brightness-105'
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop mic</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5" />
                  <span>Start mic</span>
                </>
              )}
            </button>
            <div className="text-right text-[11px] text-zinc-400">
              <div className="text-zinc-200 font-medium">{statusText}</div>
              <div>Level: {Math.round(micLevel * 100)}%</div>
            </div>
          </div>

          <div
            data-testid="editor-mic-live-preview"
            className="rounded-lg bg-zinc-950 border border-[#c8f53b]/30 px-3 py-3 min-h-[54px] flex items-center justify-center text-center"
          >
            {interimText || segments[segments.length - 1]?.text ? (
              <span className="sinhala-text text-base font-bold text-[#c8f53b]">
                {interimText || segments[segments.length - 1]?.text}
              </span>
            ) : (
              <span className="text-xs text-zinc-500">
                Live Sinhala captions appear here as you speak...
              </span>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-red-950/50 border border-red-500/40 px-3 py-2 text-xs text-red-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {segments.length > 0 && (
          <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
            {segments.map((seg) => (
              <div
                key={seg.id}
                className="rounded-lg bg-white/[0.04] border border-white/10 px-3 py-2 text-xs sinhala-text text-white"
              >
                {seg.text}
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              stopCapture();
              onClose();
              onOpenFullLiveView();
            }}
            className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-zinc-300 flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Full Live Transcribe view</span>
          </button>

          <button
            type="button"
            disabled={!segments.length}
            onClick={handleInsertIntoProject}
            data-testid="editor-mic-insert-btn"
            className="px-4 py-2 rounded-full bg-[#c8f53b] text-black font-bold text-xs disabled:opacity-40 flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              Add {segments.length || ''} to captions (at {currentTime.toFixed(1)}s)
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
