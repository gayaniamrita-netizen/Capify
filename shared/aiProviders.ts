export type ProviderId =
  | 'capify-gemini'
  | 'gemini'
  | 'openai'
  | 'groq'
  | 'elevenlabs'
  | 'custom';

export interface ProviderRequestConfig {
  provider: ProviderId;
  apiKey: string;
  model: string;
  customBaseUrl: string;
  serverGeminiKey?: string;
}

export interface ParsedWord {
  text: string;
  start: number;
  end: number;
  emphasized?: boolean;
  emphasisReason?: string;
}

export interface ParsedSegment {
  startSec: number;
  endSec: number;
  text: string;
  translation?: string;
  words?: ParsedWord[];
}

export class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function normalizeProviderId(raw?: string | null): ProviderId {
  const val = (raw || '').trim().toLowerCase();
  if (
    val === 'capify-gemini' ||
    val === 'gemini' ||
    val === 'openai' ||
    val === 'groq' ||
    val === 'elevenlabs' ||
    val === 'custom'
  ) {
    return val;
  }
  return 'capify-gemini';
}

export function validateCustomEndpointUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new HttpStatusError(400, 'Custom provider base URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new HttpStatusError(400, 'Custom provider URL is not a valid URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new HttpStatusError(400, 'Custom provider URL must use HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new HttpStatusError(400, 'Custom provider URL cannot include embedded credentials.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.includes(':')
  ) {
    throw new HttpStatusError(400, 'Custom provider host is not permitted.');
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      throw new HttpStatusError(400, 'Private or loopback IP hosts are not permitted.');
    }
  }
  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const len = bin.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function mimeToExtension(mimeType: string): string {
  const clean = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (clean.includes('wav')) return 'wav';
  if (clean.includes('mpeg') || clean.includes('mp3')) return 'mp3';
  if (clean.includes('webm')) return 'webm';
  if (clean.includes('ogg')) return 'ogg';
  if (clean.includes('flac')) return 'flac';
  if (clean.includes('mp4') || clean.includes('m4a') || clean.includes('aac')) return 'm4a';
  return 'wav';
}

export function parseTimestampedTranscript(
  raw: string,
  totalDurationSec: number
): ParsedSegment[] {
  const cleaned = raw.trim();
  if (!cleaned) return [];

  const lines = cleaned
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const tsRegex = /^\[?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?\]?\s*[-–:]?\s*(.+)$/;
  const matched: { start: number; text: string }[] = [];

  for (const line of lines) {
    const m = tsRegex.exec(line);
    if (m) {
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const ms = m[3] ? Number(`0.${m[3]}`) : 0;
      matched.push({ start: mins * 60 + secs + ms, text: m[4].trim() });
    }
  }

  if (matched.length > 0) {
    return matched.map((item, idx) => {
      const nextStart =
        matched[idx + 1]?.start ??
        Math.max(item.start + 2.2, totalDurationSec || item.start + 2.5);
      return {
        startSec: Number(item.start.toFixed(2)),
        endSec: Number(Math.max(item.start + 0.6, nextStart).toFixed(2)),
        text: item.text,
      };
    });
  }

  const sentences = cleaned
    .split(/(?<=[.!?।])\s+|\r?\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const safeDur = Math.max(
    sentences.length * 1.8,
    totalDurationSec || sentences.length * 2.4
  );
  const totalWords =
    sentences.reduce((acc, s) => acc + s.split(/\s+/).length, 0) || 1;
  let cursor = 0.2;

  return sentences.map((sentence) => {
    const wc = sentence.split(/\s+/).length;
    const sliceDur = Math.max(0.8, (wc / totalWords) * (safeDur - 0.4));
    const seg: ParsedSegment = {
      startSec: Number(cursor.toFixed(2)),
      endSec: Number((cursor + sliceDur).toFixed(2)),
      text: sentence,
    };
    cursor += sliceDur + 0.08;
    return seg;
  });
}

function resolveEffectiveKey(cfg: ProviderRequestConfig): string {
  if (cfg.provider === 'capify-gemini') {
    const serverKey = (cfg.serverGeminiKey || '').trim();
    if (!serverKey || serverKey === 'MY_GEMINI_API_KEY') {
      throw new HttpStatusError(
        503,
        'Capify Built-in Gemini key is not configured on the server. Switch to your own Gemini, OpenAI, Groq, or ElevenLabs API key in AI Providers.'
      );
    }
    return serverKey;
  }
  const userKey = (cfg.apiKey || '').trim();
  if (!userKey) {
    throw new HttpStatusError(
      400,
      `Please enter your ${cfg.provider.toUpperCase()} API key in AI Providers before transcribing.`
    );
  }
  return userKey;
}

function isFallbackStatus(status: number, bodyText: string): boolean {
  return (
    status === 404 ||
    status === 503 ||
    bodyText.includes('NOT_FOUND') ||
    bodyText.includes('UNAVAILABLE') ||
    bodyText.includes('high demand')
  );
}

function formatApiErrorText(raw: string, fallback: string): string {
  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: string } | string;
      message?: string;
      detail?: { message?: string } | string;
    };
    if (typeof parsed?.error === 'string') return parsed.error;
    if (parsed?.error?.message) return parsed.error.message;
    if (typeof parsed?.detail === 'string') return parsed.detail;
    if (parsed?.detail && typeof parsed.detail === 'object' && parsed.detail.message) {
      return parsed.detail.message;
    }
    if (parsed?.message) return parsed.message;
  } catch {
    // not json
  }
  return raw.slice(0, 260) || fallback;
}

async function callGeminiRest(
  apiKey: string,
  models: string[],
  contents: unknown[],
  generationConfig?: Record<string, unknown>,
  isServerKey = false
): Promise<string> {
  const uniqueModels = Array.from(new Set(models.filter(Boolean)));
  let lastMsg = 'Gemini request failed.';

  for (const model of uniqueModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(isServerKey ? { 'User-Agent': 'aistudio-build' } : {}),
      },
      body: JSON.stringify({
        contents,
        ...(generationConfig ? { generationConfig } : {}),
      }),
    });

    if (resp.ok) {
      const json = (await resp.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text =
        json.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';
      return text;
    }

    const errText = await resp.text();
    lastMsg = formatApiErrorText(errText, `Gemini HTTP ${resp.status}`);
    if (!isFallbackStatus(resp.status, errText)) {
      throw new HttpStatusError(resp.status >= 400 && resp.status < 500 ? resp.status : 502, lastMsg);
    }
  }

  throw new HttpStatusError(502, lastMsg);
}

async function transcribeWithOpenAiStyle(
  endpointBase: string,
  apiKey: string,
  model: string,
  audioBase64: string,
  mimeType: string,
  durationSec: number,
  languageMode: string,
  isChunk: boolean
): Promise<{ transcript: string; segments: ParsedSegment[] }> {
  const bytes = base64ToUint8Array(audioBase64);
  const cleanMime = (mimeType || 'audio/wav').split(';')[0].trim() || 'audio/wav';
  const ext = mimeToExtension(cleanMime);

  const form = new FormData();
  form.append('file', new Blob([bytes.buffer as ArrayBuffer], { type: cleanMime }), `audio.${ext}`);
  form.append('model', model);

  if (languageMode === 'sinhala') {
    form.append('language', 'si');
  }

  const prompt = isChunk
    ? 'Sinhala and English speech. Use Unicode Sinhala script (සිංහල) for Sinhala words and Latin script for English words.'
    : 'Transcribe Sinhala speech in Unicode Sinhala script (සිංහල) and English words in English script.';
  form.append('prompt', prompt);

  const supportsVerbose =
    model.includes('whisper') || endpointBase.includes('groq.com');
  form.append('response_format', supportsVerbose ? 'verbose_json' : 'json');

  const resp = await fetch(`${endpointBase}/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new HttpStatusError(
      resp.status >= 400 && resp.status < 500 ? resp.status : 502,
      formatApiErrorText(errText, `Transcription HTTP ${resp.status}`)
    );
  }

  const data = (await resp.json()) as {
    text?: string;
    segments?: { start?: number; end?: number; text?: string }[];
  };

  const text = (data.text || '').trim();
  if (Array.isArray(data.segments) && data.segments.length > 0) {
    const segments: ParsedSegment[] = data.segments
      .map((s) => ({
        startSec: Number((s.start ?? 0).toFixed(2)),
        endSec: Number(Math.max((s.start ?? 0) + 0.4, s.end ?? (s.start ?? 0) + 1.5).toFixed(2)),
        text: (s.text || '').trim(),
      }))
      .filter((s) => s.text.length > 0);
    return { transcript: text, segments };
  }

  return {
    transcript: text,
    segments: isChunk ? [] : parseTimestampedTranscript(text, durationSec),
  };
}

async function transcribeWithElevenLabs(
  apiKey: string,
  model: string,
  audioBase64: string,
  mimeType: string,
  durationSec: number,
  languageMode: string,
  isChunk: boolean
): Promise<{ transcript: string; segments: ParsedSegment[] }> {
  const bytes = base64ToUint8Array(audioBase64);
  const cleanMime = (mimeType || 'audio/wav').split(';')[0].trim() || 'audio/wav';
  const ext = mimeToExtension(cleanMime);

  const form = new FormData();
  form.append('file', new Blob([bytes.buffer as ArrayBuffer], { type: cleanMime }), `audio.${ext}`);
  form.append('model_id', model || 'scribe_v1');
  form.append('timestamps_granularity', 'word');
  if (languageMode === 'sinhala') {
    form.append('language_code', 'sin');
  }

  const resp = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
    },
    body: form,
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new HttpStatusError(
      resp.status >= 400 && resp.status < 500 ? resp.status : 502,
      formatApiErrorText(errText, `ElevenLabs HTTP ${resp.status}`)
    );
  }

  const data = (await resp.json()) as {
    text?: string;
    words?: { text?: string; start?: number; end?: number; type?: string }[];
  };
  const transcript = (data.text || '').trim();
  if (isChunk) {
    return { transcript, segments: [] };
  }

  const spokenWords = (data.words || []).filter(
    (w) => (!w.type || w.type === 'word') && (w.text || '').trim().length > 0
  );
  if (!spokenWords.length) {
    return {
      transcript,
      segments: parseTimestampedTranscript(transcript, durationSec),
    };
  }

  const segments: ParsedSegment[] = [];
  for (let i = 0; i < spokenWords.length; i += 5) {
    const chunk = spokenWords.slice(i, i + 5);
    const startSec = Number((chunk[0].start ?? 0).toFixed(2));
    const endSec = Number(
      Math.max(startSec + 0.5, chunk[chunk.length - 1].end ?? startSec + 1.5).toFixed(2)
    );
    segments.push({
      startSec,
      endSec,
      text: chunk.map((w) => (w.text || '').trim()).join(' '),
      words: chunk.map((w) => ({
        text: (w.text || '').trim(),
        start: Number((w.start ?? startSec).toFixed(2)),
        end: Number(Math.max((w.start ?? startSec) + 0.12, w.end ?? startSec + 0.3).toFixed(2)),
      })),
    });
  }

  return { transcript, segments };
}

async function translateStringsWithChat(
  endpointBase: string,
  apiKey: string,
  model: string,
  lines: string[],
  targetLanguage: string
): Promise<string[]> {
  const targetDesc =
    targetLanguage === 'si' ? 'natural spoken Unicode Sinhala' : 'natural concise English';
  const resp = await fetch(`${endpointBase}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: `Translate each item in the input array into ${targetDesc}. Reply ONLY with a JSON object {"translations": ["..."]} matching the exact array length (${lines.length}).`,
        },
        {
          role: 'user',
          content: JSON.stringify(lines),
        },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new HttpStatusError(
      resp.status >= 400 && resp.status < 500 ? resp.status : 502,
      formatApiErrorText(errText, `Translation HTTP ${resp.status}`)
    );
  }

  const json = (await resp.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = (json.choices?.[0]?.message?.content || '').trim();
  const cleanJson = content.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
  const parsed = JSON.parse(cleanJson) as { translations?: string[] } | string[];
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.translations)) return parsed.translations;
  return [];
}

export async function runTranscribeAudio(
  cfg: ProviderRequestConfig,
  media: {
    audioBase64: string;
    mimeType: string;
    durationSec: number;
    languageMode: string;
  }
): Promise<{ transcript: string; segments: ParsedSegment[] }> {
  const key = resolveEffectiveKey(cfg);
  const { audioBase64, mimeType, durationSec, languageMode } = media;

  if (cfg.provider === 'capify-gemini' || cfg.provider === 'gemini') {
    const isServer = cfg.provider === 'capify-gemini';
    const models = isServer
      ? ['gemini-3.5-transcribe', 'gemini-4-hydrogen']
      : [cfg.model || 'gemini-4-hydrogen', 'gemini-3.5-transcribe', 'gemini-4-hydrogen'];

    const promptByMode =
      languageMode === 'sinhala'
        ? `Transcribe this audio verbatim in Unicode Sinhala script (සිංහල) as natural caption phrases (2 to 5 words per segment). For every word include accurate start and end timestamps in seconds, and set emphasized=true ONLY when the speaker actually raises pitch, volume, vocal stress, or emotional intensity on that specific word (never emphasize an entire phrase or every word).`
        : `Transcribe this audio verbatim. Keep Sinhala words in Unicode Sinhala script (සිංහල) and English words in English script. Group into natural short caption phrases (2 to 5 words per segment). For every word provide accurate start and end timestamps in seconds, and set emphasized=true ONLY when acoustic prosody shows genuine vocal stress (high pitch, louder volume, dramatic delivery, or key stressed word—never highlight entire sentences).`;

    let segments: ParsedSegment[] = [];
    let transcript = '';

    try {
      const jsonRaw = await callGeminiRest(
        key,
        models,
        [
          {
            parts: [
              { inlineData: { mimeType, data: audioBase64 } },
              { text: promptByMode },
            ],
          },
        ],
        {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              transcript: { type: 'STRING' },
              segments: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    startSec: { type: 'NUMBER' },
                    endSec: { type: 'NUMBER' },
                    text: { type: 'STRING' },
                    words: {
                      type: 'ARRAY',
                      items: {
                        type: 'OBJECT',
                        properties: {
                          text: { type: 'STRING' },
                          start: { type: 'NUMBER' },
                          end: { type: 'NUMBER' },
                          emphasized: { type: 'BOOLEAN' },
                          emphasisReason: { type: 'STRING' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        isServer
      );
      const parsed = JSON.parse(jsonRaw || '{}') as {
        transcript?: string;
        segments?: ParsedSegment[];
      };
      if (Array.isArray(parsed.segments) && parsed.segments.length > 0) {
        segments = parsed.segments
          .filter((s) => (s.text || '').trim().length > 0 || (s.words && s.words.length > 0))
          .map((s) => {
            const words = Array.isArray(s.words)
              ? s.words
                  .filter((w) => (w.text || '').trim().length > 0)
                  .map((w) => {
                    const st = Number(Math.max(0, w.start ?? s.startSec ?? 0).toFixed(2));
                    const en = Number(Math.max(st + 0.12, w.end ?? st + 0.32).toFixed(2));
                    return {
                      text: w.text.trim(),
                      start: st,
                      end: en,
                      emphasized: Boolean(w.emphasized),
                      emphasisReason: w.emphasisReason?.trim() || undefined,
                    };
                  })
              : undefined;
            const phraseText =
              (s.text || '').trim() ||
              (words ? words.map((w) => w.text).join(' ') : '');
            const segStart = Number(
              (words?.[0]?.start ?? s.startSec ?? 0).toFixed(2)
            );
            const segEnd = Number(
              Math.max(segStart + 0.35, words?.[words.length - 1]?.end ?? s.endSec ?? segStart + 1.2).toFixed(2)
            );
            return {
              startSec: segStart,
              endSec: segEnd,
              text: phraseText,
              words,
            };
          });
        transcript =
          (parsed.transcript || '').trim() ||
          segments.map((s) => s.text).join(' ');
      }
    } catch {
      segments = [];
    }

    if (!segments.length) {
      const fallbackPrompt =
        languageMode === 'sinhala'
          ? 'Transcribe this audio verbatim in Unicode Sinhala script (සිංහල). Prefix each phrase or sentence with [MM:SS] timestamps. Return only the timestamped transcript.'
          : 'Transcribe this audio verbatim. Speakers may speak Sinhala (use Unicode Sinhala script) and English (keep English words in Latin script, e.g. recipe, mix, subscribe). Prefix each phrase with [MM:SS] timestamps. Return only the timestamped transcript.';

      transcript = await callGeminiRest(
        key,
        models,
        [
          {
            parts: [
              { inlineData: { mimeType, data: audioBase64 } },
              { text: fallbackPrompt },
            ],
          },
        ],
        undefined,
        isServer
      );
      segments = parseTimestampedTranscript(transcript, durationSec);
    }

    if (languageMode === 'translate' && segments.length > 0) {
      try {
        const translationsRaw = await callGeminiRest(
          key,
          isServer ? ['gemini-4-hydrogen'] : [cfg.model || 'gemini-4-hydrogen'],
          [
            {
              parts: [
                {
                  text: `Translate each Sinhala/mixed line to natural English, preserving array order:\n${JSON.stringify(
                    segments.map((s) => s.text)
                  )}`,
                },
              ],
            },
          ],
          {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'ARRAY',
              items: { type: 'STRING' },
            },
          },
          isServer
        );
        const translations = JSON.parse(translationsRaw) as string[];
        segments.forEach((s, idx) => {
          if (translations[idx]) s.translation = translations[idx];
        });
      } catch {
        // leave untranslated if translation step fails
      }
    }

    return { transcript, segments };
  }

  if (cfg.provider === 'openai') {
    const result = await transcribeWithOpenAiStyle(
      'https://api.openai.com/v1',
      key,
      cfg.model || 'gpt-4o-transcribe',
      audioBase64,
      mimeType,
      durationSec,
      languageMode,
      false
    );
    if (languageMode === 'translate' && result.segments.length > 0) {
      try {
        const translations = await translateStringsWithChat(
          'https://api.openai.com/v1',
          key,
          'gpt-4o-mini',
          result.segments.map((s) => s.text),
          'en'
        );
        result.segments.forEach((s, i) => {
          if (translations[i]) s.translation = translations[i];
        });
      } catch {
        // ignore optional translation failure
      }
    }
    return result;
  }

  if (cfg.provider === 'groq') {
    const result = await transcribeWithOpenAiStyle(
      'https://api.groq.com/openai/v1',
      key,
      cfg.model || 'whisper-large-v3',
      audioBase64,
      mimeType,
      durationSec,
      languageMode,
      false
    );
    if (languageMode === 'translate' && result.segments.length > 0) {
      try {
        const translations = await translateStringsWithChat(
          'https://api.groq.com/openai/v1',
          key,
          'llama-3.3-70b-versatile',
          result.segments.map((s) => s.text),
          'en'
        );
        result.segments.forEach((s, i) => {
          if (translations[i]) s.translation = translations[i];
        });
      } catch {
        // ignore
      }
    }
    return result;
  }

  if (cfg.provider === 'elevenlabs') {
    return await transcribeWithElevenLabs(
      key,
      cfg.model || 'scribe_v1',
      audioBase64,
      mimeType,
      durationSec,
      languageMode,
      false
    );
  }

  const safeBase = validateCustomEndpointUrl(cfg.customBaseUrl);
  return await transcribeWithOpenAiStyle(
    safeBase,
    key,
    cfg.model || 'whisper-large-v3',
    audioBase64,
    mimeType,
    durationSec,
    languageMode,
    false
  );
}

export async function runTranscribeChunk(
  cfg: ProviderRequestConfig,
  media: {
    audioBase64: string;
    mimeType: string;
    languageMode: string;
  }
): Promise<{ text: string; translation: string }> {
  const key = resolveEffectiveKey(cfg);
  const { audioBase64, mimeType, languageMode } = media;

  if (cfg.provider === 'capify-gemini' || cfg.provider === 'gemini') {
    const isServer = cfg.provider === 'capify-gemini';
    const models = isServer
      ? ['gemini-3.5-transcribe', 'gemini-4-hydrogen', 'gemini-2.5-flash']
      : [cfg.model || 'gemini-2.5-flash', 'gemini-2.5-flash', 'gemini-2.0-flash'];

    const prompt =
      languageMode === 'sinhala'
        ? 'Transcribe this short spoken Sinhala audio clip verbatim into Unicode Sinhala script. If there is only silence or noise with no intelligible speech, output exactly: [SILENCE]'
        : 'Transcribe this short spoken audio clip verbatim. Keep Sinhala words in Unicode Sinhala script and English words in English. If there is only silence or noise with no speech, output exactly: [SILENCE]';

    const text = await callGeminiRest(
      key,
      models,
      [
        {
          parts: [
            { inlineData: { mimeType, data: audioBase64 } },
            { text: prompt },
          ],
        },
      ],
      undefined,
      isServer
    );

    if (!text || text.includes('[SILENCE]') || text === '""') {
      return { text: '', translation: '' };
    }

    let translation = '';
    if (languageMode === 'translate') {
      try {
        translation = await callGeminiRest(
          key,
          isServer ? ['gemini-4-hydrogen', 'gemini-2.5-flash'] : [cfg.model || 'gemini-2.5-flash'],
          [
            {
              parts: [
                {
                  text: `Translate this Sinhala or mixed Sinhala-English phrase into concise natural English. Output only the translation:\n${text}`,
                },
              ],
            },
          ],
          undefined,
          isServer
        );
      } catch {
        translation = '';
      }
    }
    return { text, translation };
  }

  let text = '';
  if (cfg.provider === 'openai') {
    const res = await transcribeWithOpenAiStyle(
      'https://api.openai.com/v1',
      key,
      cfg.model || 'gpt-4o-transcribe',
      audioBase64,
      mimeType,
      3,
      languageMode,
      true
    );
    text = res.transcript;
  } else if (cfg.provider === 'groq') {
    const res = await transcribeWithOpenAiStyle(
      'https://api.groq.com/openai/v1',
      key,
      cfg.model || 'whisper-large-v3',
      audioBase64,
      mimeType,
      3,
      languageMode,
      true
    );
    text = res.transcript;
  } else if (cfg.provider === 'elevenlabs') {
    const res = await transcribeWithElevenLabs(
      key,
      cfg.model || 'scribe_v1',
      audioBase64,
      mimeType,
      3,
      languageMode,
      true
    );
    text = res.transcript;
  } else {
    const safeBase = validateCustomEndpointUrl(cfg.customBaseUrl);
    const res = await transcribeWithOpenAiStyle(
      safeBase,
      key,
      cfg.model || 'whisper-large-v3',
      audioBase64,
      mimeType,
      3,
      languageMode,
      true
    );
    text = res.transcript;
  }

  if (!text || text.includes('[SILENCE]') || text === '""') {
    return { text: '', translation: '' };
  }

  let translation = '';
  if (languageMode === 'translate') {
    try {
      const translated = await runTranslateCaptions(cfg, [text], 'en');
      translation = translated[0] || '';
    } catch {
      translation = '';
    }
  }
  return { text, translation };
}

export async function runTranslateCaptions(
  cfg: ProviderRequestConfig,
  lines: string[],
  targetLanguage: string
): Promise<string[]> {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new HttpStatusError(400, 'lines array is required.');
  }

  // ElevenLabs is STT-only; use server Gemini if configured for translation.
  const effectiveCfg: ProviderRequestConfig =
    cfg.provider === 'elevenlabs' && cfg.serverGeminiKey
      ? { ...cfg, provider: 'capify-gemini' }
      : cfg;

  const key = resolveEffectiveKey(effectiveCfg);

  if (effectiveCfg.provider === 'capify-gemini' || effectiveCfg.provider === 'gemini') {
    const isServer = effectiveCfg.provider === 'capify-gemini';
    const targetDesc =
      targetLanguage === 'si' ? 'natural spoken Unicode Sinhala' : 'natural concise English';
    const raw = await callGeminiRest(
      key,
      isServer
        ? ['gemini-4-hydrogen', 'gemini-2.5-flash']
        : [effectiveCfg.model || 'gemini-2.5-flash', 'gemini-2.5-flash'],
      [
        {
          parts: [
            {
              text: `Translate each caption line into ${targetDesc}. Return a JSON array of strings matching the exact length (${lines.length}) and order:\n${JSON.stringify(
                lines
              )}`,
            },
          ],
        },
      ],
      {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'ARRAY',
          items: { type: 'STRING' },
        },
      },
      isServer
    );
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  }

  if (effectiveCfg.provider === 'openai') {
    return await translateStringsWithChat(
      'https://api.openai.com/v1',
      key,
      'gpt-4o-mini',
      lines,
      targetLanguage
    );
  }

  if (effectiveCfg.provider === 'groq') {
    return await translateStringsWithChat(
      'https://api.groq.com/openai/v1',
      key,
      'llama-3.3-70b-versatile',
      lines,
      targetLanguage
    );
  }

  if (effectiveCfg.provider === 'elevenlabs') {
    throw new HttpStatusError(
      400,
      'ElevenLabs Scribe is speech-to-text only. Switch to Gemini, OpenAI, or Groq for AI caption translation.'
    );
  }

  const safeBase = validateCustomEndpointUrl(effectiveCfg.customBaseUrl);
  return await translateStringsWithChat(
    safeBase,
    key,
    effectiveCfg.model || 'gpt-4o-mini',
    lines,
    targetLanguage
  );
}

export async function runTestProvider(
  cfg: ProviderRequestConfig
): Promise<{ ok: boolean; message: string }> {
  const key = resolveEffectiveKey(cfg);

  if (cfg.provider === 'capify-gemini' || cfg.provider === 'gemini') {
    const model = encodeURIComponent(cfg.model || 'gemini-2.5-flash');
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}?key=${encodeURIComponent(
        key
      )}`,
      {
        headers: cfg.provider === 'capify-gemini' ? { 'User-Agent': 'aistudio-build' } : undefined,
      }
    );
    if (!resp.ok) {
      const txt = await resp.text();
      throw new HttpStatusError(
        resp.status >= 400 && resp.status < 500 ? resp.status : 502,
        formatApiErrorText(txt, `Gemini check failed (${resp.status})`)
      );
    }
    return { ok: true, message: 'Gemini API key verified and ready for Sinhala transcription.' };
  }

  if (cfg.provider === 'openai' || cfg.provider === 'groq' || cfg.provider === 'custom') {
    const base =
      cfg.provider === 'openai'
        ? 'https://api.openai.com/v1'
        : cfg.provider === 'groq'
          ? 'https://api.groq.com/openai/v1'
          : validateCustomEndpointUrl(cfg.customBaseUrl);
    const resp = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw new HttpStatusError(
        resp.status >= 400 && resp.status < 500 ? resp.status : 502,
        formatApiErrorText(txt, `Provider check failed (${resp.status})`)
      );
    }
    return {
      ok: true,
      message: `${cfg.provider === 'custom' ? 'Custom endpoint' : cfg.provider.toUpperCase()} API key verified.`,
    };
  }

  if (cfg.provider === 'elevenlabs') {
    const resp = await fetch('https://api.elevenlabs.io/v1/models', {
      headers: { 'xi-api-key': key },
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw new HttpStatusError(
        resp.status >= 400 && resp.status < 500 ? resp.status : 502,
        formatApiErrorText(txt, `ElevenLabs check failed (${resp.status})`)
      );
    }
    return { ok: true, message: 'ElevenLabs Scribe API key verified for Sinhala speech.' };
  }

  return { ok: true, message: 'Provider ready.' };
}
