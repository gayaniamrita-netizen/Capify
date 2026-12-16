import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SAMPLE_PROJECT_NAME,
  LEADERBOARD_DATA,
  createDefaultProject,
} from '../constants/looks';
import {
  estimateSpokenWordWeight,
  repairAndSplitParsedSegments,
} from '../../shared/timingNormalize';
import {
  alignCaptionLinesToAudioPcm,
  extractRmsEnvelope,
  retimeCaptionLinesByWeight,
} from './captionTiming';
import {
  findActiveCaptionLineIndex,
  resolveActiveWordIndexInLine,
} from './captions';
import { parseScriptOrSubtitles } from './sinhala';
import type { CaptionLine } from '../types/capify';

test('Gameza demo sample name and handle are removed across defaults and leaderboard', () => {
  assert.equal(DEFAULT_SAMPLE_PROJECT_NAME, 'Sinhala Recipe Sample');
  const proj = createDefaultProject();
  assert.equal(proj.name, 'Sinhala Recipe Sample');
  assert.equal(JSON.stringify(LEADERBOARD_DATA).toLowerCase().includes('gameza'), false);
});

test('estimateSpokenWordWeight reflects Sinhala akshara syllables, hal-kirima, and punctuation holds', () => {
  const shortHalWord = estimateSpokenWordWeight('රත්'); // 1 consonant + 1 hal consonant
  const multiSyllable = estimateSpokenWordWeight('කොහොමද'); // 4 syllables
  const plainWord = estimateSpokenWordWeight('හදමු');
  const sentenceEndWord = estimateSpokenWordWeight('හදමු.');

  assert.ok(
    multiSyllable > shortHalWord,
    `Expected multi-syllable (${multiSyllable}) > hal-kirima word (${shortHalWord})`
  );
  assert.ok(
    sentenceEndWord > plainWord,
    `Expected trailing sentence punctuation (${sentenceEndWord}) > plain (${plainWord})`
  );
});

test('findActiveCaptionLineIndex and resolveActiveWordIndexInLine enforce clean single-item handoffs', () => {
  const tightLines: CaptionLine[] = [
    {
      id: 'l1',
      behindPerson: false,
      muted: false,
      words: [
        { text: 'අද', start: 0.2, end: 0.6 },
        { text: 'අපි', start: 0.6, end: 1.0 },
      ],
    },
    {
      id: 'l2',
      behindPerson: false,
      muted: false,
      words: [
        { text: 'හදමු', start: 1.05, end: 1.6 },
      ],
    },
    {
      id: 'l3',
      behindPerson: false,
      muted: false,
      words: [
        { text: 'රසට', start: 2.2, end: 2.8 },
      ],
    },
  ];

  // Tight consecutive line transition (1.05s = l1.end + 0.05s): l2 must take over immediately at 1.05s
  assert.equal(findActiveCaptionLineIndex(tightLines, 1.02), 0);
  assert.equal(findActiveCaptionLineIndex(tightLines, 1.05), 1);

  // Inter-line gap > 0.3s (between 1.6s + 0.15s tail and 2.2s): should return -1 at 1.95s
  assert.equal(findActiveCaptionLineIndex(tightLines, 1.95), -1);
  assert.equal(findActiveCaptionLineIndex(tightLines, 2.25), 2);

  // Exact word boundary w0.end === w1.start lights ONLY word 1
  assert.equal(resolveActiveWordIndexInLine(tightLines[0].words, 0.59), 0);
  assert.equal(resolveActiveWordIndexInLine(tightLines[0].words, 0.6), 1);

  // Intra-line tiny micro-gap (0.08s <= 0.18s) holds previous word smoothly without blanking
  const gapWords = [
    { text: 'එක', start: 0.2, end: 0.6 },
    { text: 'දෙක', start: 0.68, end: 1.1 },
  ];
  assert.equal(resolveActiveWordIndexInLine(gapWords, 0.64), 0);
  assert.equal(resolveActiveWordIndexInLine(gapWords, 0.68), 1);

  // Large intra-line gap > 0.18s returns -1 during silence
  const wideGapWords = [
    { text: 'එක', start: 0.2, end: 0.6 },
    { text: 'දෙක', start: 1.1, end: 1.5 },
  ];
  assert.equal(resolveActiveWordIndexInLine(wideGapWords, 0.85), -1);
});

test('repairAndSplitParsedSegments clamps bounds, repairs overlaps, and splits on pauses and sentence endings', () => {
  const raw = [
    {
      startSec: 0.1,
      endSec: 4.5,
      text: 'ආයුබෝවන්. අද අපි හදමු රස කෑමක්',
      words: [
        { text: 'ආයුබෝවන්.', start: 0.1, end: 0.7 },
        // Overlap + sentence ending before this word
        { text: 'අද', start: 0.65, end: 1.0 },
        { text: 'අපි', start: 1.0, end: 1.3 },
        // Long breath pause >= 0.40s
        { text: 'හදමු', start: 1.85, end: 2.3 },
        { text: 'රස', start: 2.3, end: 2.6 },
        { text: 'කෑමක්', start: 2.6, end: 3.9 },
      ],
    },
  ];

  const repaired = repairAndSplitParsedSegments(raw, 3.2, 4, 0.4);
  assert.equal(repaired.length, 3);
  assert.equal(repaired[0].text, 'ආයුබෝවන්.');
  assert.equal(repaired[1].text, 'අද අපි');
  assert.equal(repaired[2].text, 'හදමු රස කෑමක්');

  // Monotonic across split chunks and clamped strictly to totalDurationSec (3.2)
  let prevEnd = 0;
  for (const seg of repaired) {
    assert.ok(seg.startSec >= prevEnd);
    assert.ok(seg.endSec <= 3.2);
    for (const w of seg.words ?? []) {
      assert.ok((w.start ?? 0) >= prevEnd);
      assert.ok((w.end ?? 0) <= 3.2);
      prevEnd = w.end ?? prevEnd;
    }
  }
});

test('alignCaptionLinesToAudioPcm snaps lines onto synthetic speech bursts and distributes energy monotonically', () => {
  const sampleRate = 16000;
  const totalSec = 4.0;
  const samples = new Float32Array(sampleRate * totalSec);

  const addTone = (startSec: number, endSec: number, amp: number) => {
    const s = Math.floor(startSec * sampleRate);
    const e = Math.min(samples.length, Math.floor(endSec * sampleRate));
    for (let i = s; i < e; i++) {
      samples[i] = Math.sin((i / sampleRate) * 2 * Math.PI * 220) * amp;
    }
  };

  // Word 1 burst: [0.45s -> 0.90s], Word 2 burst (stronger/longer): [1.00s -> 1.85s]
  addTone(0.45, 0.9, 0.28);
  addTone(1.0, 1.85, 0.42);
  // Line 2 burst: [2.40s -> 3.30s]
  addTone(2.4, 3.3, 0.35);

  const env = extractRmsEnvelope(samples, sampleRate, 10);
  assert.ok(env);
  assert.ok(env.peakSpeech > 0.15);

  // Deliberately give noisy AI start/end bounds with dead air padding around the actual voice bursts
  const roughLines: CaptionLine[] = [
    {
      id: 'l1',
      behindPerson: false,
      muted: false,
      words: [
        { text: 'අද', start: 0.15, end: 1.05 },
        { text: 'කොහොමද', start: 1.05, end: 2.05 },
      ],
    },
    {
      id: 'l2',
      behindPerson: false,
      muted: false,
      words: [
        { text: 'නියමයි', start: 2.2, end: 3.5 },
      ],
    },
  ];

  const aligned = alignCaptionLinesToAudioPcm(roughLines, samples, sampleRate, totalSec);
  assert.equal(aligned.length, 2);

  // Line 1 start should trim leading silence closer to ~0.41s (with 40ms pre-roll)
  assert.ok(
    aligned[0].words[0].start >= 0.32 && aligned[0].words[0].start <= 0.55,
    `Expected l1 start snapped near 0.45s, got ${aligned[0].words[0].start}`
  );
  // Second longer word should get more time than the short first word
  const w1Dur = aligned[0].words[0].end - aligned[0].words[0].start;
  const w2Dur = aligned[0].words[1].end - aligned[0].words[1].start;
  assert.ok(w2Dur > w1Dur, `Expected w2 (${w2Dur}) > w1 (${w1Dur})`);

  // Line 2 should snap closer to [2.40, 3.30] and remain strictly after Line 1
  assert.ok(aligned[1].words[0].start >= aligned[0].words[1].end);
  assert.ok(aligned[1].words[0].start >= 2.28 && aligned[1].words[0].start <= 2.48);

  const retimed = retimeCaptionLinesByWeight(roughLines, totalSec);
  assert.ok(retimed[0].words[1].end <= retimed[1].words[0].start);
});

test('parseScriptOrSubtitles weighs SRT cues proportionally and preserves newlines/pauses in plain scripts', () => {
  const srt = `1
00:00:01,000 --> 00:00:03,000
අද කොහොමද`;
  const srtLines = parseScriptOrSubtitles(srt);
  assert.equal(srtLines.length, 1);
  assert.equal(srtLines[0].words.length, 2);
  const shortDur = srtLines[0].words[0].end - srtLines[0].words[0].start;
  const longDur = srtLines[0].words[1].end - srtLines[0].words[1].start;
  assert.ok(longDur > shortDur, `Expected 'කොහොමද' (${longDur}) > 'අද' (${shortDur})`);

  const script = `ආයුබෝවන් ඔයාලට.\nඅද අපි හදමු`;
  const scriptLines = parseScriptOrSubtitles(script, 4, 0.42);
  assert.equal(scriptLines.length, 2);
  const pauseGap = scriptLines[1].words[0].start - scriptLines[0].words[scriptLines[0].words.length - 1].end;
  assert.ok(pauseGap >= 0.3, `Expected sentence pause gap >= 0.3s, got ${pauseGap}`);
});

test('alignCaptionLinesToAudioPcm compensates systematic +0.45s slow AI lag and snaps word valleys accurately', () => {
  const sampleRate = 16000;
  const totalSec = 5.0;
  const samples = new Float32Array(sampleRate * totalSec);

  const addSpeech = (startSec: number, endSec: number, amp: number, freq = 240) => {
    const s = Math.floor(startSec * sampleRate);
    const e = Math.min(samples.length, Math.floor(endSec * sampleRate));
    for (let i = s; i < e; i++) {
      samples[i] =
        Math.sin((i / sampleRate) * 2 * Math.PI * freq) * amp +
        Math.sin((i / sampleRate) * 2 * Math.PI * (freq * 3.1)) * (amp * 0.25);
    }
  };

  // True spoken bursts:
  // Phrase 1: word 1 fast [0.50 -> 0.72], subtle dip, word 2 long [0.80 -> 1.65]
  addSpeech(0.5, 0.72, 0.28);
  addSpeech(0.8, 1.65, 0.44, 310);
  // Phrase 2: [2.30 -> 3.10]
  addSpeech(2.3, 3.1, 0.36);

  // Simulate AI returning timestamps consistently +0.45s LATE (slower than voice!)
  const laggedLines: CaptionLine[] = [
    {
      id: 'lag1',
      behindPerson: false,
      muted: false,
      words: [
        { text: 'අද', start: 0.95, end: 1.55 },
        { text: 'කොහොමද', start: 1.55, end: 2.15 },
      ],
    },
    {
      id: 'lag2',
      behindPerson: false,
      muted: false,
      words: [
        { text: 'නියමයි', start: 2.75, end: 3.55 },
      ],
    },
  ];

  const synced = alignCaptionLinesToAudioPcm(laggedLines, samples, sampleRate, totalSec);
  assert.equal(synced.length, 2);

  // Should detect -0.45s global lag and pull Phrase 1 right onto 0.50s (within +/-60ms)
  assert.ok(
    Math.abs(synced[0].words[0].start - 0.5) <= 0.06,
    `Expected lag-corrected l1 start near 0.50s, got ${synced[0].words[0].start}`
  );
  // Phrase 1 word boundary should snap near the acoustic valley/onset (~0.72s-0.84s), NOT delayed past 1.0s
  assert.ok(
    synced[0].words[1].start >= 0.68 && synced[0].words[1].start <= 0.88,
    `Expected word 2 onset near ~0.78s, got ${synced[0].words[1].start}`
  );
  // Phrase 1 end should tighten to actual speech offset (~1.65s-1.68s) instead of dragging to 2.15s
  assert.ok(
    synced[0].words[1].end <= 1.72,
    `Expected l1 end trimmed near 1.65s, got ${synced[0].words[1].end}`
  );
  // Phrase 2 should lock onto [2.30, 3.10] without lag
  assert.ok(
    Math.abs(synced[1].words[0].start - 2.3) <= 0.06,
    `Expected lag-corrected l2 start near 2.30s, got ${synced[1].words[0].start}`
  );
});

