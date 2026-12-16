import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Copy,
  Download,
  KeyRound,
  Mic,
  MicOff,
  Square,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { sanitizeLiveSinhalaTranscript } from '../../shared/sinhalaNormalizer';
import { SITE_MEDIA } from '../constants/mediaAssets';
import {
  buildProviderRequestHeaders,
  getProviderMeta,
  isGeminiProvider,
  resolveTaskGeminiModel,
} from '../utils/aiProviderConfig';
import { safeParseJsonResponse } from '../utils/api';
import {
  computeRmsLevel,
  downsampleTo16kPCM,
  encodeWav16k,
  int16ToBase64,
} from '../utils/audioResample';
import { segmentsToCaptionLines } from '../utils/captions';
import { detectCyanRiseEmphasis } from '../utils/cyanRiseEngine';
import {
  buildTimedTranscriptSegment,
  concatInt16Chunks,
} from '../utils/liveCaptureHelpers';
import { buildSubtitleFile, formatTime, transliterateSinglish } from '../utils/sinhala';
import { OptimizedImage } from './OptimizedImage';
import type {
  AiProviderSettings,
  CaptionLine,
  LanguageMode,
  LiveEngine,
  TranscriptSegment,
} from '../types/capify';

interface LiveTranscribeViewProps {
  aiSettings: AiProviderSettings;
  onOpenAiSettings: () => void;
  onSendToEditor: (lines: CaptionLine[], title: string) => void;
  onUploadMedia: (file: File) => void;
  onToast: (msg: string, type?: 'info' | 'error') => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [idx: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

export const LiveTranscribeView: React.FC<LiveTranscribeViewProps> = ({
  aiSettings,
  onOpenAiSettings,
  onSendToEditor,
  onUploadMedia,
  onToast,
}) => {
  const providerMeta = getProviderMeta(aiSettings.provider);
  const [engine, setEngine] = useState<LiveEngine>('gemini-live');
  const [languageMode, setLanguageMode] = useState<LanguageMode>('sinhala');
  const [isRecording, setIsRecording] = useState(false);
  const [statusText, setStatusText] = useState('Ready');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [micLevel, setMicLevel] = useState(0);
  const [editingSegId, setEditingSegId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [singlishSuggestions, setSinglishSuggestions] = useState<string[]>([]);

  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const speechRecRef = useRef<SpeechRecognitionInstance | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunkTimerRef = useRef<number | null>(null);

  const startTimeRef = useRef<number>(0);
  const utteranceStartSecRef = useRef<number | null>(null);
  const utteranceLastVoiceSecRef = useRef<number | null>(null);
  const recordingFlagRef = useRef(false);

  const interimTextRef = useRef('');
  const activeEngineRef = useRef<LiveEngine>('gemini-live');
  const pcmBufferRef = useRef<Int16Array[]>([]);
  const chunkPeakRmsRef = useRef(0);
  const chunkSendingRef = useRef(false);
  const liveReadyRef = useRef(false);
  const liveLastEventAtRef = useRef(0);
  const liveFirstVoiceAtRef = useRef(0);
  const switchingFallbackRef = useRef(false);

  const languageModeRef = useRef(languageMode);
  languageModeRef.current = languageMode;
  const aiSettingsRef = useRef(aiSettings);
  aiSettingsRef.current = aiSettings;

  useEffect(() => {
    return () => {
      stopAllCapture();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markSpeechOnset = (offsetBackSec = 0.04) => {
    if (startTimeRef.current <= 0) return;
    const rawNow = Math.max(0, (performance.now() - startTimeRef.current) / 1000);
    if (utteranceStartSecRef.current === null) {
      utteranceStartSecRef.current = Number(Math.max(0, rawNow - offsetBackSec).toFixed(2));
    }
    utteranceLastVoiceSecRef.current = Number(rawNow.toFixed(2));
  };

  const drawWaveform = () => {
    const canvas = waveCanvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    analyser.getByteTimeDomainData(dataArray);

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(10,10,12,0.7)';
    ctx.fillRect(0, 0, w, h);

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#c8f53b';
    ctx.beginPath();

    const sliceWidth = w / bufferLength;
    let x = 0;
    let sumSq = 0;
    for (let i = 0; i < bufferLength; i++) {
      const norm = (dataArray[i] - 128.0) / 128.0;
      sumSq += norm * norm;
      const v = dataArray[i] / 128.0;
      const y = (v * h) / 2;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      x += sliceWidth;
    }
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const liveRms = Math.sqrt(sumSq / Math.max(1, bufferLength));
    if (recordingFlagRef.current && liveRms > 0.025) {
      markSpeechOnset(0.03);
    }

    if (recordingFlagRef.current) {
      rafRef.current = requestAnimationFrame(drawWaveform);
    }
  };

  const appendFinalSegment = (
    text: string,
    segEngine: LiveEngine,
    translation?: string
  ) => {
    const nowSec = Math.max(0.2, (performance.now() - startTimeRef.current) / 1000);
    const observedOnset = utteranceStartSecRef.current;
    const observedOffset = utteranceLastVoiceSecRef.current;
    utteranceStartSecRef.current = null;
    utteranceLastVoiceSecRef.current = null;

    setSegments((prev) => {
      const prevEnd = prev.length ? prev[prev.length - 1].endSec : 0;
      const built = buildTimedTranscriptSegment(
        text,
        segEngine,
        prevEnd,
        nowSec,
        observedOnset,
        observedOffset,
        translation
      );
      if (!built) return prev;
      return [...prev, built];
    });
  };

  const flushBufferedWavChunk = async (force = false) => {
    if (chunkSendingRef.current) return;
    const pendingChunks = pcmBufferRef.current;
    const peakRms = chunkPeakRmsRef.current;
    if (!pendingChunks.length) return;

    const merged = concatInt16Chunks(pendingChunks);
    // Require at least 0.35s (5600 samples @ 16kHz) and noticeable audio activity unless forced
    if (merged.length < 5600) {
      if (force) pcmBufferRef.current = [];
      return;
    }
    if (!force && peakRms < 0.012) {
      pcmBufferRef.current = [];
      chunkPeakRmsRef.current = 0;
      return;
    }

    pcmBufferRef.current = [];
    chunkPeakRmsRef.current = 0;
    chunkSendingRef.current = true;

    try {
      setInterimText((cur) => cur || 'Transcribing Sinhala speech...');
      interimTextRef.current = interimTextRef.current || '';
      const wavBuffer = encodeWav16k(merged, 16000);
      const resp = await fetch('/api/transcribe-chunk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-mime-type': 'audio/wav',
          'x-language-mode': languageModeRef.current,
          ...buildProviderRequestHeaders(aiSettingsRef.current, 'transcription'),
        },
        body: wavBuffer,
      });
      const data = await safeParseJsonResponse<{ text?: string; translation?: string }>(resp);
      setInterimText('');
      interimTextRef.current = '';
      if (data.text) {
        appendFinalSegment(data.text, 'gemini-chunk', data.translation);
        setStatusText('Listening (Sinhala Precision)');
      }
    } catch (err) {
      setInterimText('');
      interimTextRef.current = '';
      if (recordingFlagRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Chunk transcription failed');
      }
    } finally {
      chunkSendingRef.current = false;
    }
  };

  const stopAllCapture = () => {
    const pendingInterim = sanitizeLiveSinhalaTranscript(interimTextRef.current).trim();
    const hadBufferedVoice = pcmBufferRef.current.length > 0 && chunkPeakRmsRef.current >= 0.015;
    const usedEngine = activeEngineRef.current;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'flush' }));
      } catch {}
    }

    recordingFlagRef.current = false;
    setIsRecording(false);
    setMicLevel(0);

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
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
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {}
      speechRecRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (pendingInterim && !pendingInterim.startsWith('Transcribing')) {
      appendFinalSegment(pendingInterim, usedEngine);
    } else if (hadBufferedVoice && usedEngine === 'gemini-chunk') {
      void flushBufferedWavChunk(true);
    } else {
      pcmBufferRef.current = [];
      chunkPeakRmsRef.current = 0;
    }

    utteranceStartSecRef.current = null;
    utteranceLastVoiceSecRef.current = null;
    interimTextRef.current = '';
    setInterimText('');
    setStatusText('Stopped');
  };

  const setupAudioPipeline = async (
    stream: MediaStream,
    onPcmFrame?: (pcm16k: Int16Array, rmsLvl: number) => void
  ) => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }
    audioCtxRef.current = audioCtx;

    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    analyserRef.current = analyser;
    drawWaveform();

    if (onPcmFrame) {
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      const zeroGain = audioCtx.createGain();
      zeroGain.gain.value = 0;
      processorRef.current = processor;
      gainNodeRef.current = zeroGain;
      source.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(audioCtx.destination);

      processor.onaudioprocess = (ev) => {
        if (!recordingFlagRef.current) return;
        const input = ev.inputBuffer.getChannelData(0);
        const rmsLvl = computeRmsLevel(input);
        setMicLevel(rmsLvl);
        if (rmsLvl > 0.025) {
          markSpeechOnset(0.05);
        }
        const pcm16k = downsampleTo16kPCM(input, audioCtx.sampleRate, 16000);
        onPcmFrame(pcm16k, rmsLvl);
      };
    }

    return { audioCtx, source };
  };

  const switchLiveToChunkFallback = (reason: string) => {
    if (!recordingFlagRef.current || switchingFallbackRef.current) return;
    switchingFallbackRef.current = true;
    activeEngineRef.current = 'gemini-chunk';
    setEngine('gemini-chunk');
    setErrorMsg(null);
    setStatusText(`Auto-switched to Precision Sinhala AI (${reason})`);

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }

    if (chunkTimerRef.current === null) {
      chunkTimerRef.current = window.setInterval(() => {
        if (!recordingFlagRef.current) return;
        void flushBufferedWavChunk(false);
      }, 2600);
    }
    void flushBufferedWavChunk(true);
  };

  const startGeminiLive = async (stream: MediaStream) => {
    activeEngineRef.current = 'gemini-live';
    liveReadyRef.current = false;
    liveLastEventAtRef.current = performance.now();
    liveFirstVoiceAtRef.current = 0;
    switchingFallbackRef.current = false;
    pcmBufferRef.current = [];
    chunkPeakRmsRef.current = 0;

    setStatusText('Connecting to Gemini Live...');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live-transcribe`);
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

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'ready') {
          liveReadyRef.current = true;
          liveLastEventAtRef.current = performance.now();
          setStatusText(
            languageModeRef.current === 'sinhala'
              ? 'Listening live (සිංහල Only)'
              : 'Listening live (Sinhala + English)'
          );
        } else if (msg.type === 'interim') {
          liveLastEventAtRef.current = performance.now();
          liveFirstVoiceAtRef.current = 0;
          pcmBufferRef.current = [];
          chunkPeakRmsRef.current = 0;
          const cleanInterim = sanitizeLiveSinhalaTranscript(msg.text || '');
          if (cleanInterim.trim()) markSpeechOnset(0.18);
          interimTextRef.current = cleanInterim;
          setInterimText(cleanInterim);
        } else if (msg.type === 'final') {
          liveLastEventAtRef.current = performance.now();
          liveFirstVoiceAtRef.current = 0;
          pcmBufferRef.current = [];
          chunkPeakRmsRef.current = 0;
          interimTextRef.current = '';
          setInterimText('');
          appendFinalSegment(msg.text || '', 'gemini-live');
        } else if (msg.type === 'error' || msg.type === 'closed') {
          if (recordingFlagRef.current) {
            switchLiveToChunkFallback(
              msg.type === 'error' ? 'Live fallback active' : 'reconnected via Precision'
            );
          }
        }
      } catch {
        // ignore parse errors
      }
    };

    ws.onerror = () => {
      if (recordingFlagRef.current) {
        switchLiveToChunkFallback('Live WS unavailable');
      }
    };

    ws.onclose = () => {
      if (recordingFlagRef.current && activeEngineRef.current === 'gemini-live') {
        switchLiveToChunkFallback('stream ended');
      }
    };

    await setupAudioPipeline(stream, (pcm16k, rmsLvl) => {
      pcmBufferRef.current.push(pcm16k);
      if (rmsLvl > chunkPeakRmsRef.current) {
        chunkPeakRmsRef.current = rmsLvl;
      }
      // Cap rolling backup buffer at ~6 seconds
      if (pcmBufferRef.current.length > 28) {
        pcmBufferRef.current.shift();
      }

      if (activeEngineRef.current === 'gemini-live') {
        if (rmsLvl > 0.025 && liveFirstVoiceAtRef.current === 0) {
          liveFirstVoiceAtRef.current = performance.now();
        }
        // If user has been speaking clearly for > 4s and Live WS gave no Sinhala output, auto-switch to Precision WAV
        if (
          liveFirstVoiceAtRef.current > 0 &&
          performance.now() - liveFirstVoiceAtRef.current > 4000 &&
          performance.now() - liveLastEventAtRef.current > 4000
        ) {
          switchLiveToChunkFallback('no live output');
          return;
        }
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ audio: int16ToBase64(pcm16k) }));
        }
      }
    });
  };

  const startGeminiChunked = async (stream: MediaStream) => {
    activeEngineRef.current = 'gemini-chunk';
    pcmBufferRef.current = [];
    chunkPeakRmsRef.current = 0;
    setStatusText('Listening (Sinhala Precision 3s)...');

    await setupAudioPipeline(stream, (pcm16k, rmsLvl) => {
      pcmBufferRef.current.push(pcm16k);
      if (rmsLvl > chunkPeakRmsRef.current) {
        chunkPeakRmsRef.current = rmsLvl;
      }
      if (pcmBufferRef.current.length > 40) {
        pcmBufferRef.current.shift();
      }
    });

    chunkTimerRef.current = window.setInterval(() => {
      if (!recordingFlagRef.current) return;
      void flushBufferedWavChunk(false);
    }, 2600);
  };

  const startBrowserSpeech = async (stream: MediaStream) => {
    activeEngineRef.current = 'browser-speech';
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      throw new Error(
        'Browser Speech Recognition (si-LK) is not supported on this browser. Use Gemini Live or Precision 3s.'
      );
    }

    await setupAudioPipeline(stream, (_pcm, rmsLvl) => {
      setMicLevel(rmsLvl);
    });
    setStatusText('Listening via Browser Speech (si-LK)...');

    const rec = new SpeechRec();
    rec.lang = 'si-LK';
    rec.continuous = true;
    rec.interimResults = true;
    speechRecRef.current = rec;

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = sanitizeLiveSinhalaTranscript(res[0].transcript);
        if (res.isFinal) {
          appendFinalSegment(transcript, 'browser-speech');
        } else {
          if (transcript.trim()) markSpeechOnset(0.18);
          interim += transcript;
        }
      }
      const cleanInterim = sanitizeLiveSinhalaTranscript(interim);
      interimTextRef.current = cleanInterim;
      setInterimText(cleanInterim);
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed') {
        setErrorMsg('Microphone permission denied.');
        stopAllCapture();
      } else if (ev.error !== 'no-speech') {
        setErrorMsg(`Speech recognition error: ${ev.error || 'unknown'}`);
      }
    };

    rec.onend = () => {
      if (recordingFlagRef.current) {
        try {
          rec.start();
        } catch {}
      }
    };

    rec.start();
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      stopAllCapture();
      return;
    }

    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Microphone capture is not available in this browser context.');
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
      setElapsedSec(0);

      timerRef.current = window.setInterval(() => {
        setElapsedSec((performance.now() - startTimeRef.current) / 1000);
      }, 100);

      if (engine === 'gemini-live') {
        if (!providerMeta.supportsLiveWs) {
          setEngine('gemini-chunk');
          await startGeminiChunked(stream);
        } else {
          await startGeminiLive(stream);
        }
      } else if (engine === 'gemini-chunk') {
        await startGeminiChunked(stream);
      } else {
        await startBrowserSpeech(stream);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to start microphone recording.';
      setErrorMsg(msg);
      stopAllCapture();
    }
  };

  const handleCopyAll = () => {
    const full = segments.map((s) => s.text).join(' ');
    if (!full) return;
    navigator.clipboard.writeText(full).then(() => {
      onToast('Copied Sinhala transcript to clipboard');
    });
  };

  const handleDownload = (format: 'srt' | 'vtt' | 'txt') => {
    if (!segments.length) return;
    const lines = segmentsToCaptionLines(segments, 5);
    const content = buildSubtitleFile(lines, format, 0);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sinhala_live_transcript.${format}`;
    a.click();
    onToast(`Downloaded ${a.download}`);
  };

  const handleOpenInEditor = () => {
    if (!segments.length) {
      onToast('Record or upload Sinhala speech first', 'error');
      return;
    }
    const lines = detectCyanRiseEmphasis(segmentsToCaptionLines(segments, 4), 'balanced');
    onSendToEditor(
      lines,
      `Live Sinhala · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    );
  };

  const startEditSegment = (seg: TranscriptSegment) => {
    setEditingSegId(seg.id);
    setEditingValue(seg.text);
    setSinglishSuggestions(transliterateSinglish(seg.text));
  };

  const saveEditSegment = (id: string, nextText?: string) => {
    const finalTxt = sanitizeLiveSinhalaTranscript(nextText ?? editingValue).trim();
    if (finalTxt) {
      setSegments((prev) =>
        prev.map((s) => (s.id === id ? { ...s, text: finalTxt } : s))
      );
    }
    setEditingSegId(null);
  };

  const totalWords = segments.reduce(
    (acc, s) => acc + s.text.trim().split(/\s+/).filter(Boolean).length,
    0
  );
  const latestCaptionPreview =
    interimText || (segments.length > 0 ? segments[segments.length - 1].text : '');

  return (
    <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#c8f53b]">
            Real-Time Sinhala Speech-to-Text
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold mt-1">
            Live Sinhala Audio Transcription
          </h1>
          <p className="text-zinc-400 text-sm sm:text-base mt-1.5 max-w-2xl">
            Speak Sinhala or mixed Sinhala + English into your microphone on desktop or mobile, or
            upload an audio/video file to generate timed captions.
          </p>
        </div>

        <label className="cursor-pointer self-start md:self-auto px-4 py-2.5 rounded-xl glass hover:border-[#c8f53b]/50 text-sm font-semibold flex items-center gap-2 transition min-h-[44px]">
          <Upload className="w-4 h-4 text-[#c8f53b]" />
          <span>Transcribe audio / video file</span>
          <input
            type="file"
            accept="audio/*,video/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadMedia(f);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {/* Controls Bar */}
      <section className="glass rounded-3xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="text-xs text-zinc-300 flex items-center gap-2">
            <KeyRound className="w-3.5 h-3.5 text-[#c8f53b]" />
            <span>
              Active AI: <strong className="text-white">{providerMeta.name}</strong> (
              {isGeminiProvider(aiSettings.provider)
                ? engine === 'gemini-live'
                  ? resolveTaskGeminiModel(aiSettings, 'live')
                  : resolveTaskGeminiModel(aiSettings, 'transcription')
                : aiSettings.model}
              )
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenAiSettings}
            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#c8f53b] transition"
          >
            Switch AI / Put API key
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Engine Selector */}
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-2">
              Transcription engine
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/60 border border-white/10">
              {[
                { id: 'gemini-live', label: 'Gemini Live' },
                { id: 'gemini-chunk', label: 'Precision 3s' },
                { id: 'browser-speech', label: 'Browser si-LK' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isRecording || (opt.id === 'gemini-live' && !providerMeta.supportsLiveWs)}
                  title={
                    opt.id === 'gemini-live' && !providerMeta.supportsLiveWs
                      ? 'Use Precision 3s with OpenAI, Groq, ElevenLabs, or Custom AI'
                      : undefined
                  }
                  onClick={() => setEngine(opt.id as LiveEngine)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold transition whitespace-nowrap disabled:opacity-45 ${
                    engine === opt.id
                      ? 'bg-[#c8f53b] text-black'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Language Mode */}
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-2">
              Output language mode
            </label>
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
                  className={`py-2 px-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                    languageMode === opt.id
                      ? 'bg-white text-black'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live Microphone Deck */}
        <div className="rounded-2xl bg-black/60 border border-white/10 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <button
              type="button"
              onClick={handleToggleRecording}
              data-testid="live-mic-toggle"
              className={`w-full sm:w-auto px-6 py-3.5 rounded-full font-bold text-sm flex items-center justify-center gap-2.5 transition min-h-[48px] shrink-0 ${
                isRecording
                  ? 'bg-red-500 text-white hover:bg-red-600'
                  : 'bg-[#c8f53b] text-black hover:brightness-105 lime-glow'
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="w-4 h-4 fill-current" />
                  <span>Stop listening</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span>Start microphone</span>
                </>
              )}
            </button>

            <div className="flex-1 w-full flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  {isRecording && (
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  )}
                  <span className="font-medium text-zinc-200">{statusText}</span>
                </div>
                <span className="font-mono tabular-nums text-[#c8f53b]">
                  {formatTime(elapsedSec)}
                </span>
              </div>

              <canvas
                ref={waveCanvasRef}
                width={600}
                height={52}
                className="w-full h-12 rounded-lg border border-white/10 bg-[#08080a]"
              />

              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Input level: {Math.round(micLevel * 100)}%</span>
                <span className="tabular-nums">
                  {segments.length} segments · {totalWords} words
                </span>
              </div>
            </div>
          </div>

          {/* Immediate Real-Time Caption Stage */}
          {(isRecording || latestCaptionPreview) && (
            <div
              data-testid="live-caption-stage"
              className="rounded-xl bg-zinc-950/90 border border-[#c8f53b]/35 px-4 py-3.5 min-h-[58px] flex items-center justify-center text-center"
            >
              {latestCaptionPreview ? (
                <p className="sinhala-text text-lg sm:text-xl font-bold text-[#c8f53b] leading-relaxed">
                  {latestCaptionPreview}
                </p>
              ) : (
                <p className="text-xs sm:text-sm text-zinc-400">
                  Speak Sinhala into your microphone — live captions appear here...
                </p>
              )}
            </div>
          )}
        </div>

        {/* Error Display */}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl bg-red-950/50 border border-red-500/40 px-4 py-3 text-sm text-red-200 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Live Transcript Feed */}
      <section className="glass rounded-3xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h2 className="text-lg font-bold">Real-Time Transcript</h2>
            <p className="text-xs text-zinc-400">
              Tap any transcribed line to fix spelling with Singlish typing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAll}
              disabled={!segments.length}
              className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 text-xs font-medium flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownload('srt')}
              disabled={!segments.length}
              className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 text-xs font-medium flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.SRT</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownload('txt')}
              disabled={!segments.length}
              className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 text-xs font-medium flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.TXT</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSegments([]);
                interimTextRef.current = '';
                setInterimText('');
              }}
              disabled={!segments.length}
              className="px-3 py-2 rounded-lg bg-white/5 hover:bg-red-500/20 disabled:opacity-40 text-xs text-red-300 font-medium flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
            <button
              type="button"
              onClick={handleOpenInEditor}
              disabled={!segments.length}
              className="px-4 py-2 rounded-lg bg-[#c8f53b] text-black disabled:opacity-40 text-xs font-bold flex items-center gap-1.5"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Open in Caption Editor</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Interim Streaming Line */}
        {interimText && (
          <div className="rounded-xl bg-[#c8f53b]/10 border border-[#c8f53b]/30 px-4 py-3 sinhala-text text-base text-[#c8f53b]">
            {interimText}
          </div>
        )}

        {/* Finalized Segments */}
        {segments.length === 0 && !interimText ? (
          <div className="py-8 sm:py-10 flex flex-col md:flex-row items-center gap-6 text-left">
            <div className="relative w-full md:w-72 aspect-[16/9] rounded-2xl overflow-hidden border border-white/10 bg-zinc-950 shrink-0">
              <OptimizedImage
                asset={SITE_MEDIA.liveVocal}
                sizes="(max-width: 768px) 92vw, 288px"
                className="w-full h-full"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
            </div>
            <div className="space-y-2.5 text-center md:text-left">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#c8f53b]">
                <MicOff className="w-4 h-4" />
                <span>Waiting for Sinhala or mixed English speech</span>
              </div>
              <p className="text-base font-bold text-white">No live transcription yet</p>
              <p className="text-xs sm:text-sm text-zinc-400 max-w-md leading-relaxed">
                Tap <strong className="text-white">Start microphone</strong> above and speak naturally in
                Sinhala (e.g.{' '}
                <span className="sinhala-text text-zinc-200">&ldquo;ආයුබෝවන් ඔයාලට&rdquo;</span>
                ) to watch words appear live with exact timestamps.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {segments.map((seg) => (
              <div
                key={seg.id}
                className="rounded-xl bg-black/50 border border-white/10 p-3.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span className="font-mono tabular-nums text-[#c8f53b]">
                    {formatTime(seg.startSec)} → {formatTime(seg.endSec)}
                  </span>
                  <div className="flex items-center gap-2">
                    <span>{seg.engine}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSegments((prev) => prev.filter((x) => x.id !== seg.id))
                      }
                      aria-label="Delete transcript segment"
                      className="text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {editingSegId === seg.id ? (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={editingValue}
                        onChange={(e) => {
                          setEditingValue(e.target.value);
                          const lastWord = e.target.value.split(/\s+/).pop() || '';
                          setSinglishSuggestions(transliterateSinglish(lastWord));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEditSegment(seg.id);
                        }}
                        className="flex-1 rounded-lg bg-zinc-900 border border-[#c8f53b] px-3 py-1.5 text-sm sinhala-text text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => saveEditSegment(seg.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#c8f53b] text-black text-xs font-bold"
                      >
                        Save
                      </button>
                    </div>
                    {singlishSuggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {singlishSuggestions.map((cand) => (
                          <button
                            key={cand}
                            type="button"
                            onClick={() => {
                              const parts = editingValue.trim().split(/\s+/);
                              parts[parts.length - 1] = cand;
                              setEditingValue(parts.join(' '));
                            }}
                            className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-[#c8f53b] hover:text-black text-xs sinhala-text"
                          >
                            {cand}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => startEditSegment(seg)}
                    className="text-left sinhala-text text-base text-white hover:text-[#c8f53b] transition"
                  >
                    {seg.text}
                  </button>
                )}

                {seg.translation && (
                  <p className="text-xs text-zinc-400">{seg.translation}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
};
