/**
 * Downsamples Float32 PCM audio from any device sample rate (e.g., 44.1kHz or 48kHz
 * on mobile Safari / Android Chrome / Desktop) to 16kHz 16-bit signed PCM.
 */
export function downsampleTo16kPCM(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): Int16Array {
  if (input.length === 0) return new Int16Array(0);
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const result = new Int16Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const idx0 = Math.floor(srcIndex);
    const idx1 = Math.min(idx0 + 1, input.length - 1);
    const frac = srcIndex - idx0;
    const interpolated = input[idx0] * (1 - frac) + input[idx1] * frac;
    const clamped = Math.max(-1, Math.min(1, interpolated));
    result[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return result;
}

export function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function computeRmsLevel(samples: Float32Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sum / samples.length) * 3.2);
}

/**
 * Encodes 16-bit mono PCM samples into a standard 44-byte RIFF/WAVE ArrayBuffer.
 */
export function encodeWav16k(pcm: Int16Array, sampleRate = 16000): ArrayBuffer {
  const dataBytes = pcm.byteLength;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  new Int16Array(buffer, 44).set(pcm);
  return buffer;
}

export function resampleFloat32(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): Float32Array {
  if (!input.length || inputSampleRate === targetSampleRate) return input;
  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const idx0 = Math.floor(srcIndex);
    const idx1 = Math.min(idx0 + 1, input.length - 1);
    const frac = srcIndex - idx0;
    out[i] = input[idx0] * (1 - frac) + input[idx1] * frac;
  }
  return out;
}

/**
 * Extracts and downsamples the audio track from any browser-supported video or
 * audio File into a lightweight 16kHz mono WAV buffer (~1.9 MB/minute) plus Float32 PCM.
 * Returns null if browser decoding is unavailable for the codec.
 */
export async function extractCompactWavFromArrayBuffer(
  rawBuffer: ArrayBuffer
): Promise<{
  buffer: ArrayBuffer;
  mimeType: string;
  durationSec: number;
  mono16k: Float32Array;
  sampleRate: number;
} | null> {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(rawBuffer.slice(0));
    const channels = audioBuffer.numberOfChannels;
    const len = audioBuffer.length;
    if (!len || !channels) return null;

    const mono = new Float32Array(len);
    if (channels === 1) {
      mono.set(audioBuffer.getChannelData(0));
    } else {
      for (let ch = 0; ch < channels; ch++) {
        const chData = audioBuffer.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          mono[i] += chData[i] / channels;
        }
      }
    }

    const mono16k = resampleFloat32(mono, audioBuffer.sampleRate, 16000);
    const wavSampleRate =
      audioBuffer.sampleRate >= 24000 && mono.length / audioBuffer.sampleRate <= 400
        ? 24000
        : 16000;
    const pcmForUpload = downsampleTo16kPCM(mono, audioBuffer.sampleRate, wavSampleRate);
    let wavBuffer = encodeWav16k(pcmForUpload, wavSampleRate);
    if (wavBuffer.byteLength > 20 * 1024 * 1024 && wavSampleRate !== 16000) {
      wavBuffer = encodeWav16k(
        downsampleTo16kPCM(mono, audioBuffer.sampleRate, 16000),
        16000
      );
    }
    return {
      buffer: wavBuffer,
      mimeType: 'audio/wav',
      durationSec: Number.isFinite(audioBuffer.duration) ? audioBuffer.duration : 0,
      mono16k,
      sampleRate: 16000,
    };
  } catch {
    return null;
  } finally {
    if (ctx) {
      try {
        await ctx.close();
      } catch {
        // ignore close error
      }
    }
  }
}

export async function extractCompactWavFromFile(
  file: File
): Promise<{
  buffer: ArrayBuffer;
  mimeType: string;
  durationSec: number;
  mono16k: Float32Array;
  sampleRate: number;
} | null> {
  try {
    const rawBuffer = await file.arrayBuffer();
    return await extractCompactWavFromArrayBuffer(rawBuffer);
  } catch {
    return null;
  }
}

export async function extractMonoPcmFromUrl(
  mediaUrl: string
): Promise<{ samples: Float32Array; sampleRate: number } | null> {
  if (!mediaUrl || typeof fetch === 'undefined') return null;
  try {
    const resp = await fetch(mediaUrl);
    if (!resp.ok) return null;
    const rawBuffer = await resp.arrayBuffer();
    const extracted = await extractCompactWavFromArrayBuffer(rawBuffer);
    if (!extracted) return null;
    return { samples: extracted.mono16k, sampleRate: extracted.sampleRate };
  } catch {
    return null;
  }
}

