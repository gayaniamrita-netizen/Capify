import type {
  AiProviderId,
  AiProviderSettings,
  GeminiTaskRequirement,
} from '../types/capify';

export interface GeminiModelOption {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  requirements: GeminiTaskRequirement[];
}

export const DEFAULT_GEMINI_GENERAL_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_FIX_SINHALA_GEMINI_MODEL = 'gemini-3.5-flash';
export const DEFAULT_LIVE_GEMINI_MODEL = 'gemini-3.5-transcribe-live';
export const DEFAULT_TRANSLATE_GEMINI_MODEL = 'gemini-4-hydrogen';

export const GEMINI_MODEL_CATALOG: GeminiModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen / Flash (Balanced default)',
    shortLabel: 'Gemini 4 Hydrogen',
    description: 'Fast multimodal Sinhala & English transcription and translation.',
    requirements: ['transcription', 'fixSinhala', 'translation'],
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash (Default for Fix Sinhala)',
    shortLabel: 'Gemini 3.5 Flash',
    description: 'High-speed Sinhala Unicode spelling, vowel & grammar repair.',
    requirements: ['transcription', 'fixSinhala', 'translation'],
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite (Fast & lightweight)',
    shortLabel: '3.5 Flash Lite',
    description: 'Lowest-latency Flash model for quick caption checks & translations.',
    requirements: ['transcription', 'fixSinhala', 'translation'],
  },
  {
    id: 'gemini-3.5-transcribe',
    label: 'Gemini 3.5 Transcribe (Dedicated audio STT)',
    shortLabel: '3.5 Transcribe',
    description: 'Dedicated speech-to-text model tuned for recorded audio & video.',
    requirements: ['transcription'],
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash (Fast multimodal)',
    shortLabel: '2.5 Flash',
    description: 'Reliable fast multimodal model for Sinhala speech and captions.',
    requirements: ['transcription', 'fixSinhala', 'translation'],
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro (High accuracy)',
    shortLabel: '2.5 Pro',
    description: 'Higher-accuracy reasoning for complex bilingual & colloquial Sinhala.',
    requirements: ['transcription', 'fixSinhala', 'translation'],
  },
  {
    id: 'gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro Preview (Advanced reasoning)',
    shortLabel: '3.1 Pro Preview',
    description: 'Next-gen Pro reasoning for nuanced Sinhala & English proofreading.',
    requirements: ['transcription', 'fixSinhala', 'translation'],
  },
  {
    id: 'gemini-2.5-flash-preview-12-2025',
    label: 'Gemini 2.5 Flash Preview (12-2025)',
    shortLabel: '2.5 Flash Preview',
    description: 'Preview Flash build for fast multimodal speech & text tasks.',
    requirements: ['transcription', 'fixSinhala', 'translation'],
  },
  {
    id: 'gemini-3.5-transcribe-live',
    label: 'Gemini 3.5 Transcribe Live (Real-time STT)',
    shortLabel: '3.5 Transcribe Live',
    description: 'Low-latency live microphone speech-to-text streaming.',
    requirements: ['live'],
  },
  {
    id: 'gemini-4-live',
    label: 'Gemini 4 Live (Native real-time audio)',
    shortLabel: 'Gemini 4 Live',
    description: 'Real-time conversational audio stream with Sinhala transcription.',
    requirements: ['live'],
  },
  {
    id: 'gemini-4-live-translate',
    label: 'Gemini 4 Live Translate (Real-time translation)',
    shortLabel: '4 Live Translate',
    description: 'Real-time live speech-to-text & translation stream.',
    requirements: ['live'],
  },
  {
    id: 'gemini-2.5-flash-native-audio-preview-09-2025',
    label: 'Gemini 2.5 Flash Native Audio (Live preview)',
    shortLabel: '2.5 Native Audio',
    description: 'Native audio WebSocket fallback for live mic capture.',
    requirements: ['live'],
  },
];

export function getGeminiModelsForRequirement(
  requirement: GeminiTaskRequirement
): GeminiModelOption[] {
  return GEMINI_MODEL_CATALOG.filter((m) =>
    m.requirements.includes(requirement)
  );
}

export const GEMINI_TRANSCRIPTION_MODELS =
  getGeminiModelsForRequirement('transcription');
export const GEMINI_FIX_SINHALA_MODELS =
  getGeminiModelsForRequirement('fixSinhala');
export const GEMINI_LIVE_MODELS = getGeminiModelsForRequirement('live');
export const GEMINI_TRANSLATION_MODELS =
  getGeminiModelsForRequirement('translation');

export function isGeminiProvider(provider: AiProviderId): boolean {
  return provider === 'capify-gemini' || provider === 'gemini';
}

export function isDeprecatedGeminiModelId(modelId?: string | null): boolean {
  const m = (modelId || '').trim().toLowerCase();
  if (!m) return false;
  return /^gemini-(1\.5|2\.0)-/.test(m) || m === 'gemini-pro';
}

export function sanitizeGeminiModelSelection(
  raw: string | undefined | null,
  fallback: string
): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || isDeprecatedGeminiModelId(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export function getGeminiModelDisplayLabel(modelId?: string | null): string {
  const clean = (modelId || '').trim();
  if (!clean) return 'Gemini 4 Hydrogen';
  const found = GEMINI_MODEL_CATALOG.find((m) => m.id === clean);
  return found ? found.shortLabel : clean;
}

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

const GEMINI_GENERAL_SELECT_LIST = GEMINI_TRANSCRIPTION_MODELS.map((m) => ({
  id: m.id,
  label: m.label,
}));

export const AI_PROVIDER_OPTIONS: AiProviderOption[] = [
  {
    id: 'capify-gemini',
    name: 'Capify Built-in (Gemini)',
    shortLabel: 'Built-in AI',
    badge: 'Default',
    description: 'Uses server-configured Gemini key with zero setup required.',
    sinhalaNote: 'Live mic streaming + audio/video + Gemini 3.5 Flash Fix Sinhala.',
    requiresKey: false,
    supportsLiveWs: true,
    defaultModel: DEFAULT_GEMINI_GENERAL_MODEL,
    models: GEMINI_GENERAL_SELECT_LIST,
    keyPlaceholder: 'Managed by server environment',
  },
  {
    id: 'gemini',
    name: 'Google Gemini (Own Key)',
    shortLabel: 'Gemini BYOK',
    badge: 'Live + File',
    description: 'Connect your own Google AI Studio Gemini API key.',
    sinhalaNote: 'All Gemini models selectable by task (Transcript, Live, Fix Sinhala).',
    requiresKey: true,
    supportsLiveWs: true,
    defaultModel: DEFAULT_GEMINI_GENERAL_MODEL,
    models: GEMINI_GENERAL_SELECT_LIST,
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
  model: DEFAULT_GEMINI_GENERAL_MODEL,
  fixSinhalaModel: DEFAULT_FIX_SINHALA_GEMINI_MODEL,
  liveModel: DEFAULT_LIVE_GEMINI_MODEL,
  translateModel: DEFAULT_TRANSLATE_GEMINI_MODEL,
  customBaseUrl: '',
  rememberKeyOnDevice: true,
};

export function getProviderMeta(provider: AiProviderId): AiProviderOption {
  return (
    AI_PROVIDER_OPTIONS.find((p) => p.id === provider) || AI_PROVIDER_OPTIONS[0]
  );
}

export function resolveTaskGeminiModel(
  settings: AiProviderSettings,
  requirement: GeminiTaskRequirement
): string {
  switch (requirement) {
    case 'fixSinhala':
      return sanitizeGeminiModelSelection(
        settings.fixSinhalaModel,
        DEFAULT_FIX_SINHALA_GEMINI_MODEL
      );
    case 'live':
      return sanitizeGeminiModelSelection(
        settings.liveModel,
        DEFAULT_LIVE_GEMINI_MODEL
      );
    case 'translation':
      return sanitizeGeminiModelSelection(
        settings.translateModel,
        DEFAULT_TRANSLATE_GEMINI_MODEL
      );
    case 'transcription':
    default:
      return sanitizeGeminiModelSelection(
        settings.model,
        DEFAULT_GEMINI_GENERAL_MODEL
      );
  }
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
    const migratedModel = isDeprecatedGeminiModelId(savedModel)
      ? meta.defaultModel
      : savedModel;

    return {
      provider: meta.id,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model: migratedModel,
      fixSinhalaModel: sanitizeGeminiModelSelection(
        parsed.fixSinhalaModel,
        DEFAULT_FIX_SINHALA_GEMINI_MODEL
      ),
      liveModel: sanitizeGeminiModelSelection(
        parsed.liveModel,
        DEFAULT_LIVE_GEMINI_MODEL
      ),
      translateModel: sanitizeGeminiModelSelection(
        parsed.translateModel,
        DEFAULT_TRANSLATE_GEMINI_MODEL
      ),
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
      fixSinhalaModel: sanitizeGeminiModelSelection(
        settings.fixSinhalaModel,
        DEFAULT_FIX_SINHALA_GEMINI_MODEL
      ),
      liveModel: sanitizeGeminiModelSelection(
        settings.liveModel,
        DEFAULT_LIVE_GEMINI_MODEL
      ),
      translateModel: sanitizeGeminiModelSelection(
        settings.translateModel,
        DEFAULT_TRANSLATE_GEMINI_MODEL
      ),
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
  settings: AiProviderSettings,
  requirement?: GeminiTaskRequirement
): Record<string, string> {
  const effectiveModel =
    isGeminiProvider(settings.provider) && requirement
      ? resolveTaskGeminiModel(settings, requirement)
      : settings.model;

  const headers: Record<string, string> = {
    'x-ai-provider': settings.provider,
    'x-provider-model': effectiveModel,
  };
  if (isGeminiProvider(settings.provider) || settings.provider === 'elevenlabs') {
    headers['x-fix-sinhala-model'] = resolveTaskGeminiModel(
      settings,
      'fixSinhala'
    );
    headers['x-translate-model'] = resolveTaskGeminiModel(
      settings,
      'translation'
    );
    headers['x-live-model'] = resolveTaskGeminiModel(settings, 'live');
  }
  if (settings.apiKey.trim()) {
    headers['x-provider-api-key'] = settings.apiKey.trim();
  }
  if (settings.provider === 'custom' && settings.customBaseUrl.trim()) {
    headers['x-provider-base-url'] = settings.customBaseUrl.trim();
  }
  return headers;
}
