import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeExportPlaybackState,
  computeExportTargetDurationSec,
  formatExportSeconds,
  selectRecorderMimeType,
} from './exportHelpers.ts';
import {
  computeTimelineSeekSeconds,
  deleteVideoClip,
  normalizeVideoClips,
  resolveVideoSourceTimeForTimeline,
  splitVideoClipAtTime,
} from './timelineHelpers.ts';
import {
  buildTimedTranscriptSegment,
  concatInt16Chunks,
  mergeTranscriptLinesIntoProject,
} from './liveCaptureHelpers.ts';
import { sanitizeLiveSinhalaTranscript } from '../../shared/sinhalaNormalizer.ts';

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

test('computeExportTargetDurationSec and computeExportPlaybackState support audio-only and audio+shorter-video projects', () => {
  const audioOnlyDur = computeExportTargetDurationSec({
    projectDurationSec: 5,
    audioElementDurationSec: 34.6,
    hasAudioFile: true,
    hasVideoFile: false,
  });
  assert.equal(audioOnlyDur, 34.6);

  const dualTrackLongAudio = computeExportTargetDurationSec({
    projectDurationSec: 12,
    videoElementDurationSec: 12.0,
    audioElementDurationSec: 34.6,
    hasVideoFile: true,
    hasAudioFile: true,
  });
  assert.equal(dualTrackLongAudio, 34.6);

  const midDualTrack = computeExportPlaybackState({
    hasVideoEl: true,
    videoPlaying: false,
    videoEnded: true,
    videoCurrentTime: 12.0,
    hasAudioEl: true,
    audioPlaying: true,
    audioEnded: false,
    audioCurrentTime: 15.2,
    elapsedMs: 15200,
    targetDurationSec: 34.6,
  });
  assert.equal(midDualTrack.shouldStop, false);
  assert.equal(midDualTrack.currentTimeSec, 15.2);

  const completedByAudioEnd = computeExportPlaybackState({
    hasVideoEl: true,
    videoPlaying: false,
    videoEnded: true,
    videoCurrentTime: 12.0,
    hasAudioEl: true,
    audioPlaying: false,
    audioEnded: true,
    audioCurrentTime: 34.6,
    elapsedMs: 34650,
    targetDurationSec: 34.6,
  });
  assert.equal(completedByAudioEnd.shouldStop, true);
  assert.equal(completedByAudioEnd.progress, 1);
});

test('formatExportSeconds formats minutes and tenths cleanly', () => {
  assert.equal(formatExportSeconds(60.7), '01:00.7');
  assert.equal(formatExportSeconds(8.4), '00:08.4');
});

test('selectRecorderMimeType picks native MP4 when supported, or WebM + server MP4 transcode', () => {
  const nativeMp4 = selectRecorderMimeType('mp4', true, (m) => m === 'video/mp4');
  assert.equal(nativeMp4.mimeType, 'video/mp4');
  assert.equal(nativeMp4.needsServerMp4Transcode, false);
  assert.equal(nativeMp4.outputExt, 'mp4');

  const webmFallback = selectRecorderMimeType(
    'mp4',
    true,
    (m) => m === 'video/webm;codecs=vp9,opus'
  );
  assert.equal(webmFallback.mimeType, 'video/webm;codecs=vp9,opus');
  assert.equal(webmFallback.needsServerMp4Transcode, true);
  assert.equal(webmFallback.outputExt, 'mp4');

  const explicitWebm = selectRecorderMimeType(
    'webm',
    false,
    (m) => m === 'video/webm;codecs=vp9' || m === 'video/mp4'
  );
  assert.equal(explicitWebm.mimeType, 'video/webm;codecs=vp9');
  assert.equal(explicitWebm.needsServerMp4Transcode, false);
  assert.equal(explicitWebm.outputExt, 'webm');
});

test('computeTimelineSeekSeconds allows continuous free scrubbing anywhere along the timeline', () => {
  const t1 = computeTimelineSeekSeconds(128 + 52 * 13.73, 128, 52, 60.7, 0);
  assert.ok(Math.abs(t1 - 13.73) < 0.005);
  assert.equal(computeTimelineSeekSeconds(90, 128, 52, 60.7, 0), 0);
  assert.equal(computeTimelineSeekSeconds(128 + 52 * 80, 128, 52, 60.7, 0), 60.7);
});

test('splitVideoClipAtTime splits video clips cleanly and resolves source timing across deleted gaps', () => {
  const init = normalizeVideoClips(undefined, 20);
  assert.equal(init.length, 1);
  assert.deepEqual([init[0].start, init[0].end], [0, 20]);

  const firstSplit = splitVideoClipAtTime(init, 20, 8.5, init[0].id);
  assert.equal(firstSplit.clips.length, 2);
  assert.ok(firstSplit.rightClipId);
  assert.equal(firstSplit.clips[0].end, 8.5);
  assert.equal(firstSplit.clips[1].start, 8.5);
  assert.equal(firstSplit.clips[1].sourceStart, 8.5);

  const secondSplit = splitVideoClipAtTime(firstSplit.clips, 20, 14.0, firstSplit.rightClipId);
  assert.equal(secondSplit.clips.length, 3);
  assert.equal(secondSplit.clips[1].end, 14.0);
  assert.equal(secondSplit.clips[2].start, 14.0);

  // Edge split near start (<0.15s) safely leaves clips unchanged
  const edgeNoOp = splitVideoClipAtTime(secondSplit.clips, 20, 0.05);
  assert.equal(edgeNoOp.rightClipId, null);
  assert.equal(edgeNoOp.clips.length, 3);

  // Delete middle clip [8.5, 14.0] -> renders black gap at t=10s, plays source t=16s at t=16s
  const afterDelete = deleteVideoClip(secondSplit.clips, 20, secondSplit.clips[1].id);
  assert.equal(afterDelete.length, 2);
  const inGap = resolveVideoSourceTimeForTimeline(afterDelete, 20, 10.0, 20, false);
  assert.equal(inGap.inClip, false);
  const inThird = resolveVideoSourceTimeForTimeline(afterDelete, 20, 16.0, 20, false);
  assert.equal(inThird.inClip, true);
  assert.ok(Math.abs(inThird.sourceTime - 16.0) < 0.02);
});

test('sanitizeLiveSinhalaTranscript and liveCaptureHelpers clean Sinhala mic captions accurately', () => {
  const cleaned = sanitizeLiveSinhalaTranscript('ආයුබෝවන් කොහොමද ഓයාලට');
  assert.ok(cleaned.includes('ආයුබෝවන්'));
  assert.ok(!cleaned.includes('ഓ'));

  const merged = concatInt16Chunks([new Int16Array([10, 20]), new Int16Array([30, 40])]);
  assert.deepEqual(Array.from(merged), [10, 20, 30, 40]);

  const seg = buildTimedTranscriptSegment('ආයුබෝවන් ඔයාලට', 'gemini-live', 0, 2.1, 0.2, 1.9);
  assert.ok(seg);
  assert.equal(seg!.text, 'ආයුබෝවන් ඔයාලට');
  assert.ok(seg!.endSec > seg!.startSec);

  const inserted = mergeTranscriptLinesIntoProject(
    [
      {
        id: 'sample_1',
        behindPerson: false,
        muted: false,
        words: [{ text: 'demo', start: 0, end: 1 }],
      },
    ],
    [
      {
        id: 'new_1',
        behindPerson: false,
        muted: false,
        words: [
          { text: 'ආයුබෝවන්', start: 0.2, end: 0.9 },
          { text: 'ඔයාලට', start: 0.9, end: 1.6 },
        ],
      },
    ],
    0
  );
  assert.equal(inserted[0].words[0].text, 'ආයුබෝවන්');
});

