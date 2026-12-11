import {
  HttpStatusError,
  normalizeProviderId,
  runProofreadSinhalaLines,
  runTestProvider,
  runTranscribeAudio,
  runTranscribeChunk,
  runTranslateCaptions,
  uint8ArrayToBase64,
  type ProviderRequestConfig,
} from '../../shared/aiProviders';

interface PagesContext {
  request: Request;
  env: {
    GEMINI_API_KEY?: string;
  };
  params: {
    route?: string | string[];
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function buildConfig(
  request: Request,
  env: PagesContext['env'],
  overrides?: {
    provider?: string;
    model?: string;
    fixSinhalaModel?: string;
    translateModel?: string;
    liveModel?: string;
  }
): ProviderRequestConfig {
  return {
    provider: normalizeProviderId(request.headers.get('x-ai-provider') || overrides?.provider),
    apiKey: request.headers.get('x-provider-api-key') || '',
    model: request.headers.get('x-provider-model') || overrides?.model || '',
    fixSinhalaModel:
      request.headers.get('x-fix-sinhala-model') || overrides?.fixSinhalaModel || undefined,
    translateModel:
      request.headers.get('x-translate-model') || overrides?.translateModel || undefined,
    liveModel:
      request.headers.get('x-live-model') || overrides?.liveModel || undefined,
    customBaseUrl: request.headers.get('x-provider-base-url') || '',
    serverGeminiKey: env?.GEMINI_API_KEY || '',
  };
}

async function extractMediaFromWebRequest(request: Request): Promise<{
  audioBase64: string;
  mimeType: string;
  durationSec: number;
  languageMode: string;
} | null> {
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (
    ct.includes('application/octet-stream') ||
    ct.startsWith('audio/') ||
    ct.startsWith('video/')
  ) {
    const buf = await request.arrayBuffer();
    if (buf.byteLength === 0) return null;
    if (buf.byteLength > 25 * 1024 * 1024) {
      throw new HttpStatusError(
        413,
        'Uploaded audio payload exceeds the 25 MB Cloudflare request limit. Please use a shorter clip.'
      );
    }
    const rawMime = request.headers.get('x-mime-type') || ct || 'audio/wav';
    return {
      audioBase64: uint8ArrayToBase64(new Uint8Array(buf)),
      mimeType: rawMime.split(';')[0].trim() || 'audio/wav',
      durationSec: Number(request.headers.get('x-duration-sec') || 0),
      languageMode: request.headers.get('x-language-mode') || 'mixed',
    };
  }

  const body = (await request.json().catch(() => null)) as {
    audioBase64?: string;
    mimeType?: string;
    durationSec?: number;
    languageMode?: string;
  } | null;
  if (!body?.audioBase64 || !body?.mimeType) return null;
  return {
    audioBase64: body.audioBase64,
    mimeType: body.mimeType.split(';')[0].trim() || 'audio/mp3',
    durationSec: Number(body.durationSec) || 0,
    languageMode: body.languageMode || 'mixed',
  };
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env, params } = context;
  const routeParts = Array.isArray(params.route)
    ? params.route
    : params.route
      ? [params.route]
      : [];
  const subPath = routeParts.join('/').replace(/^\/+|\/+$/g, '');

  try {
    if (request.method === 'GET' && subPath === 'health') {
      return jsonResponse({
        ok: true,
        runtime: 'cloudflare-pages',
        geminiConfigured: Boolean(env?.GEMINI_API_KEY),
      });
    }

    if (request.method === 'POST' && subPath === 'test-provider') {
      const body = (await request.json().catch(() => ({}))) as {
        provider?: string;
        model?: string;
      };
      const cfg = buildConfig(request, env, {
        provider: body.provider,
        model: body.model,
      });
      const res = await runTestProvider(cfg);
      return jsonResponse(res);
    }

    if (request.method === 'POST' && subPath === 'transcribe-audio') {
      const media = await extractMediaFromWebRequest(request);
      if (!media) {
        return jsonResponse(
          { error: 'Audio or video payload and mimeType are required.' },
          400
        );
      }
      const cfg = buildConfig(request, env);
      const res = await runTranscribeAudio(cfg, media);
      return jsonResponse(res);
    }

    if (request.method === 'POST' && subPath === 'transcribe-chunk') {
      const media = await extractMediaFromWebRequest(request);
      if (!media) {
        return jsonResponse({ error: 'Audio payload and mimeType are required.' }, 400);
      }
      const cfg = buildConfig(request, env);
      const res = await runTranscribeChunk(cfg, media);
      return jsonResponse(res);
    }

    if (request.method === 'POST' && subPath === 'translate-captions') {
      const body = (await request.json().catch(() => ({}))) as {
        lines?: string[];
        targetLanguage?: string;
        translateModel?: string;
      };
      if (!Array.isArray(body.lines) || body.lines.length === 0) {
        return jsonResponse({ error: 'lines array is required.' }, 400);
      }
      const cfg = buildConfig(request, env, {
        translateModel: body.translateModel,
      });
      const translations = await runTranslateCaptions(
        cfg,
        body.lines,
        String(body.targetLanguage || 'en')
      );
      return jsonResponse({ translations });
    }

    if (request.method === 'POST' && subPath === 'proofread-sinhala') {
      const body = (await request.json().catch(() => ({}))) as {
        lines?: string[];
        fixSinhalaModel?: string;
      };
      if (!Array.isArray(body.lines) || body.lines.length === 0) {
        return jsonResponse({ error: 'lines array is required.' }, 400);
      }
      const cfg = buildConfig(request, env, {
        fixSinhalaModel: body.fixSinhalaModel,
      });
      const corrected = await runProofreadSinhalaLines(cfg, body.lines);
      return jsonResponse({ lines: corrected });
    }

    return jsonResponse({ error: 'API endpoint not found.' }, 404);
  } catch (err: unknown) {
    const status = err instanceof HttpStatusError ? err.status : 502;
    const message = err instanceof Error ? err.message : 'API request failed.';
    return jsonResponse({ error: message }, status);
  }
}
