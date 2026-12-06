import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64ToUint8Array,
  normalizeProviderId,
  parseTimestampedTranscript,
  uint8ArrayToBase64,
  validateCustomEndpointUrl,
} from '../../shared/aiProviders';
import {
  AI_PROVIDER_OPTIONS,
  buildProviderRequestHeaders,
} from './aiProviderConfig';
import {
  linesNeedSinhalaNormalization,
  normalizeCaptionLines,
  reconcileCaptionLineText,
} from './captions';
import { onRequest as cfApiOnRequest } from '../../functions/api/[[route]]';

test('validateCustomEndpointUrl blocks private/loopback/non-HTTPS URLs and accepts valid HTTPS endpoints', () => {
  assert.equal(
    validateCustomEndpointUrl('https://api.together.xyz/v1/'),
    'https://api.together.xyz/v1'
  );
  assert.throws(() => validateCustomEndpointUrl('http://api.openai.com/v1'), /HTTPS/);
  assert.throws(() => validateCustomEndpointUrl('https://localhost:8080/v1'), /not permitted/);
  assert.throws(() => validateCustomEndpointUrl('https://127.0.0.1/v1'), /not permitted/);
  assert.throws(() => validateCustomEndpointUrl('https://169.254.169.254/latest'), /not permitted/);
  assert.throws(() => validateCustomEndpointUrl('https://192.168.1.50/v1'), /not permitted/);
  assert.throws(() => validateCustomEndpointUrl('https://user:secret@api.example.com/v1'), /credentials/);
});

test('base64ToUint8Array and uint8ArrayToBase64 round-trip cleanly without Node Buffer', () => {
  const src = new Uint8Array([82, 73, 70, 70, 0, 255, 128, 42]);
  const b64 = uint8ArrayToBase64(src);
  const out = base64ToUint8Array(b64);
  assert.deepEqual(Array.from(out), Array.from(src));
});

test('AI provider options cover Gemini, OpenAI, Groq, ElevenLabs, and custom providers', () => {
  const ids = AI_PROVIDER_OPTIONS.map((o) => o.id);
  assert.ok(ids.includes('capify-gemini'));
  assert.ok(ids.includes('gemini'));
  assert.ok(ids.includes('openai'));
  assert.ok(ids.includes('groq'));
  assert.ok(ids.includes('elevenlabs'));
  assert.ok(ids.includes('custom'));

  assert.equal(normalizeProviderId('OPENAI'), 'openai');
  assert.equal(normalizeProviderId('unknown-provider'), 'capify-gemini');

  const headers = buildProviderRequestHeaders({
    provider: 'groq',
    apiKey: 'gsk_test_123',
    model: 'whisper-large-v3',
    customBaseUrl: '',
    rememberKeyOnDevice: true,
  });
  assert.equal(headers['x-ai-provider'], 'groq');
  assert.equal(headers['x-provider-api-key'], 'gsk_test_123');
  assert.equal(headers['x-provider-model'], 'whisper-large-v3');
});

test('parseTimestampedTranscript parses Sinhala [MM:SS] lines accurately', () => {
  const raw = '[00:01] ආයුබෝවන් ඔයාලට\n[00:04] අද අපි recipe එකක් හදමු';
  const segs = parseTimestampedTranscript(raw, 8);
  assert.equal(segs.length, 2);
  assert.equal(segs[0].startSec, 1);
  assert.equal(segs[0].text, 'ආයුබෝවන් ඔයාලට');
  assert.equal(segs[1].startSec, 4);
});

test('Cloudflare Pages Function handler returns JSON for /api/health, 400 for missing key, and JSON 404', async () => {
  const healthResp = await cfApiOnRequest({
    request: new Request('https://capify.pages.dev/api/health', { method: 'GET' }),
    env: { GEMINI_API_KEY: 'test-key' },
    params: { route: ['health'] },
  });
  assert.equal(healthResp.status, 200);
  const healthJson = (await healthResp.json()) as { ok: boolean; runtime: string; geminiConfigured: boolean };
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.runtime, 'cloudflare-pages');
  assert.equal(healthJson.geminiConfigured, true);

  const missingKeyResp = await cfApiOnRequest({
    request: new Request('https://capify.pages.dev/api/test-provider', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-ai-provider': 'openai',
      },
      body: JSON.stringify({ provider: 'openai', model: 'gpt-4o-transcribe' }),
    }),
    env: {},
    params: { route: ['test-provider'] },
  });
  assert.equal(missingKeyResp.status, 400);
  const errJson = (await missingKeyResp.json()) as { error: string };
  assert.match(errJson.error, /OPENAI API key/i);

  const notFoundResp = await cfApiOnRequest({
    request: new Request('https://capify.pages.dev/api/nonexistent', { method: 'GET' }),
    env: {},
    params: { route: ['nonexistent'] },
  });
  assert.equal(notFoundResp.status, 404);
  const nfJson = (await notFoundResp.json()) as { error: string };
  assert.match(nfJson.error, /not found/i);

  const proofreadValidationResp = await cfApiOnRequest({
    request: new Request('https://capify.pages.dev/api/proofread-sinhala', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lines: [] }),
    }),
    env: {},
    params: { route: ['proofread-sinhala'] },
  });
  assert.equal(proofreadValidationResp.status, 400);
});

test('normalizeCaptionLines and reconcileCaptionLineText repair Sinhala while preserving timing', () => {
  const brokenLines = [
    {
      id: 'l_broken',
      behindPerson: false,
      muted: false,
      words: [
        { text: 'යන්න', start: 0.2, end: 0.7, emphasized: false },
        { text: 'ඔබ', start: 0.7, end: 1.2, emphasized: false },
        { text: 'ඕ\u0DCFක.', start: 1.2, end: 2.1, emphasized: true, isBigWord: true },
      ],
    },
  ];
  assert.equal(linesNeedSinhalaNormalization(brokenLines), true);
  const normalized = normalizeCaptionLines(brokenLines);
  assert.equal(normalized[0].words[2].text, 'ඕක.');
  assert.equal(normalized[0].words[2].start, 1.2);
  assert.equal(normalized[0].words[2].isBigWord, true);

  const reconciled = reconcileCaptionLineText(normalized[0], 'යන්න ඔබ ඕනෑම');
  assert.equal(reconciled.words.map((w) => w.text).join(' '), 'යන්න ඔබ ඕනෑම');
  assert.equal(reconciled.words[2].emphasized, true);
  assert.equal(reconciled.words[2].end, 2.1);
});
