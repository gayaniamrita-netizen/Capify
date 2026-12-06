import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasBrokenSinhalaUnicode,
  normalizeSinhalaText,
  normalizeSinhalaWordTokens,
} from '../../shared/sinhalaNormalizer';

test('normalizeSinhalaText eliminates dotted circles from broken Sinhala vowel sequences', () => {
  // Independent vowel + dependent vowel sign (e.g. "ඕාක." -> "ඕක.")
  assert.equal(normalizeSinhalaText('ඕ\u0DCFක.'), 'ඕක.');
  assert.equal(normalizeSinhalaText('ඕ\u25CC\u0DCFක.'), 'ඕක.');

  // Halant followed by vowel sign (e.g. "කොහ්ේද" -> "කොහේද")
  assert.equal(normalizeSinhalaText('කොහ\u0DCA\u0DDAද'), 'කොහේද');

  // Double/conflicting vowel signs (e.g. "කොහෙේද" -> "කොහේද")
  assert.equal(normalizeSinhalaText('කොහ\u0DD9\u0DDAද'), 'කොහේද');

  // Space splitting consonant and vowel sign ("කොහ ේද" -> "කොහේද")
  assert.equal(normalizeSinhalaText('කොහ \u0DDAද'), 'කොහේද');

  // Decomposed kombuwa pairs
  assert.equal(normalizeSinhalaText('ගිය\u0DD9\u0DCA'), 'ගියේ');
  assert.equal(normalizeSinhalaText('ක\u0DD9\u0DCFහ\u0DD9\u0DCFමද'), 'කොහොමද');
  assert.equal(normalizeSinhalaText('බ\u0DD9\u0DCFහ\u0DD9\u0DCF\u0DCAම'), 'බොහෝම');
});

test('normalizeSinhalaText preserves valid Sinhala conjuncts (Rakaransaya & Yansaya)', () => {
  assert.equal(normalizeSinhalaText('ශ්‍රී'), 'ශ්‍රී');
  assert.equal(normalizeSinhalaText('ක්‍රමය'), 'ක්‍රමය');
  assert.equal(normalizeSinhalaText('සත්‍ය'), 'සත්‍ය');
  assert.equal(normalizeSinhalaText('ඒත් ගියේ කොහේද කියලා'), 'ඒත් ගියේ කොහේද කියලා');
});

test('normalizeSinhalaWordTokens merges orphan leading Sinhala vowel tokens onto preceding word', () => {
  const words = [
    { text: 'ඒත්', start: 1.0, end: 1.4 },
    { text: 'ගියේ', start: 1.4, end: 1.8 },
    { text: 'කොහ', start: 1.8, end: 2.0 },
    { text: 'ේද', start: 2.0, end: 2.3 },
    { text: 'කියලා', start: 2.3, end: 2.8 },
  ];
  const out = normalizeSinhalaWordTokens(words);
  assert.equal(out.length, 4);
  assert.equal(out[2].text, 'කොහේද');
  assert.equal(out[2].start, 1.8);
  assert.equal(out[2].end, 2.3);
});

test('hasBrokenSinhalaUnicode detects malformed sequences before repair', () => {
  assert.equal(hasBrokenSinhalaUnicode('ඕ\u0DCFක.'), true);
  assert.equal(hasBrokenSinhalaUnicode('කොහ\u0DCA\u0DDAද'), true);
  assert.equal(hasBrokenSinhalaUnicode('කොහේද'), false);
});
