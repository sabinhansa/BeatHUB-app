// Scrub and progress math for the feed's playback line (lane S). Pure functions so the gesture
// worklets and the unit tests share one definition. Every function is a worklet-safe expression.

/** Seeks never land closer than this to the end, so a looping player does not wrap to 0 on release. */
export const END_GUARD_SEC = 0.1;

const clamp = (value: number, min: number, max: number) => {
  "worklet";
  return Math.min(max, Math.max(min, value));
};

/** Position along the track (0..1) for a touch at `x` on a track `width` wide. */
export function ratioFromX(x: number, width: number): number {
  "worklet";
  if (!(width > 0) || !Number.isFinite(x)) return 0;
  return clamp(x / width, 0, 1);
}

/** Progress ratio (0..1) for a playback time. Unknown or zero durations read as the start. */
export function progressRatio(timeSec: number, durationSec: number): number {
  "worklet";
  if (!(durationSec > 0) || !Number.isFinite(timeSec)) return 0;
  return clamp(timeSec / durationSec, 0, 1);
}

/** The exact seek time for a released knob: ratio * duration, clamped to [0, duration - 0.1]. */
export function seekTarget(ratio: number, durationSec: number): number {
  "worklet";
  if (!(durationSec > 0) || !Number.isFinite(ratio)) return 0;
  const max = Math.max(0, durationSec - END_GUARD_SEC);
  return clamp(clamp(ratio, 0, 1) * durationSec, 0, max);
}

/** True when a new time is behind the last one: the player looped or was seeked back, so no tween. */
export function isBackwardJump(previousSec: number, nextSec: number): boolean {
  "worklet";
  return nextSec + 0.05 < previousSec;
}
