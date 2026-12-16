import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeSyncedVideoTime,
  downsampleWaveformBars,
  isAudioMimeOrName,
  isVideoMimeOrName,
  resolveStoredMediaSlots,
} from './mediaSlots.ts';

test('isAudioMimeOrName and isVideoMimeOrName classify MIME types and file extensions accurately', () => {
  assert.equal(isAudioMimeOrName('audio/mpeg', 'voice.mp3'), true);
  assert.equal(isAudioMimeOrName('audio/wav', 'clip'), true);
  assert.equal(isAudioMimeOrName('', 'recording.m4a'), true);
  assert.equal(isAudioMimeOrName('video/mp4', 'video.mp4'), false);

  assert.equal(isVideoMimeOrName('video/mp4', 'clip.mp4'), true);
  assert.equal(isVideoMimeOrName('', 'broll.mov'), true);
  assert.equal(isVideoMimeOrName('audio/mpeg', 'song.mp3'), false);
});

test('resolveStoredMediaSlots handles legacy single-blob records and dual-track records', () => {
  const empty = resolveStoredMediaSlots(null);
  assert.equal(empty.mode, 'none');
  assert.equal(empty.video, null);
  assert.equal(empty.audio, null);
  assert.equal(empty.durationSec, 0);

  const legacyAudio = resolveStoredMediaSlots({
    blob: new Blob(['abc'], { type: 'audio/wav' }),
    fileName: 'voice.wav',
    mimeType: 'audio/wav',
    durationSec: 22.4,
  });
  assert.equal(legacyAudio.mode, 'audio-only');
  assert.equal(legacyAudio.video, null);
  assert.equal(legacyAudio.audio?.fileName, 'voice.wav');
  assert.equal(legacyAudio.durationSec, 22.4);

  const legacyVideo = resolveStoredMediaSlots({
    blob: new Blob(['vid'], { type: 'video/mp4' }),
    fileName: 'clip.mp4',
    mimeType: 'video/mp4',
    durationSec: 15.2,
  });
  assert.equal(legacyVideo.mode, 'video-only');
  assert.equal(legacyVideo.audio, null);
  assert.equal(legacyVideo.video?.fileName, 'clip.mp4');

  const dualTrack = resolveStoredMediaSlots({
    audioBlob: new Blob(['aud'], { type: 'audio/mpeg' }),
    audioFileName: 'narration.mp3',
    audioMimeType: 'audio/mpeg',
    audioDurationSec: 42.5,
    videoBlob: new Blob(['vid'], { type: 'video/mp4' }),
    videoFileName: 'broll.mp4',
    videoMimeType: 'video/mp4',
    videoDurationSec: 14.0,
  });
  assert.equal(dualTrack.mode, 'video-and-audio');
  assert.equal(dualTrack.audio?.fileName, 'narration.mp3');
  assert.equal(dualTrack.video?.fileName, 'broll.mp4');
  assert.equal(dualTrack.durationSec, 42.5);
});

test('computeSyncedVideoTime wraps shorter B-roll cleanly when a separate audio track is active', () => {
  // Shorter 10s video paired with 25s audio at timeline t=14.5s wraps to 4.5s
  assert.equal(computeSyncedVideoTime(14.5, 10, true), 4.5);
  assert.equal(computeSyncedVideoTime(7.2, 10, true), 7.2);

  // Without separate audio track, clamps cleanly near end of video
  assert.equal(computeSyncedVideoTime(14.5, 10, false), 9.98);
});

test('downsampleWaveformBars returns bounded normalized peaks for empty and non-empty PCM data', () => {
  const fallback = downsampleWaveformBars(new Float32Array(0), 24);
  assert.equal(fallback.length, 24);
  assert.ok(fallback.every((v) => v >= 0.12 && v <= 1));

  const samples = new Float32Array(1200);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = i > 400 && i < 800 ? 0.9 : 0.05;
  }
  const bars = downsampleWaveformBars(samples, 12);
  assert.equal(bars.length, 12);
  assert.ok(bars.every((v) => v >= 0.12 && v <= 1));
  assert.ok(bars[5] > bars[0]);
});
