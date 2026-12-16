import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import {
  HttpStatusError,
  normalizeGeminiModelId,
  normalizeProviderId,
  runProofreadSinhalaLines,
  runTestProvider,
  runTranscribeAudio,
  runTranscribeChunk,
  runTranslateCaptions,
  type ProviderRequestConfig,
} from './shared/aiProviders';
import { sanitizeLiveSinhalaTranscript } from './shared/sinhalaNormalizer';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getServerGeminiKey(): string {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return key && key !== 'MY_GEMINI_API_KEY' ? key : '';
}

function getAiClient(apiKey: string, apiVersion?: 'v1' | 'v1beta'): GoogleGenAI | null {
  if (!apiKey) return null;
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

function buildProviderConfig(req: express.Request): ProviderRequestConfig {
  const provider = normalizeProviderId(
    typeof req.headers['x-ai-provider'] === 'string'
      ? req.headers['x-ai-provider']
      : (req.body?.provider as string | undefined)
  );
  const apiKey =
    typeof req.headers['x-provider-api-key'] === 'string'
      ? req.headers['x-provider-api-key']
      : '';
  const model =
    typeof req.headers['x-provider-model'] === 'string'
      ? req.headers['x-provider-model']
      : typeof req.body?.model === 'string'
        ? req.body.model
        : '';
  const fixSinhalaModel =
    typeof req.headers['x-fix-sinhala-model'] === 'string'
      ? req.headers['x-fix-sinhala-model']
      : typeof req.body?.fixSinhalaModel === 'string'
        ? req.body.fixSinhalaModel
        : undefined;
  const translateModel =
    typeof req.headers['x-translate-model'] === 'string'
      ? req.headers['x-translate-model']
      : typeof req.body?.translateModel === 'string'
        ? req.body.translateModel
        : undefined;
  const liveModel =
    typeof req.headers['x-live-model'] === 'string'
      ? req.headers['x-live-model']
      : typeof req.body?.liveModel === 'string'
        ? req.body.liveModel
        : undefined;
  const customBaseUrl =
    typeof req.headers['x-provider-base-url'] === 'string'
      ? req.headers['x-provider-base-url']
      : '';

  return {
    provider,
    apiKey,
    model,
    fixSinhalaModel,
    translateModel,
    liveModel,
    customBaseUrl,
    serverGeminiKey: getServerGeminiKey(),
  };
}

const app = express();
app.post(
  '/api/convert-mp4',
  express.raw({
    type: ['video/*', 'application/octet-stream'],
    limit: '200mb',
  }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: 'Non-empty video payload is required.' });
      return;
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capify-mp4-'));
    const inPath = path.join(tmpDir, 'input.webm');
    const outPath = path.join(tmpDir, 'output.mp4');

    try {
      await fs.writeFile(inPath, req.body);
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          inPath,
          '-map',
          '0:v:0',
          '-map',
          '0:a?',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '20',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-movflags',
          '+faststart',
          outPath,
        ],
        { timeout: 120_000, maxBuffer: 2 * 1024 * 1024 }
      );
      const mp4Buffer = await fs.readFile(outPath);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', 'attachment; filename="capify_export.mp4"');
      res.send(mp4Buffer);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      const msg =
        code === 'ENOENT'
          ? 'Server MP4 encoder (ffmpeg) is not installed.'
          : err instanceof Error
            ? `MP4 conversion failed: ${err.message}`
            : 'MP4 conversion failed.';
      res.status(code === 'ENOENT' ? 503 : 500).json({ error: msg });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
);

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
    runtime: 'node-express',
    geminiConfigured: Boolean(getServerGeminiKey()),
  });
});

app.post('/api/test-provider', async (req, res) => {
  try {
    const cfg = buildProviderConfig(req);
    const result = await runTestProvider(cfg);
    res.json(result);
  } catch (err: unknown) {
    const status = err instanceof HttpStatusError ? err.status : 502;
    const message = err instanceof Error ? err.message : 'Provider verification failed.';
    res.status(status).json({ error: message });
  }
});

app.post('/api/transcribe-audio', async (req, res) => {
  const media = extractMediaFromRequest(req);
  if (!media) {
    res.status(400).json({ error: 'Audio or video payload and mimeType are required.' });
    return;
  }

  try {
    const cfg = buildProviderConfig(req);
    const result = await runTranscribeAudio(cfg, media);
    res.json(result);
  } catch (err: unknown) {
    const status = err instanceof HttpStatusError ? err.status : 502;
    const message = err instanceof Error ? err.message : 'Transcription failed';
    res.status(status).json({ error: message });
  }
});

app.post('/api/transcribe-chunk', async (req, res) => {
  const media = extractMediaFromRequest(req);
  if (!media) {
    res.status(400).json({ error: 'Audio payload and mimeType are required.' });
    return;
  }

  try {
    const cfg = buildProviderConfig(req);
    const result = await runTranscribeChunk(cfg, media);
    res.json(result);
  } catch (err: unknown) {
    const status = err instanceof HttpStatusError ? err.status : 502;
    const message = err instanceof Error ? err.message : 'Chunk transcription failed';
    res.status(status).json({ error: message });
  }
});

app.post('/api/translate-captions', async (req, res) => {
  const { lines, targetLanguage } = req.body ?? {};
  if (!Array.isArray(lines) || lines.length === 0) {
    res.status(400).json({ error: 'lines array is required.' });
    return;
  }

  try {
    const cfg = buildProviderConfig(req);
    const translations = await runTranslateCaptions(cfg, lines, String(targetLanguage || 'en'));
    res.json({ translations });
  } catch (err: unknown) {
    const status = err instanceof HttpStatusError ? err.status : 502;
    const message = err instanceof Error ? err.message : 'Translation failed';
    res.status(status).json({ error: message });
  }
});

app.post('/api/proofread-sinhala', async (req, res) => {
  const { lines } = req.body ?? {};
  if (!Array.isArray(lines) || lines.length === 0) {
    res.status(400).json({ error: 'lines array is required.' });
    return;
  }

  try {
    const cfg = buildProviderConfig(req);
    const corrected = await runProofreadSinhalaLines(cfg, lines);
    res.json({ lines: corrected });
  } catch (err: unknown) {
    const status = err instanceof HttpStatusError ? err.status : 502;
    const message = err instanceof Error ? err.message : 'Sinhala proofreading failed';
    res.status(status).json({ error: message });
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
  type LiveSession = Awaited<ReturnType<GoogleGenAI['live']['connect']>>;
  let session: LiveSession | null = null;
  let setupComplete = false;
  let connecting = false;
  let closed = false;
  let pendingInterim = '';
  const bufferedAudio: string[] = [];

  const flushPendingInterim = () => {
    const clean = sanitizeLiveSinhalaTranscript(pendingInterim);
    pendingInterim = '';
    if (clean && !closed && clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(
        JSON.stringify({
          type: 'final',
          text: clean,
        })
      );
    }
  };

  const connectLive = async (
    client: GoogleGenAI,
    model: string,
    config: Parameters<GoogleGenAI['live']['connect']>[0]['config']
  ) => {
    return await new Promise<LiveSession>((resolve, reject) => {
      let opened = false;
      let settled = false;
      let resolvedSession: LiveSession | null = null;
      let readyDone = false;

      const tryResolveReady = () => {
        if (!settled && readyDone && resolvedSession) {
          settled = true;
          resolve(resolvedSession);
        }
      };

      const failBeforeReady = (err: unknown) => {
        if (settled) return;
        settled = true;
        reject(err instanceof Error ? err : new Error(String(err || 'Live setup failed')));
      };

      const setupTimeout = setTimeout(() => {
        if (!readyDone) {
          try {
            resolvedSession?.close();
          } catch {}
          failBeforeReady(new Error(`Live model ${model} setup timed out`));
        }
      }, 6500);

      client.live
        .connect({
          model,
          config,
          callbacks: {
            onopen: () => {
              opened = true;
            },
            onmessage: (message: LiveServerMessage) => {
              if (closed) return;
              if (message.setupComplete && !readyDone) {
                readyDone = true;
                clearTimeout(setupTimeout);
                tryResolveReady();
                return;
              }
              if (clientWs.readyState !== WebSocket.OPEN) return;

              const content = message.serverContent as
                | (LiveServerMessage['serverContent'] & {
                    interimInputTranscription?: { text?: string };
                  })
                | undefined;

              if (content?.interimInputTranscription?.text) {
                const clean = sanitizeLiveSinhalaTranscript(
                  content.interimInputTranscription.text
                );
                if (clean) {
                  pendingInterim = clean;
                  clientWs.send(
                    JSON.stringify({
                      type: 'interim',
                      text: clean,
                    })
                  );
                }
              }

              if (content?.inputTranscription?.text) {
                const clean = sanitizeLiveSinhalaTranscript(
                  content.inputTranscription.text
                );
                pendingInterim = '';
                if (clean) {
                  clientWs.send(
                    JSON.stringify({
                      type: 'final',
                      text: clean,
                    })
                  );
                }
              }

              if (content?.turnComplete || content?.waitingForInput) {
                flushPendingInterim();
              }
            },
            onerror: (err: unknown) => {
              if (!readyDone) {
                clearTimeout(setupTimeout);
                failBeforeReady(err);
                return;
              }
              if (!closed && clientWs.readyState === WebSocket.OPEN) {
                const msg = err instanceof Error ? err.message : 'Gemini Live stream error';
                clientWs.send(JSON.stringify({ type: 'error', message: msg }));
              }
            },
            onclose: () => {
              if (!readyDone) {
                clearTimeout(setupTimeout);
                failBeforeReady(
                  new Error(
                    opened
                      ? `Model ${model} closed before setupComplete`
                      : 'Live connection closed before ready (404/unsupported)'
                  )
                );
                return;
              }
              flushPendingInterim();
              if (!closed && clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(JSON.stringify({ type: 'closed' }));
              }
            },
          },
        })
        .then((s) => {
          resolvedSession = s;
          tryResolveReady();
        })
        .catch((err) => {
          clearTimeout(setupTimeout);
          failBeforeReady(err);
        });
    });
  };

  const initSession = async (
    overrideKey?: string,
    preferredLiveModel?: string,
    languageMode?: string
  ) => {
    if (session || connecting || closed) return;
    connecting = true;
    const key = (overrideKey || '').trim() || getServerGeminiKey();
    const betaClient = getAiClient(key, 'v1beta');
    if (!betaClient) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            message:
              'Gemini API key is not configured. Add GEMINI_API_KEY on the server or enter your own Gemini key in AI Providers.',
          })
        );
        clientWs.close();
      }
      return;
    }

    const langMode =
      languageMode === 'sinhala' || languageMode === 'translate' ? languageMode : 'mixed';
    const languageCodes = langMode === 'sinhala' ? ['si-LK'] : ['si-LK', 'en-US'];

    const requestedLive = normalizeGeminiModelId(
      preferredLiveModel,
      'gemini-3.5-transcribe-live'
    );
    const liveCandidates = Array.from(
      new Set([
        requestedLive,
        'gemini-3.5-transcribe-live',
        'gemini-4-live',
        'gemini-2.5-flash-native-audio-preview-09-2025',
      ])
    );

    try {
      let lastLiveErr: unknown = null;
      let activeModel = liveCandidates[0];
      for (const candidateModel of liveCandidates) {
        try {
          const isDedicatedStt = candidateModel === 'gemini-3.5-transcribe-live';
          session = await connectLive(
            betaClient,
            candidateModel,
            isDedicatedStt
              ? {
                  responseModalities: [Modality.TEXT],
                  inputAudioTranscription: { languageCodes },
                }
              : {
                  responseModalities: [Modality.AUDIO],
                  inputAudioTranscription: {},
                  systemInstruction:
                    langMode === 'sinhala'
                      ? 'You are a silent Sri Lankan Sinhala speech listener. Expect Sinhala language spoken audio. Never speak back.'
                      : 'You are a silent Sri Lankan Sinhala and English speech listener. Expect Sri Lankan Sinhala with occasional English words. Never speak back.',
                }
          );
          activeModel = candidateModel;
          setupComplete = true;
          break;
        } catch (err) {
          lastLiveErr = err;
          session = null;
        }
      }
      if (!session || !setupComplete) {
        throw lastLiveErr instanceof Error
          ? lastLiveErr
          : new Error('Failed to connect to Gemini Live transcription');
      }

      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'ready', model: activeModel }));
      }

      while (bufferedAudio.length > 0 && session && setupComplete && !closed) {
        const nextB64 = bufferedAudio.shift();
        if (nextB64) {
          session.sendRealtimeInput({
            audio: { data: nextB64, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to connect to Gemini Live transcription';
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'error', message: msg }));
        clientWs.close();
      }
    }
  };

  // Fallback timer: if client didn't send an init frame immediately (e.g. raw WS probe), init with server key.
  const autoInitTimer = setTimeout(() => {
    if (!connecting && !session && !closed) {
      void initSession();
    }
  }, 150);

  clientWs.on('message', (raw) => {
    if (closed) return;
    try {
      const parsed = JSON.parse(raw.toString()) as {
        type?: string;
        apiKey?: string;
        model?: string;
        languageMode?: string;
        audio?: string;
      };
      if (parsed?.type === 'init') {
        clearTimeout(autoInitTimer);
        void initSession(parsed.apiKey, parsed.model, parsed.languageMode);
        return;
      }
      if (parsed?.type === 'flush') {
        if (session && setupComplete) {
          try {
            session.sendRealtimeInput({ audioStreamEnd: true });
          } catch {}
        }
        flushPendingInterim();
        return;
      }
      if (parsed?.audio && typeof parsed.audio === 'string') {
        if (session && setupComplete) {
          session.sendRealtimeInput({
            audio: {
              data: parsed.audio,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (bufferedAudio.length < 40) {
          bufferedAudio.push(parsed.audio);
        }
      }
    } catch {
      // ignore malformed frames
    }
  });

  clientWs.on('close', () => {
    closed = true;
    clearTimeout(autoInitTimer);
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
