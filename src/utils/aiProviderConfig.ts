import type { AiProviderId, AiProviderSettings } from '../types/capify';

export interface AiProviderOption {
  id: AiProviderId;
  name: string;
  shortLabel: string;
  badge: string;
  description: string;
  sinhalaNote: string;
  requiresKey: boolean;
  supportsLiveWs: boolean;
  defaultModel: string;
  models: { id: string; label: string }[];
  keyPlaceholder: string;
  keyHelpUrl?: string;
}

export const AI_PROVIDER_OPTIONS: AiProviderOption[] = [
  {
    id: 'capify-gemini',
    name: 'Capify Built-in (Gemini)',
    shortLabel: 'Built-in AI',
    badge: 'Default',
    description: 'Uses server-configured Gemini key with zero setup required.',
    sinhalaNote: 'Live mic streaming + audio/video + Sinhala-English translation.',
    requiresKey: false,
    supportsLiveWs: true,
    defaultModel: 'gemini-4-hydrogen',
    models: [
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Best for Sinhala)' },
      { id: 'gemini-3.5-transcribe', label: 'Gemini 3.5 Transcribe' },
    ],
    keyPlaceholder: 'Managed by server environment',
  },
  {
    id: 'gemini',
    name: 'Google Gemini (Own Key)',
    shortLabel: 'Gemini BYOK',
    badge: 'Live + File',
    description: 'Connect your own Google AI Studio Gemini API key.',
    sinhalaNote: 'Strong Unicode Sinhala & mixed Singlish/English recognition.',
    requiresKey: true,
    supportsLiveWs: true,
    defaultModel: 'gemini-4-hydrogen',
    models: [
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Best for Sinhala)' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Fast)' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Highest accuracy)' },
    ],
    keyPlaceholder: 'AIza...',
    keyHelpUrl: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'openai',
    name: 'OpenAI (Own Key)',
    shortLabel: 'OpenAI',
    badge: 'Sinhala STT',
    description: 'Uses OpenAI GPT-4o Transcribe / Whisper for audio and GPT-4o Mini for translation.',
    sinhalaNote: 'Supports Sinhala script + mixed English reliably.',
    requiresKey: true,
    supportsLiveWs: false,
    defaultModel: 'gpt-4o-transcribe',
    models: [
      { id: 'gpt-4o-transcribe', label: 'GPT-4o Transcribe' },
      { id: 'gpt-4o-mini-transcribe', label: 'GPT-4o Mini Transcribe' },
      { id: 'whisper-1', label: 'Whisper-1 (Segment timestamps)' },
    ],
    keyPlaceholder: 'sk-...',
    keyHelpUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'groq',
    name: 'Groq Whisper (Own Key)',
    shortLabel: 'Groq',
    badge: 'Ultra Fast',
    description: 'Runs Whisper Large v3 on Groq LPUs for fast Sinhala transcription.',
    sinhalaNote: 'Whisper Large v3 excels at Sinhala speech with accurate timestamps.',
    requiresKey: true,
    supportsLiveWs: false,
    defaultModel: 'whisper-large-v3',
    models: [
      { id: 'whisper-large-v3', label: 'Whisper Large v3 (Best for Sinhala)' },
      { id: 'whisper-large-v3-turbo', label: 'Whisper Large v3 Turbo' },
    ],
    keyPlaceholder: 'gsk_...',
    keyHelpUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs Scribe (Own Key)',
    shortLabel: 'ElevenLabs',
    badge: 'Word Timing',
    description: 'Uses ElevenLabs Scribe v1 with native Sinhala (sin) language code.',
    sinhalaNote: 'Native Sinhala support with precise word-level timestamps.',
    requiresKey: true,
    supportsLiveWs: false,
    defaultModel: 'scribe_v1',
    models: [
      { id: 'scribe_v1', label: 'Scribe v1 (Native Sinhala)' },
      { id: 'scribe_v1_experimental', label: 'Scribe v1 Experimental' },
    ],
    keyPlaceholder: 'xi-... or sk_...',
    keyHelpUrl: 'https://elevenlabs.io/app/settings/api-keys',
  },
  {
    id: 'custom',
    name: 'Other Provider (OpenAI-Compatible)',
    shortLabel: 'Custom AI',
    badge: 'Flexible',
    description: 'Any HTTPS OpenAI-compatible transcription API (OpenRouter, Together, self-hosted).',
    sinhalaNote: 'Bring any Sinhala-capable Whisper or multimodal endpoint.',
    requiresKey: true,
    supportsLiveWs: false,
    defaultModel: 'whisper-large-v3',
    models: [
      { id: 'whisper-large-v3', label: 'whisper-large-v3' },
      { id: 'whisper-1', label: 'whisper-1' },
    ],
    keyPlaceholder: 'Enter provider API key',
  },
];

const BYOK_STORAGE_KEY = 'capify_ai_provider_v1';

export const DEFAULT_AI_SETTINGS: AiProviderSettings = {
  provider: 'capify-gemini',
  apiKey: '',
  model: 'gemini-4-hydrogen',
  customBaseUrl: '',
  rememberKeyOnDevice: true,
};

export function getProviderMeta(provider: AiProviderId): AiProviderOption {
  return (
    AI_PROVIDER_OPTIONS.find((p) => p.id === provider) || AI_PROVIDER_OPTIONS[0]
  );
}

export function loadSavedAiSettings(): AiProviderSettings {
  if (typeof window === 'undefined') return DEFAULT_AI_SETTINGS;
  try {
    const raw = localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return DEFAULT_AI_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AiProviderSettings>;
    const meta = getProviderMeta(parsed.provider || 'capify-gemini');
    const savedModel =
      typeof parsed.model === 'string' && parsed.model.trim()
        ? parsed.model.trim()
        : meta.defaultModel;
    const migratedModel =
      savedModel === 'gemini-2.0-flash' || savedModel === 'gemini-2.0-pro'
        ? meta.defaultModel
        : savedModel;
    return {
      provider: meta.id,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model: migratedModel,
      customBaseUrl:
        typeof parsed.customBaseUrl === 'string' ? parsed.customBaseUrl : '',
      rememberKeyOnDevice: parsed.rememberKeyOnDevice !== false,
    };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function saveAiSettingsToDevice(settings: AiProviderSettings): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: AiProviderSettings = {
      ...settings,
      apiKey: settings.rememberKeyOnDevice ? settings.apiKey : '',
    };
    localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function clearSavedAiKeyFromDevice(): void {
  if (typeof window === 'undefined') return;
  try {
    const cur = loadSavedAiSettings();
    localStorage.setItem(
      BYOK_STORAGE_KEY,
      JSON.stringify({ ...cur, apiKey: '' })
    );
  } catch {
    // ignore
  }
}

export function buildProviderRequestHeaders(
  settings: AiProviderSettings
): Record<string, string> {
  const headers: Record<string, string> = {
    'x-ai-provider': settings.provider,
    'x-provider-model': settings.model,
  };
  if (settings.apiKey.trim()) {
    headers['x-provider-api-key'] = settings.apiKey.trim();
  }
  if (settings.provider === 'custom' && settings.customBaseUrl.trim()) {
    headers['x-provider-base-url'] = settings.customBaseUrl.trim();
  }
  return headers;
}
