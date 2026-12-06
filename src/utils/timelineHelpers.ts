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
