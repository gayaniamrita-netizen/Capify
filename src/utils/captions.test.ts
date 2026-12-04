import test from 'node:test';
import assert from 'node:assert/strict';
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

