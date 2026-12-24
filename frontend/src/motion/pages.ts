// How whole pages move sideways. A position counts pages: 0 is the first, 1 the second, 0.4 is 40% of
// the way between them. The finger drives it while it is down, and `settlePage` finishes the move.
import { SharedValue, withTiming } from "react-native-reanimated";

import { rubberBand } from "./rubberBand";
import { curve, duration, easing } from "./tokens";

/** How steeply the glide curve starts, so a page can leave the finger at the finger's speed. */
const GLIDE_START = curve.glide[1] / curve.glide[0];
const MIN_SETTLE_MS = 160;
/** A release past this share of the width commits the swipe. */
export const COMMIT_RATIO = 0.22;
/** A flick this fast (pt/s) commits even when short... */
export const FLICK_VELOCITY = 600;
/** ...as long as it travelled at least this far. */
export const FLICK_MIN = 24;

/** Whether a released drag moves on to the next page or springs back. */
export function swipeCommits(width: number, translationX: number, velocityX: number): boolean {
  "worklet";
  const distance = Math.abs(translationX);
  if (width > 0 && distance >= width * COMMIT_RATIO) return true;
  // A flick counts only in the direction the finger travelled.
  return distance >= FLICK_MIN && Math.abs(velocityX) >= FLICK_VELOCITY && Math.sign(velocityX) === Math.sign(translationX);
}

/** How long the rest of the move takes: a full glide, or less when the finger was already faster. */
export function settleMs(distance: number, velocity: number): number {
  "worklet";
  const toward = distance === 0 ? 0 : velocity * Math.sign(distance);
  if (toward <= 0) return duration.page;
  return Math.min(duration.page, Math.max(MIN_SETTLE_MS, (GLIDE_START * Math.abs(distance) * 1000) / toward));
}

/** Glides `position` to `to`. `velocity` is the finger's, in pages a second. */
export function settlePage(position: SharedValue<number>, to: number, velocity = 0, onDone?: () => void) {
  "worklet";
  const ms = settleMs(to - position.value, velocity);
  position.value = withTiming(to, { duration: ms, easing: easing.glide }, (finished) => {
    "worklet";
    if (finished) onDone?.();
  });
}

/** Where a drag puts the pages: one page away at most, with resistance past the first and the last. */
export function dragPage(from: number, index: number, last: number, dragged: number): number {
  "worklet";
  const wanted = Math.min(index + 1, Math.max(index - 1, from - dragged));
  if (wanted < 0) return rubberBand(wanted, 1);
  if (wanted > last) return last + rubberBand(wanted - last, 1);
  return wanted;
}
