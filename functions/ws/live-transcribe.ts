import { normalizeGeminiModelId } from '../../shared/aiProviders';
import { sanitizeLiveSinhalaTranscript } from '../../shared/sinhalaNormalizer';

interface CFWebSocket extends WebSocket {
  accept?: () => void;
}

interface CFWebSocketPair {
  0: CFWebSocket;
  1: CFWebSocket;
}

declare const WebSocketPair: {
  new (): CFWebSocketPair;
};

interface PagesWsContext {
  request: Request;
  env: {
    GEMINI_API_KEY?: string;
  };
}

export async function onRequest(context: PagesWsContext): Promise<Response> {
  const { request, env } = context;
  const upgradeHeader = request.headers.get('Upgrade');
  if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
    return new Response('Expected WebSocket upgrade', { status: 426 });
  }

  const pair = new WebSocketPair();
  const client = pair[0];
  const server = pair[1];
  server.accept?.();

  let upstreamWs: WebSocket | null = null;
  let closed = false;
  let readySent = false;
  let pendingInterim = '';

  const flushPendingInterim = () => {
    const clean = sanitizeLiveSinhalaTranscript(pendingInterim);
    pendingInterim = '';
    if (clean && !closed) {
      server.send(JSON.stringify({ type: 'final', text: clean }));
    }
  };

  const connectUpstream = async (
    overrideKey?: string,
    preferredLiveModel?: string,
    languageMode?: string
  ) => {
    if (upstreamWs || closed) return;
    const key = (overrideKey || '').trim() || (env?.GEMINI_API_KEY || '').trim();
    if (!key) {
      server.send(
        JSON.stringify({
          type: 'error',
          message:
            'Gemini API key is missing. Add GEMINI_API_KEY in Cloudflare environment secrets or enter your own Gemini key in AI Providers.',
        })
      );
      server.close();
      return;
    }

    try {
      const targetUrl = `https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(
        key
      )}`;
      const resp = await fetch(targetUrl, {
        headers: { Upgrade: 'websocket' },
      });
      const ws = (resp as Response & { webSocket?: CFWebSocket }).webSocket;
      if (!ws) {
        server.send(
          JSON.stringify({
            type: 'error',
            message: 'Could not open upstream Gemini Live WebSocket from Cloudflare edge.',
          })
        );
        server.close();
        return;
      }
      ws.accept?.();
      upstreamWs = ws;

      const selectedModel = normalizeGeminiModelId(
        preferredLiveModel,
        'gemini-3.5-transcribe-live'
      );
      const isDedicatedStt = selectedModel === 'gemini-3.5-transcribe-live';
      const langMode =
        languageMode === 'sinhala' || languageMode === 'translate' ? languageMode : 'mixed';
      const languageCodes = langMode === 'sinhala' ? ['si-LK'] : ['si-LK', 'en-US'];

      ws.send(
        JSON.stringify({
          setup: {
            model: `models/${selectedModel}`,
            generationConfig: {
              responseModalities: [isDedicatedStt ? 'TEXT' : 'AUDIO'],
            },
            inputAudioTranscription: isDedicatedStt ? { languageCodes } : {},
            ...(isDedicatedStt
              ? {}
              : {
                  systemInstruction: {
                    parts: [
                      {
                        text:
                          langMode === 'sinhala'
                            ? 'You are a silent Sri Lankan Sinhala speech listener. Expect Sinhala language spoken audio. Never speak back.'
                            : 'You are a silent Sri Lankan Sinhala and English speech listener. Never speak back.',
                      },
                    ],
                  },
                }),
          },
        })
      );

      ws.addEventListener('message', (ev) => {
        if (closed) return;
        try {
          const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '{}') as {
            setupComplete?: unknown;
            serverContent?: {
              turnComplete?: boolean;
              waitingForInput?: boolean;
              interimInputTranscription?: { text?: string };
              inputTranscription?: { text?: string };
            };
          };
          if (msg.setupComplete && !readySent) {
            readySent = true;
            server.send(JSON.stringify({ type: 'ready', model: selectedModel }));
          }
          if (msg.serverContent?.interimInputTranscription?.text) {
            const clean = sanitizeLiveSinhalaTranscript(
              msg.serverContent.interimInputTranscription.text
            );
            if (clean) {
              pendingInterim = clean;
              server.send(
                JSON.stringify({
                  type: 'interim',
                  text: clean,
                })
              );
            }
          }
          if (msg.serverContent?.inputTranscription?.text) {
            const clean = sanitizeLiveSinhalaTranscript(
              msg.serverContent.inputTranscription.text
            );
            pendingInterim = '';
            if (clean) {
              server.send(
                JSON.stringify({
                  type: 'final',
                  text: clean,
                })
              );
            }
          }
          if (msg.serverContent?.turnComplete || msg.serverContent?.waitingForInput) {
            flushPendingInterim();
          }
        } catch {
          // ignore
        }
      });

      ws.addEventListener('close', () => {
        flushPendingInterim();
        if (!closed) {
          server.send(JSON.stringify({ type: 'closed' }));
          server.close();
        }
      });
    } catch (err) {
      server.send(
        JSON.stringify({
          type: 'error',
          message: err instanceof Error ? err.message : 'Live WebSocket connection failed.',
        })
      );
      server.close();
    }
  };

  const fallbackInit = setTimeout(() => {
    void connectUpstream();
  }, 150);

  server.addEventListener('message', (ev) => {
    if (closed) return;
    try {
      const parsed = JSON.parse(typeof ev.data === 'string' ? ev.data : '{}') as {
        type?: string;
        apiKey?: string;
        model?: string;
        languageMode?: string;
        audio?: string;
      };
      if (parsed.type === 'init') {
        clearTimeout(fallbackInit);
        void connectUpstream(parsed.apiKey, parsed.model, parsed.languageMode);
        return;
      }
      if (parsed.type === 'flush') {
        flushPendingInterim();
        return;
      }
      if (parsed.audio && upstreamWs && readySent) {
        upstreamWs.send(
          JSON.stringify({
            realtimeInput: {
              audio: {
                data: parsed.audio,
                mimeType: 'audio/pcm;rate=16000',
              },
            },
          })
        );
      }
    } catch {
      // ignore
    }
  });

  server.addEventListener('close', () => {
    closed = true;
    clearTimeout(fallbackInit);
    try {
      upstreamWs?.close();
    } catch {
      // ignore
    }
  });

  return new Response(null, {
    status: 101,
    webSocket: client,
  } as ResponseInit & { webSocket: WebSocket });
}
