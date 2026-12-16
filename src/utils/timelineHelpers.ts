import { computeSyncedVideoTime } from './mediaSlots';
import type { VideoClip } from '../types/capify';

export function computeTimelineSeekSeconds(
  clientX: number,
  trackRectLeft: number,
  pxPerSec: number,
  duration: number,
  snapStepSec = 0
): number {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safePxPerSec = Number.isFinite(pxPerSec) && pxPerSec > 0 ? pxPerSec : 52;
  const relX = Math.max(0, clientX - trackRectLeft);
  let targetSec = relX / safePxPerSec;

  if (snapStepSec > 0) {
    targetSec = Math.round(targetSec / snapStepSec) * snapStepSec;
  }

  return Number(Math.min(safeDuration, Math.max(0, targetSec)).toFixed(3));
}

export function normalizeVideoClips(
  clips: VideoClip[] | undefined,
  totalDuration: number
): VideoClip[] {
  const safeDur = Math.max(0.5, Number.isFinite(totalDuration) ? totalDuration : 0);
  if (!Array.isArray(clips) || clips.length === 0) {
    return [
      {
        id: 'vclip_1',
        start: 0,
        end: Number(safeDur.toFixed(2)),
        sourceStart: 0,
        sourceEnd: Number(safeDur.toFixed(2)),
      },
    ];
  }

  return [...clips]
    .filter(
      (c) =>
        Number.isFinite(c.start) &&
        Number.isFinite(c.end) &&
        c.end - c.start >= 0.1
    )
    .sort((a, b) => a.start - b.start)
    .map((c, idx) => ({
      ...c,
      id: c.id || `vclip_${idx + 1}`,
      start: Number(Math.max(0, c.start).toFixed(2)),
      end: Number(Math.max(c.start + 0.1, c.end).toFixed(2)),
      sourceStart: Number(Math.max(0, c.sourceStart ?? c.start).toFixed(2)),
      sourceEnd: Number(
        Math.max((c.sourceStart ?? c.start) + 0.1, c.sourceEnd ?? c.end).toFixed(2)
      ),
    }));
}

export function splitVideoClipAtTime(
  clips: VideoClip[] | undefined,
  totalDuration: number,
  splitTime: number,
  preferredClipId?: string | null
): { clips: VideoClip[]; rightClipId: string | null } {
  const base = normalizeVideoClips(clips, totalDuration);
  const safeSplit = Number(splitTime.toFixed(2));
  const minEdge = 0.15;

  const target =
    (preferredClipId
      ? base.find(
          (c) =>
            c.id === preferredClipId &&
            safeSplit >= c.start + minEdge &&
            safeSplit <= c.end - minEdge
        )
      : undefined) ||
    base.find(
      (c) => safeSplit >= c.start + minEdge && safeSplit <= c.end - minEdge
    );

  if (!target) {
    return { clips: base, rightClipId: null };
  }

  const clipDur = Math.max(0.1, target.end - target.start);
  const sourceDur = Math.max(0.1, target.sourceEnd - target.sourceStart);
  const ratio = (safeSplit - target.start) / clipDur;
  const splitSourceTime = Number((target.sourceStart + sourceDur * ratio).toFixed(2));

  const rightId = `vclip_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const leftClip: VideoClip = {
    ...target,
    end: safeSplit,
    sourceEnd: splitSourceTime,
  };
  const rightClip: VideoClip = {
    id: rightId,
    start: safeSplit,
    end: target.end,
    sourceStart: splitSourceTime,
    sourceEnd: target.sourceEnd,
    muted: target.muted,
  };

  const next = base.flatMap((c) => (c.id === target.id ? [leftClip, rightClip] : [c]));
  return { clips: next, rightClipId: rightId };
}

export function deleteVideoClip(
  clips: VideoClip[] | undefined,
  totalDuration: number,
  clipId: string
): VideoClip[] {
  const base = normalizeVideoClips(clips, totalDuration);
  if (base.length <= 1) return base;
  return base.filter((c) => c.id !== clipId);
}

export function resolveVideoSourceTimeForTimeline(
  clips: VideoClip[] | undefined,
  totalDuration: number,
  timelineTime: number,
  videoSourceDuration: number,
  loopWhenShorter: boolean
): { inClip: boolean; activeClip: VideoClip | null; sourceTime: number } {
  if (!Array.isArray(clips) || clips.length === 0) {
    const srcTime =
      Number.isFinite(videoSourceDuration) && videoSourceDuration > 0
        ? computeSyncedVideoTime(timelineTime, videoSourceDuration, loopWhenShorter)
        : Math.max(0, timelineTime);
    return { inClip: true, activeClip: null, sourceTime: srcTime };
  }

  const normalized = normalizeVideoClips(clips, totalDuration);
  const match = normalized.find(
    (c) => timelineTime >= c.start - 0.005 && timelineTime <= c.end + 0.005
  );

  if (!match) {
    return { inClip: false, activeClip: null, sourceTime: 0 };
  }

  const offset = Math.max(0, timelineTime - match.start);
  const clipSpan = Math.max(0.01, match.end - match.start);
  const srcSpan = Math.max(0.01, match.sourceEnd - match.sourceStart);
  const rawSourceTime = match.sourceStart + (offset / clipSpan) * srcSpan;

  const sourceTime =
    Number.isFinite(videoSourceDuration) && videoSourceDuration > 0
      ? computeSyncedVideoTime(rawSourceTime, videoSourceDuration, loopWhenShorter)
      : rawSourceTime;

  return { inClip: true, activeClip: match, sourceTime };
}
