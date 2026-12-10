import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCaptionStyleToProjectStyle,
  applyTextCasing,
  buildDefaultStyleSchema,
  buildSampleStyleJson,
  captionStyleSchemaToLook,
  captionStyleToCss,
  parseUploadedStyleJson,
  projectStyleToCaptionStyleSchema,
} from './captionStyleSchema';

describe('captionStyleSchema', () => {
  it('round-trips buildSampleStyleJson cleanly via parseUploadedStyleJson', () => {
    const sampleJson = buildSampleStyleJson();
    const res = parseUploadedStyleJson(sampleJson);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.schemas.length, 2);
    assert.equal(res.schemas[0].name, 'Colombo Neon Pop');
    assert.equal(res.schemas[1].name, 'Sinhala Royal Pill');
    assert.equal(res.looks[0].isCustom, true);
    assert.equal(res.looks[1].pill, true);
  });

  it('parses a single style preset object and preserves typography, colors, layout, and animation', () => {
    const single = JSON.stringify({
      name: 'Kandy Gold Burst',
      textCase: 'uppercase',
      typography: {
        fontFamily: 'Noto Sans Sinhala',
        latinFontFamily: 'Poppins',
        fontWeight: 900,
        fontSize: 40,
        lineHeight: 1.45,
        letterSpacing: 1.5,
      },
      colors: {
        text: '#f8fafc',
        active: '#facc15',
        emphasis: '#38bdf8',
        glow: '#facc15',
        outline: '#111111',
        outlineWidth: 5,
        shadow: { x: 2, y: 4, blur: 14, color: '#000000', opacity: 92 },
        backgroundPill: {
          enabled: true,
          color: '#1e1b4b',
          paddingX: 14,
          paddingY: 8,
          borderRadius: 16,
          opacity: 90,
        },
      },
      layout: {
        positionX: 52,
        positionY: 76,
        maxWidthPercent: 80,
        wordsPerChunk: 2,
        rotateDeg: -2,
        opacity: 95,
      },
      animation: {
        type: 'fade-up',
        activeWordScale: 1.15,
      },
    });

    const parsed = parseUploadedStyleJson(single);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const schema = parsed.schemas[0];
    assert.equal(schema.name, 'Kandy Gold Burst');
    assert.equal(schema.textCase, 'uppercase');
    assert.equal(schema.typography.latinFontFamily, 'Poppins');
    assert.equal(schema.typography.fontWeight, 900);
    assert.equal(schema.colors.backgroundPill?.paddingX, 14);
    assert.equal(schema.layout.wordsPerChunk, 2);
    assert.equal(schema.animation.type, 'fade-up');

    const projectStyle = applyCaptionStyleToProjectStyle(schema);
    assert.equal(projectStyle.textCase, 'uppercase');
    assert.equal(projectStyle.latinFontFamily, 'Poppins');
    assert.equal(projectStyle.numericFontWeight, 900);
    assert.equal(projectStyle.wordsAppear, 'two');
    assert.equal(projectStyle.bgPaddingX, 14);
    assert.equal(projectStyle.maxWidthPercent, 80);
    assert.equal(projectStyle.activeWordScale, 1.15);

    const roundTripped = projectStyleToCaptionStyleSchema(projectStyle, {
      name: schema.name,
    });
    assert.equal(roundTripped.typography.latinFontFamily, 'Poppins');
    assert.equal(roundTripped.colors.backgroundPill?.paddingX, 14);
    assert.equal(roundTripped.layout.wordsPerChunk, 2);
  });

  it('parses multi-style array JSON', () => {
    const arrJson = JSON.stringify({
      styles: [
        {
          name: 'Minimal Inter',
          typography: { fontFamily: 'Inter', fontSize: 30, fontWeight: 700 },
          colors: { text: '#ffffff', active: '#c8f53b' },
        },
      ],
    });
    const parsed = parseUploadedStyleJson(arrJson);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.schemas.length, 1);
    assert.equal(parsed.schemas[0].typography.fontFamily, 'Inter');
  });

  it('returns clear validation errors for malformed JSON or missing required keys', () => {
    const badSyntax = parseUploadedStyleJson('{ broken json');
    assert.equal(badSyntax.ok, false);
    if (!badSyntax.ok) assert.match(badSyntax.error, /Invalid JSON syntax/);

    const empty = parseUploadedStyleJson('   ');
    assert.equal(empty.ok, false);

    const noName = parseUploadedStyleJson(JSON.stringify({ colors: { text: '#fff' } }));
    assert.equal(noName.ok, false);
    if (!noName.ok) assert.match(noName.error, /name/i);

    const noProps = parseUploadedStyleJson(JSON.stringify({ name: 'Empty Preset' }));
    assert.equal(noProps.ok, false);
    if (!noProps.ok) assert.match(noProps.error, /missing style properties/i);

    const emptyStyles = parseUploadedStyleJson(JSON.stringify({ styles: {} }));
    assert.equal(emptyStyles.ok, false);
  });

  it('transforms Latin text casing safely without corrupting Sinhala Unicode text', () => {
    assert.equal(applyTextCasing('hello world', 'uppercase'), 'HELLO WORLD');
    assert.equal(applyTextCasing('අද recipe එකක්', 'uppercase'), 'අද RECIPE එකක්');
    assert.equal(applyTextCasing('අද recipe එකක්', 'capitalize'), 'අද Recipe එකක්');
    assert.equal(applyTextCasing('TEST', 'lowercase'), 'test');
  });

  it('produces consistent CSS properties and preserves zero letter spacing on Sinhala text', () => {
    const schema = buildDefaultStyleSchema('CSS Check');
    schema.typography.letterSpacing = 4;
    schema.colors.backgroundPill = {
      enabled: true,
      color: '#7c3aed',
      paddingX: 12,
      paddingY: 6,
      borderRadius: 10,
      opacity: 80,
    };
    const sinhalaCss = captionStyleToCss(schema, {
      wordText: 'ආයුබෝවන්',
      isActive: true,
      scale: 1,
    });
    assert.equal(sinhalaCss.letterSpacing, '0px');
    assert.match(String(sinhalaCss.backgroundColor), /rgba\(124, 58, 237, 0\.80\)/);

    const englishCss = captionStyleToCss(schema, {
      wordText: 'recipe',
      isActive: false,
      scale: 1,
    });
    assert.equal(englishCss.letterSpacing, '4px');

    const look = captionStyleSchemaToLook(schema);
    assert.equal(look.pill, true);
    assert.equal(look.isCustom, true);
  });
});
