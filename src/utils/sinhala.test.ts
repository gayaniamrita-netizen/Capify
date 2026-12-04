import test from 'node:test';
import assert from 'node:assert/strict';
import {
  transliterateSinglish,
  toFMAbhaya,
  parseScriptOrSubtitles,
  formatSRTTime,
  formatVTTTime,
  buildSubtitleFile,
} from './sinhala';

test('transliterateSinglish maps common Singlish dictionary words and phonetic tokens', () => {
  const niyamai = transliterateSinglish('niyamai');
  assert.equal(niyamai[0], 'නියමයි');

  const ayubowan = transliterateSinglish('ayubowan');
  assert.equal(ayubowan[0], 'ආයුබෝවන්');

  const custom = transliterateSinglish('katha');
  assert.ok(custom[0].includes('ක'), `Expected Sinhala 'ක' in ${custom[0]}`);
});

test('toFMAbhaya converts Unicode Sinhala with kombuwa reordering', () => {
  assert.equal(toFMAbhaya('ක'), 'l');
  assert.equal(toFMAbhaya('කෙ'), 'fl');
  assert.equal(toFMAbhaya('කේ'), 'fla');
  assert.equal(toFMAbhaya('කො'), 'fld');
  assert.equal(toFMAbhaya('කෝ'), 'flda');
});

test('parseScriptOrSubtitles parses plain text, SRT, and VTT into word-timed lines', () => {
  const plainLines = parseScriptOrSubtitles('ආයුබෝවන් ඔයාලට අද අපි හදමු', 3, 0.4);
  assert.equal(plainLines.length, 2);
  assert.equal(plainLines[0].words.length, 3);
  assert.equal(plainLines[1].words.length, 2);
  assert.ok(plainLines[0].words[0].end > plainLines[0].words[0].start);

  const srt = `1\n00:00:01,000 --> 00:00:03,000\nආයුබෝවන් ඔයාලට\n\n2\n00:00:03,500 --> 00:00:05,500\nඅද අලුත් video`;
  const srtLines = parseScriptOrSubtitles(srt);
  assert.equal(srtLines.length, 2);
  assert.equal(srtLines[0].words[0].text, 'ආයුබෝවන්');
  assert.equal(srtLines[0].words[0].start, 1);
  assert.equal(srtLines[0].words[1].end, 3);

  const vtt = `WEBVTT\n\n00:00:00.500 --> 00:00:02.000\nනියමයි මචන්`;
  const vttLines = parseScriptOrSubtitles(vtt);
  assert.equal(vttLines.length, 1);
  assert.equal(vttLines[0].words[0].text, 'නියමයි');
});

test('formatSRTTime, formatVTTTime, and buildSubtitleFile produce valid subtitle formats', () => {
  assert.equal(formatSRTTime(65.25), '00:01:05,250');
  assert.equal(formatVTTTime(65.25), '00:01:05.250');

  const lines = parseScriptOrSubtitles('අද අපි හදමු', 3, 0.4);
  const srtOut = buildSubtitleFile(lines, 'srt', 0);
  assert.ok(srtOut.includes('-->'));
  assert.ok(srtOut.includes('අද අපි හදමු'));

  const vttOut = buildSubtitleFile(lines, 'vtt', 0);
  assert.ok(vttOut.startsWith('WEBVTT'));

  const txtOut = buildSubtitleFile(lines, 'txt', 0);
  assert.equal(txtOut, 'අද අපි හදමු');
});
