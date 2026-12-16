const SINHALA_CHAR_RE = /[\u0D80-\u0DFF]/;
const SINHALA_INDEPENDENT_VOWEL_RE = /[\u0D85-\u0D96]/;
const SINHALA_CONSONANT_RE = /[\u0D9A-\u0DC6]/;
const SINHALA_DEP_VOWEL_RE = /[\u0DCF-\u0DDF\u0DF2\u0DF3]/;
const SINHALA_LEADING_JOIN_RE = /^[\u0D81-\u0D83\u0DCA-\u0DDF\u0DF2\u0DF3\u200D]+/;

const INVISIBLE_GREMLINS_RE = /[\u25CC\u200B\uFEFF\u00AD\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Checks whether raw Sinhala text contains invalid Unicode sequences
 * (dotted circles, stray combining signs, double vowel marks, or broken ZWJ)
 * that render with a dotted circle (◌) or broken ligature.
 */
export function hasBrokenSinhalaUnicode(raw: string): boolean {
  if (!raw) return false;
  if (/[\u25CC\u200B\uFEFF\u00AD]/.test(raw)) return true;
  if (/[\u0D85-\u0D96][\u0DCA-\u0DDF\u0DF2\u0DF3]/.test(raw)) return true;
  if (/[\u0DCA][\u0DCF-\u0DDF\u0DF2\u0DF3]/.test(raw)) return true;
  if (/[\u0DCF-\u0DDF\u0DF2\u0DF3]{2,}/.test(raw)) return true;
  if (/(?:^|\s)[\u0DCA-\u0DDF\u0DF2\u0DF3\u0D82\u0D83]/.test(raw)) return true;
  return false;
}

/**
 * Normalizes Sinhala Unicode text into canonical NFC without dotted circles (◌),
 * broken vowel decompositions, stray zero-width characters, or illegal vowel stacking.
 */
export function normalizeSinhalaText(raw: string): string {
  if (!raw) return '';
  let text = raw.normalize('NFC');

  // 1. Remove literal dotted circles (◌) and non-shaping invisible marks
  text = text.replace(INVISIBLE_GREMLINS_RE, '');

  // 2. Remove ZWNJ inside Sinhala runs (breaks vowel/conjunct shaping on mobile/desktop fonts)
  text = text.replace(/([\u0D80-\u0DFF])\u200C+/g, '$1');
  text = text.replace(/\u200C+([\u0D80-\u0DFF])/g, '$1');

  // 3. Rejoin accidental whitespace before dependent Sinhala signs (e.g. "කොහ ේද" -> "කොහේද")
  text = text.replace(
    /([\u0D80-\u0DFF])[ \t]+([\u0D81-\u0D83\u0DCA-\u0DDF\u0DF2\u0DF3\u200D]+)/g,
    '$1$2'
  );

  // 4. Preserve valid Sinhala ZWJ conjuncts (ක්‍ර, ක්‍ය, touching letters ්+ZWJ+consonant),
  //    but strip stray ZWJ before vowel signs or word boundaries where it triggers dotted circles.
  text = text.replace(/\u200D+(?=[\u0D81-\u0D83\u0DCA-\u0DDF\u0DF2\u0DF3\s.,!?;:'"()[\]-]|$)/g, '');
  text = text.replace(/(?<!\u0DCA)\u200D(?=[\u0D80-\u0DFF])/g, '');

  // 5. Canonicalize decomposed / reordered Sinhala vowel combinations
  text = text
    // ෙ + ා + ් or ො + ් -> ෝ (and reversed order)
    .replace(/\u0DD9\u0DCF\u0DCA/g, '\u0DDD')
    .replace(/\u0DDC\u0DCA/g, '\u0DDD')
    .replace(/\u0DCA\u0DDC/g, '\u0DDD')
    // ෙ + ් or ් + ෙ -> ේ
    .replace(/\u0DD9\u0DCA/g, '\u0DDA')
    .replace(/\u0DCA\u0DD9/g, '\u0DDA')
    // ෙ + ා or ා + ෙ -> ො
    .replace(/\u0DD9\u0DCF/g, '\u0DDC')
    .replace(/\u0DCF\u0DD9/g, '\u0DDC')
    // ෙ + ෙ -> ෛ
    .replace(/\u0DD9\u0DD9/g, '\u0DDB')
    // ෙ + ෟ -> ෞ
    .replace(/\u0DD9\u0DDF/g, '\u0DDE');

  // 6. Collapse illegal halant (්) immediately followed by dependent vowel sign (e.g. "හ්ේද" -> "හේද")
  text = text.replace(/\u0DCA+([\u0DCF-\u0DDF\u0DF2\u0DF3])/g, '$1');

  // 7. Collapse consecutive dependent vowel signs on one base (e.g. "හෙේද" -> "හේද", "හොේද" -> "හේද")
  text = text.replace(/[\u0DCF-\u0DDF\u0DF2\u0DF3]{2,}/g, (cluster) => {
    const chars = Array.from(cluster);
    return chars[chars.length - 1] || '';
  });

  // 8. Repair dependent vowel signs accidentally attached to independent vowels
  //    (e.g. "අා" -> "ආ", "ඔා" -> "ඕ", "ඕාක" -> "ඕක" without dotted circle)
  text = text
    .replace(/\u0D85\u0DCF/g, '\u0D86') // අ + ා -> ආ
    .replace(/\u0D85\u0DD0/g, '\u0D87') // අ + ැ -> ඇ
    .replace(/\u0D85\u0DD1/g, '\u0D88') // අ + ෑ -> ඈ
    .replace(/\u0D91\u0DCA/g, '\u0D92') // එ + ් -> ඒ
    .replace(/\u0D94\u0DCF/g, '\u0D95') // ඔ + ා -> ඕ
    .replace(/\u0D94\u0DDF/g, '\u0D96') // ඔ + ෟ -> ඖ
    .replace(/([\u0D85-\u0D96])[\u0DCA-\u0DDF\u0DF2\u0DF3]+/g, '$1');

  // 9. Remove duplicate consecutive halant (්් -> ්) and duplicate anusvara/visarga (ංං -> ං)
  text = text.replace(/\u0DCA{2,}/g, '\u0DCA');
  text = text.replace(/([\u0D82\u0D83])\1+/g, '$1');

  // 10. Drop orphan Sinhala dependent signs at the start of text or immediately after whitespace/punctuation
  text = text.replace(/(^|[\s"'([{.,!?—–-])[\u0D81-\u0D83\u0DCA-\u0DDF\u0DF2\u0DF3]+/g, '$1');

  return text.normalize('NFC');
}

/**
 * Normalizes an array of timed word tokens so no token starts with an orphan
 * Sinhala dependent vowel sign (merging it into the preceding consonant token
 * instead of rendering a dotted circle).
 */
export function normalizeSinhalaWordTokens<
  T extends { text: string; start?: number; end?: number }
>(words: T[]): T[] {
  if (!Array.isArray(words) || words.length === 0) return [];
  const merged: T[] = [];

  for (const rawWord of words) {
    const rawText = (rawWord.text || '').replace(INVISIBLE_GREMLINS_RE, '').trim();
    if (!rawText) continue;

    if (merged.length > 0 && SINHALA_LEADING_JOIN_RE.test(rawText)) {
      const prev = merged[merged.length - 1];
      if (SINHALA_CHAR_RE.test(prev.text) || SINHALA_CONSONANT_RE.test(prev.text) || SINHALA_INDEPENDENT_VOWEL_RE.test(prev.text)) {
        const combined = normalizeSinhalaText(`${prev.text}${rawText}`);
        const nextEnd =
          typeof rawWord.end === 'number' && typeof prev.end === 'number'
            ? Math.max(prev.end, rawWord.end)
            : rawWord.end ?? prev.end;
        merged[merged.length - 1] = {
          ...prev,
          text: combined,
          ...(nextEnd !== undefined ? { end: nextEnd } : {}),
        };
        continue;
      }
    }

    const cleanText = normalizeSinhalaText(rawText);
    if (!cleanText) continue;
    merged.push({
      ...rawWord,
      text: cleanText,
    });
  }

  return merged;
}

/**
 * Cleans live streaming ASR output by normalizing Sinhala Unicode and removing
 * occasional stray non-Sinhala Indic/Hangul/CJK script hallucinations when
 * Sinhala speech was misdecoded into neighboring Unicode blocks.
 */
export function sanitizeLiveSinhalaTranscript(raw: string): string {
  if (!raw) return '';
  let text = raw
    // Strip stray non-Sinhala Brahmic/Hangul/CJK blocks that Gemini Live sometimes emits on Sinhala phonemes
    .replace(/[\u0900-\u0D7F\u0E00-\u0EFF\uAC00-\uD7AF\u3040-\u30FF\u4E00-\u9FFF]+/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  text = normalizeSinhalaText(text);
  return text.replace(/[ \t]{2,}/g, ' ').trim();
}

