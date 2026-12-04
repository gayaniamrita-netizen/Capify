import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(apiVersion?: 'v1' | 'v1beta'): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ai = getAiClient();
const betaAi = getAiClient('v1beta');

function isFallbackEligibleError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('404') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('not found') ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand')
  );
}

function formatGeminiError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string }; message?: string };
    if (parsed?.error?.message) return parsed.error.message;
    if (parsed?.message) return parsed.message;
  } catch {
    // not JSON
  }
  return raw;
}

async function transcribeWithFallback(
  audioBase64: string,
  mimeType: string,
  prompt: string
): Promise<string> {
  if (!ai || !betaAi) {
    throw new Error('Gemini API key is not configured on the server.');
  }
  const attempts: { client: GoogleGenAI; model: string }[] = [
    { client: betaAi, model: 'gemini-3.5-transcribe' },
    { client: betaAi, model: 'gemini-4-hydrogen' },
    { client: ai, model: 'gemini-4-hydrogen' },
  ];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    try {
      const response = await attempt.client.models.generateContent({
        model: attempt.model,
        contents: {
          parts: [
            { inlineData: { mimeType, data: audioBase64 } },
            { text: prompt },
          ],
        },
      });
      return (response.text ?? '').trim();
    } catch (err) {
      lastErr = err;
      if (!isFallbackEligibleError(err)) {
        throw err;
      }
    }
  }
  throw new Error(formatGeminiError(lastErr, 'Transcription service is currently unavailable.'));
}

const app = express();
app.use(
  express.raw({
    type: ['audio/*', 'video/*', 'application/octet-stream'],
    limit: '30mb',
  })
);
app.use(express.json({ limit: '30mb' }));

function extractMediaFromRequest(req: express.Request): {
  audioBase64: string;
  mimeType: string;
  durationSec: number;
  languageMode: string;
} | null {
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length === 0) return null;
    const rawMime = String(
      req.headers['x-mime-type'] || req.headers['content-type'] || 'audio/wav'
    );
    const mimeType = rawMime.split(';')[0].trim() || 'audio/wav';
    return {
      audioBase64: req.body.toString('base64'),
      mimeType,
      durationSec: Number(req.headers['x-duration-sec'] || 0),
      languageMode: String(req.headers['x-language-mode'] || 'mixed'),
    };
  }

  const { audioBase64, mimeType, durationSec, languageMode } = req.body ?? {};
  if (!audioBase64 || typeof audioBase64 !== 'string' || !mimeType || typeof mimeType !== 'string') {
    return null;
  }
  return {
    audioBase64,
    mimeType: mimeType.split(';')[0].trim() || 'audio/mp3',
    durationSec: Number(durationSec) || 0,
    languageMode: typeof languageMode === 'string' ? languageMode : 'mixed',
  };
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(ai),
  });
});

interface ParsedSegment {
  startSec: number;
  endSec: number;
  text: string;
}

function parseTimestampedTranscript(raw: string, totalDurationSec: number): ParsedSegment[] {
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
      const nextStart = matched[idx + 1]?.start ?? Math.max(item.start + 2.2, totalDurationSec || item.start + 2.5);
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

  const safeDur = Math.max(sentences.length * 1.8, totalDurationSec || sentences.length * 2.4);
  const totalWords = sentences.reduce((acc, s) => acc + s.split(/\s+/).length, 0) || 1;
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

app.post('/api/transcribe-audio', async (req, res) => {
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const media = extractMediaFromRequest(req);
  if (!media) {
    res.status(400).json({ error: 'Audio or video payload and mimeType are required.' });
    return;
  }
  const { audioBase64, mimeType, durationSec, languageMode } = media;

  try {
    const promptByMode =
      languageMode === 'sinhala'
        ? 'Transcribe this audio verbatim in Unicode Sinhala script (සිංහල). Prefix each phrase or sentence with [MM:SS] timestamps. Return only the timestamped transcript.'
        : 'Transcribe this audio verbatim. Speakers may speak Sinhala (use Unicode Sinhala script) and English (keep English words in Latin script, e.g. recipe, mix, subscribe). Prefix each phrase with [MM:SS] timestamps. Return only the timestamped transcript.';

    const transcript = await transcribeWithFallback(audioBase64, mimeType, promptByMode);
    const segments = parseTimestampedTranscript(transcript, durationSec);

    let translations: string[] | undefined;
    if (languageMode === 'translate' && segments.length > 0) {
      const trResp = await (betaAi || ai).models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Translate each Sinhala/mixed line to natural English, preserving array order:\n${JSON.stringify(segments.map((s) => s.text))}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
      });
      try {
        translations = JSON.parse((trResp.text ?? '[]').trim());
      } catch {
        translations = undefined;
      }
    }

    res.json({
      transcript,
      segments: segments.map((s, idx) => ({
        ...s,
        translation: translations?.[idx],
      })),
    });
  } catch (err: unknown) {
    res.status(502).json({ error: formatGeminiError(err, 'Transcription failed') });
  }
});

app.post('/api/transcribe-chunk', async (req, res) => {
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const media = extractMediaFromRequest(req);
  if (!media) {
    res.status(400).json({ error: 'Audio payload and mimeType are required.' });
    return;
  }
  const { audioBase64, mimeType, languageMode } = media;

  try {
    const prompt =
      languageMode === 'sinhala'
        ? 'Transcribe this short spoken Sinhala audio clip verbatim into Unicode Sinhala script. If there is only silence or noise with no intelligible speech, output exactly: [SILENCE]'
        : 'Transcribe this short spoken audio clip verbatim. Keep Sinhala words in Unicode Sinhala script and English words in English. If there is only silence or noise with no speech, output exactly: [SILENCE]';

    let text = await transcribeWithFallback(audioBase64, mimeType, prompt);
    if (!text || text.includes('[SILENCE]') || text === '""') {
      res.json({ text: '', translation: '' });
      return;
    }

    let translation = '';
    if (languageMode === 'translate') {
      const tr = await (betaAi || ai).models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Translate this Sinhala or mixed Sinhala-English phrase into concise natural English. Output only the translation:\n${text}`,
      });
      translation = (tr.text ?? '').trim();
    }

    res.json({ text, translation });
  } catch (err: unknown) {
    res.status(502).json({ error: formatGeminiError(err, 'Chunk transcription failed') });
  }
});

app.post('/api/translate-captions', async (req, res) => {
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const { lines, targetLanguage } = req.body ?? {};
  if (!Array.isArray(lines) || lines.length === 0) {
    res.status(400).json({ error: 'lines array is required.' });
    return;
  }

  try {
    const targetDesc = targetLanguage === 'si' ? 'natural spoken Unicode Sinhala' : 'natural concise English';
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Translate each caption line into ${targetDesc}. Return a JSON array of strings matching the exact length (${lines.length}) and order:\n${JSON.stringify(lines)}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
    });

    const translated = JSON.parse((response.text ?? '[]').trim());
    res.json({ translations: Array.isArray(translated) ? translated : [] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Translation failed';
    res.status(502).json({ error: message });
  }
});

// Ensure unknown /api/* routes and body-parser / runtime errors always return JSON, never HTML.
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!req.path.startsWith('/api')) {
    next(err);
    return;
  }
  const e = err as { status?: number; type?: string; message?: string };
  const status = e.type === 'entity.too.large' ? 413 : e.status || 400;
  const message =
    e.type === 'entity.too.large'
      ? 'Uploaded audio/video payload exceeds the 30 MB server limit. Please use a shorter clip.'
      : e.message || 'Invalid API request.';
  res.status(status).json({ error: message });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws/live-transcribe' });

wss.on('connection', async (clientWs) => {
  if (!ai || !betaAi) {
    clientWs.send(
      JSON.stringify({
        type: 'error',
        message: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      })
    );
    clientWs.close();
    return;
  }

  let session: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
  let closed = false;

  const connectLive = async (
    client: GoogleGenAI,
    model: string,
    config: Parameters<typeof ai.live.connect>[0]['config']
  ) => {
    return await new Promise<Awaited<ReturnType<typeof ai.live.connect>>>((resolve, reject) => {
      let opened = false;
      client.live
        .connect({
          model,
          config,
          callbacks: {
            onopen: () => {
              opened = true;
              if (!closed && clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(JSON.stringify({ type: 'ready' }));
              }
            },
            onmessage: (message: LiveServerMessage) => {
              if (closed || clientWs.readyState !== WebSocket.OPEN) return;
              const content = message.serverContent as
                | (LiveServerMessage['serverContent'] & {
                    interimInputTranscription?: { text?: string };
                  })
                | undefined;

              if (content?.interimInputTranscription?.text) {
                clientWs.send(
                  JSON.stringify({
                    type: 'interim',
                    text: content.interimInputTranscription.text,
                  })
                );
              }
              if (content?.inputTranscription?.text) {
                clientWs.send(
                  JSON.stringify({
                    type: 'final',
                    text: content.inputTranscription.text,
                  })
                );
              }
            },
            onerror: (err: unknown) => {
              if (!opened) {
                reject(err);
                return;
              }
              if (!closed && clientWs.readyState === WebSocket.OPEN) {
                const msg = err instanceof Error ? err.message : 'Gemini Live stream error';
                clientWs.send(JSON.stringify({ type: 'error', message: msg }));
              }
            },
            onclose: () => {
              if (!opened) {
                reject(new Error('Live connection closed before ready (404/unsupported)'));
                return;
              }
              if (!closed && clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(JSON.stringify({ type: 'closed' }));
              }
            },
          },
        })
        .then((s) => {
          if (opened) resolve(s);
          else {
            // Wait briefly for onopen or onerror
            setTimeout(() => (opened ? resolve(s) : reject(new Error('Live open timeout'))), 1500);
          }
        })
        .catch(reject);
    });
  };

  try {
    try {
      session = await connectLive(betaAi, 'gemini-3.5-transcribe-live', {
        responseModalities: [Modality.TEXT],
        inputAudioTranscription: { languageCodes: [] },
      });
    } catch {
      session = await connectLive(betaAi, 'gemini-3.8-live', {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        systemInstruction:
          'You are a silent transcription listener. Never reply verbally; just listen.',
      });
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to connect to Gemini Live transcription';
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({ type: 'error', message: msg }));
      clientWs.close();
    }
    return;
  }

  clientWs.on('message', (raw) => {
    if (!session || closed) return;
    try {
      const parsed = JSON.parse(raw.toString());
      if (parsed?.audio && typeof parsed.audio === 'string') {
        session.sendRealtimeInput({
          audio: {
            data: parsed.audio,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      }
    } catch {
      // ignore malformed frames
    }
  });

  clientWs.on('close', () => {
    closed = true;
    try {
      session?.close();
    } catch {
      // ignore
    }
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Capify server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
