import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeExportPlaybackState,
  computeExportTargetDurationSec,
  formatExportSeconds,
} from './exportHelpers.ts';
import { computeTimelineSeekSeconds } from './timelineHelpers.ts';

test('computeExportTargetDurationSec preserves full uploaded video length beyond 45s and 4.5s', () => {
  const full60 = computeExportTargetDurationSec({
    projectDurationSec: 60.7,
    videoElementDurationSec: 60.7,
    lines: [
      {
        id: 'l1',
        behindPerson: false,
        muted: false,
        words: [{ text: 'යන්න', start: 0.2, end: 12.4 }],
      },
    ],
    hasVideoFile: true,
  });
  assert.equal(full60, 60.7);

  const full3Min = computeExportTargetDurationSec({
    projectDurationSec: 185.25,
    videoElementDurationSec: 185.25,
    hasVideoFile: true,
  });
  assert.equal(full3Min, 185.25);
});

test('computeExportTargetDurationSec uses exact short uploaded video duration even if project default is 5s', () => {
  const shortClip = computeExportTargetDurationSec({
    projectDurationSec: 5,
    videoElementDurationSec: 3.2,
    lines: [],
    hasVideoFile: true,
  });
  assert.equal(shortClip, 3.2);
});

test('computeExportPlaybackState continues until full target duration without cutting off at 4.5s or 45s', () => {
  const midMuted = computeExportPlaybackState({
    hasVideoEl: true,
    videoPlaying: true,
    videoEnded: false,
    videoCurrentTime: 48.5,
    elapsedMs: 48500,
    targetDurationSec: 60.7,
  });
  assert.equal(midMuted.shouldStop, false);
  assert.equal(midMuted.currentTimeSec, 48.5);
  assert.ok(midMuted.progress > 0.75 && midMuted.progress < 0.85);

  const silentNoAudioMode = computeExportPlaybackState({
    hasVideoEl: false,
    videoPlaying: false,
    videoEnded: false,
    videoCurrentTime: 0,
    elapsedMs: 12000,
    targetDurationSec: 18.0,
  });
  assert.equal(silentNoAudioMode.shouldStop, false);
  assert.equal(silentNoAudioMode.currentTimeSec, 12);

  const completedByVideoEnd = computeExportPlaybackState({
    hasVideoEl: true,
    videoPlaying: false,
    videoEnded: true,
    videoCurrentTime: 60.7,
    elapsedMs: 60720,
    targetDurationSec: 60.7,
  });
  assert.equal(completedByVideoEnd.shouldStop, true);
  assert.equal(completedByVideoEnd.progress, 1);
});

test('formatExportSeconds formats minutes and tenths cleanly', () => {
  assert.equal(formatExportSeconds(60.7), '01:00.7');
  assert.equal(formatExportSeconds(8.4), '00:08.4');
});

test('computeTimelineSeekSeconds allows continuous free scrubbing anywhere along the timeline', () => {
  // pxPerSec = 52, rect.left = 128, duration = 60.7
  const t1 = computeTimelineSeekSeconds(128 + 52 * 13.73, 128, 52, 60.7, 0);
  assert.ok(Math.abs(t1 - 13.73) < 0.005);

  // Dragging before start clamps to 0
  assert.equal(computeTimelineSeekSeconds(90, 128, 52, 60.7, 0), 0);

  // Dragging past end clamps to duration
  assert.equal(computeTimelineSeekSeconds(128 + 52 * 80, 128, 52, 60.7, 0), 60.7);
});
