import type { AiProviderId } from '../types/capify';

export type CaptionStageId = 'audio' | 'engine' | 'transcribe' | 'timing';

export type CaptionStageStatus = 'completed' | 'active' | 'pending';

export interface CaptionStageItem {
  id: CaptionStageId;
  title: string;
  subtitle: string;
  status: CaptionStageStatus;
  stepPercent?: number;
}

export interface CaptionProgressInput {
  activeStage: CaptionStageId;
  audioPercent?: number;
  enginePercent?: number;
  transcribeElapsedMs?: number;
  timingPercent?: number;
  durationSec?: number;
  extractedBytes?: number | null;
  usedCompactWav?: boolean;
  providerId: AiProviderId;
  providerName: string;
  modelName: string;
  hasOwnKey: boolean;
}

export interface CaptionProgressSnapshot {
  overallPercent: number;
  stageHeadline: string;
  activeStage: CaptionStageId;
  stages: CaptionStageItem[];
}

export function formatMediaDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const totalSec = Math.round(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function describeProviderPrivacyLine(
  providerId: AiProviderId,
  providerName: string,
  hasOwnKey: boolean
): string {
  const keyClause = hasOwnKey ? ' with your own key' : '';
  switch (providerId) {
    case 'gemini':
      return `Sent to Google Gemini${keyClause}. Only the audio, never the video.`;
    case 'openai':
      return `Sent to OpenAI${keyClause}. Only the audio, never the video.`;
    case 'groq':
      return `Sent to Groq Whisper${keyClause}. Only the audio, never the video.`;
    case 'elevenlabs':
      return `Sent to ElevenLabs Scribe${keyClause}. Only the audio, never the video.`;
    case 'custom':
      return `Sent to your custom AI endpoint${keyClause}. Only the audio, never the video.`;
    case 'capify-gemini':
    default:
      return `Sent to ${providerName}. Only the audio, never the video.`;
  }
}

export function computeTranscribeStagePercent(
  elapsedMs: number,
  durationSec = 0
): number {
  const safeElapsedSec = Math.max(0, elapsedMs) / 1000;
  const expectedSec = Math.max(5.5, Math.min(28, durationSec > 0 ? durationSec * 0.25 + 4 : 8));
  const eased = 1 - Math.exp(-safeElapsedSec / expectedSec);
  return Math.max(4, Math.min(96, Math.round(eased * 96)));
}

export function computeCaptionProgressSnapshot(
  input: CaptionProgressInput
): CaptionProgressSnapshot {
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

  const audioPct = clamp(input.audioPercent ?? 0);
  const enginePct = clamp(input.enginePercent ?? 0);
  const transcribePct = computeTranscribeStagePercent(
    input.transcribeElapsedMs ?? 0,
    input.durationSec ?? 0
  );
  const timingPct = clamp(input.timingPercent ?? 0);

  let overallPercent = 0;
  let stageHeadline = 'Preparing · Getting audio';

  if (input.activeStage === 'audio') {
    overallPercent = Math.max(2, Math.round((audioPct / 100) * 22));
    stageHeadline = audioPct < 65 ? 'Extracting audio · Preparing' : 'Compressing audio · Almost ready';
  } else if (input.activeStage === 'engine') {
    overallPercent = 22 + Math.round((enginePct / 100) * 14);
    stageHeadline = 'Preparing engine · Almost ready';
  } else if (input.activeStage === 'transcribe') {
    overallPercent = 36 + Math.round((transcribePct / 100) * 52);
    if (transcribePct < 35) {
      stageHeadline = 'Transcribing · Listening to speech';
    } else if (transcribePct < 75) {
      stageHeadline = 'Transcribing · Writing words';
    } else {
      stageHeadline = 'Transcribing · Almost done';
    }
  } else {
    overallPercent = 88 + Math.round((timingPct / 100) * 12);
    stageHeadline = timingPct >= 100 ? 'Complete · Captions ready' : 'Timing words · Finishing up';
  }

  const order: CaptionStageId[] = ['audio', 'engine', 'transcribe', 'timing'];
  const activeIdx = order.indexOf(input.activeStage);
  const statusOf = (id: CaptionStageId): CaptionStageStatus => {
    const idx = order.indexOf(id);
    if (idx < activeIdx) return 'completed';
    if (idx === activeIdx) return 'active';
    return 'pending';
  };

  const durationText = formatMediaDuration(input.durationSec ?? 0);
  const payloadText =
    input.extractedBytes && input.extractedBytes > 0
      ? `${formatByteSize(input.extractedBytes)} ${input.usedCompactWav ? '16 kHz mono WAV' : 'media'}`
      : '16 kHz mono audio';

  const audioStatus = statusOf('audio');
  const engineStatus = statusOf('engine');
  const transcribeStatus = statusOf('transcribe');
  const timingStatus = statusOf('timing');

  const engineMetaBits = [
    input.providerName,
    input.modelName,
    input.extractedBytes && input.extractedBytes > 0 ? payloadText : '',
    input.hasOwnKey ? 'Your API key' : 'Built-in engine',
  ].filter(Boolean);

  const stages: CaptionStageItem[] = [
    {
      id: 'audio',
      title: 'Getting the audio from your video',
      subtitle:
        audioStatus === 'completed'
          ? [durationText ? `Duration ${durationText}` : '', payloadText]
              .filter(Boolean)
              .join(' · ')
          : 'Extracting compact mono speech track for desktop & mobile.',
      status: audioStatus,
      stepPercent: audioStatus === 'active' ? audioPct : undefined,
    },
    {
      id: 'engine',
      title: 'Preparing Sinhala & English engine',
      subtitle: engineMetaBits.join(' · '),
      status: engineStatus,
      stepPercent: engineStatus === 'active' ? enginePct : undefined,
    },
    {
      id: 'transcribe',
      title: 'Writing down every word',
      subtitle: describeProviderPrivacyLine(
        input.providerId,
        input.providerName,
        input.hasOwnKey
      ),
      status: transcribeStatus,
      stepPercent: transcribeStatus === 'active' ? transcribePct : undefined,
    },
    {
      id: 'timing',
      title: 'Timing each word to the audio',
      subtitle: 'Runs in your browser · Aligns Sinhala & English words on the beat.',
      status: timingStatus,
      stepPercent: timingStatus === 'active' ? timingPct : undefined,
    },
  ];

  return {
    overallPercent: clamp(overallPercent),
    stageHeadline,
    activeStage: input.activeStage,
    stages,
  };
}
