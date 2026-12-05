import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  findActiveLineAndWord,
  splitLineAtWord,
  joinWithNextLine,
  nudgeWordTiming,
  computeProjectDuration,
  transcriptTextToLines,
  isPlayableMediaFile,
  canDrawVideoFrame,
} from './captions';
import { downsampleTo16kPCM, computeRmsLevel, encodeWav16k } from './audioResample';
import { safeParseJsonResponse } from './api';
import {
  computeCaptionProgressSnapshot,
  computeTranscribeStagePercent,
  formatByteSize,
  formatMediaDuration,
} from './captionProgress';
import { isIOSUserAgent } from '../hooks/usePWAInstall';
import { SITE_MEDIA, getLookDeckMedia } from '../constants/mediaAssets';
import {
  HERO_LOOK_PRESETS,
  formatHeroClock,
  formatHeroRangeTime,
  getHeroPreviewState,
} from './heroPreviewTimeline';
import type { CaptionLine } from '../types/capify';

const mockLines: CaptionLine[] = [
  {
    id: 'l1',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'ආයුබෝවන්', start: 0.2, end: 0.8 },
      { text: 'ඔයාලට', start: 0.8, end: 1.5 },
      { text: 'අද', start: 1.5, end: 2.0 },
    ],
  },
  {
    id: 'l2',
    behindPerson: false,
    muted: false,
    words: [
      { text: 'නියමයි', start: 2.4, end: 3.1 },
    ],
  },
];

test('findActiveLineAndWord locates active line and word at timestamp', () => {
  const res = findActiveLineAndWord(mockLines, 1.0);
  assert.equal(res.line?.id, 'l1');
  assert.equal(res.wordIndex, 1);

  const empty = findActiveLineAndWord(mockLines, 10.0);
  assert.equal(empty.line, null);
  assert.equal(empty.wordIndex, -1);
});

test('splitLineAtWord and joinWithNextLine preserve words cleanly', () => {
  const split = splitLineAtWord(mockLines, 'l1', 2);
  assert.equal(split.length, 3);
  assert.equal(split[0].words.length, 2);
  assert.equal(split[1].words.length, 1);

  const joined = joinWithNextLine(split, 'l1');
  assert.equal(joined.length, 2);
  assert.equal(joined[0].words.length, 3);
});

test('nudgeWordTiming updates word start/end safely with minimum duration', () => {
  const nudged = nudgeWordTiming(mockLines, 'l1', 0, -0.5, -0.5);
  assert.equal(nudged[0].words[0].start, 0);
  assert.ok(nudged[0].words[0].end >= 0.1);
});

test('computeProjectDuration and transcriptTextToLines compute accurate durations', () => {
  assert.equal(computeProjectDuration(mockLines, 0), 5);
  assert.equal(computeProjectDuration(mockLines, 14.2), 14.2);

  const liveLines = transcriptTextToLines('අද අපි අලුත් වැඩක් කරමු', 1.0, 4.0, 3);
  assert.equal(liveLines.length, 2);
  assert.equal(liveLines[0].words[0].start, 1);
});

test('downsampleTo16kPCM resamples 48kHz audio to 16kHz and computes RMS', () => {
  const input = new Float32Array(480);
  for (let i = 0; i < input.length; i++) {
    input[i] = Math.sin((i / 480) * Math.PI * 2) * 0.5;
  }
  const pcm = downsampleTo16kPCM(input, 48000, 16000);
  assert.equal(pcm.length, 160);
  assert.ok(computeRmsLevel(input) > 0.5);

  const wav = encodeWav16k(pcm, 16000);
  assert.equal(wav.byteLength, 44 + 160 * 2);
  const header = String.fromCharCode(...new Uint8Array(wav, 0, 4));
  assert.equal(header, 'RIFF');
});

test('safeParseJsonResponse surfaces friendly errors for HTML 413/502 and non-JSON payloads', async () => {
  const html413 = new Response('<!doctype html><html><title>413</title></html>', {
    status: 413,
    headers: { 'Content-Type': 'text/html' },
  });
  await assert.rejects(
    () => safeParseJsonResponse(html413),
    /too large for the server limit/i
  );

  const html502 = new Response('<!doctype html><html>Bad Gateway</html>', {
    status: 502,
    headers: { 'Content-Type': 'text/html' },
  });
  await assert.rejects(
    () => safeParseJsonResponse(html502),
    /timed out while transcribing/i
  );

  const jsonErr = new Response(JSON.stringify({ error: 'Invalid audio' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  });
  await assert.rejects(() => safeParseJsonResponse(jsonErr), /Invalid audio/);

  const okResp = new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const parsed = await safeParseJsonResponse<{ ok: boolean }>(okResp);
  assert.equal(parsed.ok, true);
});

test('isPlayableMediaFile detects video and audio uploads even with empty mime type', () => {
  assert.equal(isPlayableMediaFile({ name: 'clip.mp4', type: 'video/mp4' }), true);
  assert.equal(isPlayableMediaFile({ name: 'voice.m4a', type: 'audio/mp4' }), true);
  assert.equal(isPlayableMediaFile({ name: 'mobile_clip.MOV', type: '' }), true);
  assert.equal(isPlayableMediaFile({ name: 'notes.txt', type: 'text/plain' }), false);
});

test('canDrawVideoFrame guards zero-dimension audio-only files and unloaded videos', () => {
  assert.equal(canDrawVideoFrame(true, 4, 1080, 1920), true);
  assert.equal(canDrawVideoFrame(true, 4, 0, 0), false);
  assert.equal(canDrawVideoFrame(true, 1, 1080, 1920), false);
  assert.equal(canDrawVideoFrame(false, 4, 1080, 1920), false);
});

test('computeCaptionProgressSnapshot tracks stages, monotonic percent, and provider privacy line', () => {
  assert.equal(formatMediaDuration(92), '1:32');
  assert.equal(formatMediaDuration(0), '');
  assert.equal(formatByteSize(1_950_000), '1.9 MB');
  assert.equal(formatByteSize(420_000), '410 KB');

  const audioPhase = computeCaptionProgressSnapshot({
    activeStage: 'audio',
    audioPercent: 50,
    providerId: 'gemini',
    providerName: 'Google Gemini (Own Key)',
    modelName: 'gemini-2.5-flash',
    hasOwnKey: true,
  });
  assert.equal(audioPhase.stages[0].status, 'active');
  assert.equal(audioPhase.stages[1].status, 'pending');
  assert.ok(audioPhase.overallPercent > 0 && audioPhase.overallPercent <= 22);

  const transcribePhase = computeCaptionProgressSnapshot({
    activeStage: 'transcribe',
    audioPercent: 100,
    enginePercent: 100,
    transcribeElapsedMs: 6000,
    durationSec: 20,
    extractedBytes: 640_000,
    usedCompactWav: true,
    providerId: 'gemini',
    providerName: 'Google Gemini (Own Key)',
    modelName: 'gemini-2.5-flash',
    hasOwnKey: true,
  });
  assert.equal(transcribePhase.stages[0].status, 'completed');
  assert.equal(transcribePhase.stages[1].status, 'completed');
  assert.equal(transcribePhase.stages[2].status, 'active');
  assert.equal(transcribePhase.stages[3].status, 'pending');
  assert.match(
    transcribePhase.stages[2].subtitle,
    /Sent to Google Gemini with your own key\. Only the audio, never the video\./
  );
  assert.ok(transcribePhase.overallPercent >= 36 && transcribePhase.overallPercent <= 88);
  assert.ok(computeTranscribeStagePercent(2000, 10) < computeTranscribeStagePercent(12000, 10));

  const timingDone = computeCaptionProgressSnapshot({
    activeStage: 'timing',
    timingPercent: 100,
    providerId: 'openai',
    providerName: 'OpenAI (Own Key)',
    modelName: 'gpt-4o-transcribe',
    hasOwnKey: true,
  });
  assert.equal(timingDone.overallPercent, 100);
  assert.equal(timingDone.stages[3].status, 'active');
});

test('isIOSUserAgent detects iPhone/iPad Safari and excludes Android/Desktop', () => {
  assert.equal(isIOSUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)'), true);
  assert.equal(isIOSUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'), true);
  assert.equal(isIOSUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), false);
  assert.equal(isIOSUserAgent('Mozilla/5.0 (X11; Linux x86_64) Chrome/126.0.0.0'), false);
});

test('getHeroPreviewState progressively reveals words and formats exact timestamps', () => {
  assert.equal(HERO_LOOK_PRESETS.length, 5);
  assert.equal(formatHeroRangeTime(2.36), '0:02.36');
  assert.equal(formatHeroClock(12.04), '00:12.0');

  const s1 = getHeroPreviewState(0.6);
  assert.equal(s1.activeWord.text, 'ආයුබෝවන්');
  assert.equal(s1.visibleWords.length, 1);

  const s2 = getHeroPreviewState(2.5);
  assert.equal(s2.activeWord.text, 'අපි');
  assert.equal(s2.visibleWords.map((w) => w.text).join(' '), 'අද අපි');
  assert.equal(s2.stripActiveWordText, 'අපි');

  const s3 = getHeroPreviewState(10.05);
  assert.equal(s3.activeWord.text, 'කපාගමු');
});

test('SITE_MEDIA WebP and JPG fallback assets resolve to real files on disk', () => {
  for (const asset of Object.values(SITE_MEDIA)) {
    const webpPath = path.join(process.cwd(), asset.webp.replace(/^\//, ''));
    const jpgPath = path.join(process.cwd(), asset.fallback.replace(/^\//, ''));
    assert.ok(fs.existsSync(webpPath), `Missing WebP asset: ${asset.webp}`);
    assert.ok(fs.existsSync(jpgPath), `Missing fallback JPG asset: ${asset.fallback}`);
    assert.ok(asset.width > 0 && asset.height > 0);
    assert.ok(asset.alt.length > 10);
  }
  assert.equal(getLookDeckMedia(0).id, SITE_MEDIA.heroKitchen.id);
  assert.equal(getLookDeckMedia(4).id, SITE_MEDIA.heroKitchen.id);
});

