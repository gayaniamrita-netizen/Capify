import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeAudioPcmForWords,
  computeCyanRiseWordFrameState,
  detectCyanRiseEmphasis,
  isCyanRiseStyleActive,
  isWordCyanRiseEmphasized,
} from './cyanRiseEngine';
import type { CaptionLine } from '../types/capify';
import {
  CAPTION_LOOKS,
  DEFAULT_STYLE,
  applyLookToProjectStyle,
} from '../constants/looks';

test('isCyanRiseStyleActive matches only cyan-rise', () => {
  assert.equal(isCyanRiseStyleActive('cyan-rise'), true);
  assert.equal(isCyanRiseStyleActive('lime-star-pop'), false);
  assert.equal(isCyanRiseStyleActive('ocean-lift'), false);
});

test('analyzeAudioPcmForWords detects loud and high-pitch spoken emphasis', () => {
  const sampleRate = 16000;
  const totalSec = 2.0;
  const samples = new Float32Array(sampleRate * totalSec);

  // Word 1 [0.1, 0.5]: calm baseline pitch (~140Hz) and low RMS (0.08)
  for (let i = Math.floor(0.1 * sampleRate); i < Math.floor(0.5 * sampleRate); i++) {
    samples[i] = 0.08 * Math.sin((2 * Math.PI * 140 * i) / sampleRate);
  }
  // Word 2 [0.6, 1.1]: strong vocal stress — loud RMS (0.48) and higher pitch (~250Hz)
  for (let i = Math.floor(0.6 * sampleRate); i < Math.floor(1.1 * sampleRate); i++) {
    samples[i] = 0.48 * Math.sin((2 * Math.PI * 250 * i) / sampleRate);
  }
  // Word 3 [1.2, 1.6]: calm baseline (~140Hz) and low RMS (0.07)
  for (let i = Math.floor(1.2 * sampleRate); i < Math.floor(1.6 * sampleRate); i++) {
    samples[i] = 0.07 * Math.sin((2 * Math.PI * 140 * i) / sampleRate);
  }

  const lines: CaptionLine[] = [
    {
      id: 'l1',
      behindPerson: false,
      muted: false,
      words: [
        { text: 'මට', start: 0.1, end: 0.5 },
        { text: 'විතරක්මයි', start: 0.6, end: 1.1 },
        { text: 'තියෙන්නේ', start: 1.2, end: 1.6 },
      ],
    },
  ];

  const analyzed = analyzeAudioPcmForWords(samples, sampleRate, lines);
  const w0 = analyzed[0].words[0];
  const w1 = analyzed[0].words[1];
  const w2 = analyzed[0].words[2];

  assert.ok((w1.emphasisScore ?? 0) > (w0.emphasisScore ?? 0) + 0.3);
  assert.ok((w1.emphasisScore ?? 0) > (w2.emphasisScore ?? 0) + 0.3);
  assert.ok((w1.voicePitchHz ?? 0) > 210);
  assert.ok((w1.voiceEnergyDb ?? -90) > (w0.voiceEnergyDb ?? -90));

  const detected = detectCyanRiseEmphasis(analyzed, 'balanced');
  assert.equal(detected[0].words[0].emphasized, false);
  assert.equal(detected[0].words[1].emphasized, true);
  assert.equal(detected[0].words[2].emphasized, false);
});

test('detectCyanRiseEmphasis highlights only key stressed words and preserves manual toggles', () => {
  const lines: CaptionLine[] = [
    {
      id: 'l1',
      behindPerson: false,
      muted: false,
      words: [
        { text: 'අද', start: 0.2, end: 0.5 },
        { text: 'අපි', start: 0.5, end: 0.8 },
        { text: 'අලුත්', start: 0.8, end: 1.2 },
        { text: 'recipe', start: 1.2, end: 1.7 },
        { text: 'එකක්', start: 1.7, end: 2.0 },
        { text: 'හදමු.', start: 2.0, end: 2.5 },
      ],
    },
    {
      id: 'l2',
      behindPerson: false,
      muted: false,
      words: [
        { text: 'මේ', start: 2.6, end: 2.9, isBigWord: true, emphasized: true, emphasisSource: 'manual' },
        { text: 'නියමයි!', start: 2.9, end: 3.4 },
      ],
    },
  ];

  const out = detectCyanRiseEmphasis(lines, 'balanced');
  const highlightedInL1 = out[0].words.filter((w) => w.emphasized);
  assert.ok(highlightedInL1.length <= 1, 'Never highlights entire sentence');
  assert.equal(out[1].words[0].emphasized, true, 'Manual toggle is preserved');
  assert.equal(
    isWordCyanRiseEmphasized(out[1].words[0], 0, out[1].words),
    true
  );
});

test('computeCyanRiseWordFrameState keeps normal words stable and smoothly animates emphasized words', () => {
  const word = { text: 'විතරක්මයි', start: 1.0, end: 1.8 };

  // Normal word remains white and completely stable
  const normalState = computeCyanRiseWordFrameState(word, false, 1.15, {}, 540);
  assert.equal(normalState.isEmphasized, false);
  assert.equal(normalState.scale, 1);
  assert.equal(normalState.offsetY, 0);
  assert.equal(normalState.colorMix, 0);

  // Emphasized word before start waits cleanly in white at 1.0x
  const beforeStart = computeCyanRiseWordFrameState(word, true, 0.85, {}, 540);
  assert.equal(beforeStart.hasActivated, false);
  assert.equal(beforeStart.colorMix, 0);
  assert.equal(beforeStart.scale, 1);

  // Emphasized word right at t = 1.0s starts slightly smaller and lower (rising into position)
  const atStart = computeCyanRiseWordFrameState(word, true, 1.0, {
    cyanRiseScalePercent: 122,
    cyanRiseOffsetPx: 18,
    cyanRiseDurationMs: 360,
  }, 540);
  assert.equal(atStart.hasActivated, true);
  assert.ok(atStart.scale < 1.22, 'Starts smaller than final ~122% target');
  assert.ok(atStart.offsetY > 10, 'Starts below settled baseline to rise upward');

  // Midway through rise
  const mid = computeCyanRiseWordFrameState(word, true, 1.15, {
    cyanRiseScalePercent: 122,
    cyanRiseOffsetPx: 18,
    cyanRiseDurationMs: 360,
  }, 540);
  assert.ok(mid.offsetY < atStart.offsetY);
  assert.ok(mid.colorMix > 0.5);
  assert.ok(mid.glowAlpha > 0);

  // Settled at final position (~122% electric cyan + glow)
  const settled = computeCyanRiseWordFrameState(word, true, 1.5, {
    cyanRiseScalePercent: 122,
    cyanRiseOffsetPx: 18,
    cyanRiseDurationMs: 360,
  }, 540);
  assert.equal(settled.isAnimating, false);
  assert.equal(settled.offsetY, 0);
  assert.equal(settled.colorMix, 1);
  assert.ok(Math.abs(settled.scale - 1.22) < 0.02);
  assert.equal(settled.fontWeight, 900);
});

test('applyLookToProjectStyle switches cleanly between cyan-rise and other looks without bigWordColor bleed', () => {
  const cyanLook = CAPTION_LOOKS.find((l) => l.id === 'cyan-rise');
  const limeLook = CAPTION_LOOKS.find((l) => l.id === 'lime-star-pop');
  assert.ok(cyanLook);
  assert.ok(limeLook);

  const cyanStyle = applyLookToProjectStyle(cyanLook, DEFAULT_STYLE);
  assert.equal(cyanStyle.bigWordColor, '#00d4ff');
  assert.equal(cyanStyle.activeColor, '#00d4ff');

  const limeStyle = applyLookToProjectStyle(limeLook, cyanStyle);
  assert.equal(limeStyle.bigWordColor, '#c8f53b');
  assert.equal(limeStyle.activeColor, '#c8f53b');
  assert.equal(limeStyle.textColor, '#ffffff');
});
