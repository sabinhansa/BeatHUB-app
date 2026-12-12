// Horizontal swipes on the feed. A left swipe that starts at the right edge opens your Profile (the
// tab to the right of Home); a swipe that starts anywhere else moves between the two feed tabs,
// laid out left to right as For You, Following. Pure functions, so the gesture and the tests share
// one rule.

export type FeedSwipeLane = "for_you" | "following";
export type FeedSwipeOutcome = "profile" | FeedSwipeLane | null;

/**
 * The right edge zone, as a share of the screen width. Wide enough that a swipe starting just
 * inside Android's system back zone still counts, so the edge stays reachable with gesture nav.
 */
export const EDGE_ZONE_RATIO = 0.15;
/** A release past this share of the width commits the swipe. */
export const COMMIT_RATIO = 0.22;
/** A flick this fast (pt/s) commits even when short... */
export const FLICK_VELOCITY = 600;
/** ...as long as it travelled at least this far. */
export const FLICK_MIN = 24;

export function startsAtEdge(startX: number, width: number): boolean {
  "worklet";
  return width > 0 && startX >= width * (1 - EDGE_ZONE_RATIO);
}

/** Where a horizontal drag leads before it is released, or null when that direction leads nowhere. */
export function swipeTarget(startX: number, width: number, translationX: number, lane: FeedSwipeLane, profileEnabled: boolean): FeedSwipeOutcome {
  "worklet";
  if (translationX === 0) return null;
  const left = translationX < 0;
  if (left && profileEnabled && startsAtEdge(startX, width)) return "profile";
  if (left) return lane === "for_you" ? "following" : null;
  return lane === "following" ? "for_you" : null;
}

function committed(width: number, translationX: number, velocityX: number): boolean {
  "worklet";
  const distance = Math.abs(translationX);
  if (width > 0 && distance >= width * COMMIT_RATIO) return true;
  // A flick counts only in the direction the finger travelled.
  return distance >= FLICK_MIN && Math.abs(velocityX) >= FLICK_VELOCITY && Math.sign(velocityX) === Math.sign(translationX);
}

/** What a released swipe does: open Profile, change tab, or nothing (the feed springs back). */
export function feedSwipeOutcome(
  { startX, width, translationX, velocityX, lane, profileEnabled }:
  { startX: number; width: number; translationX: number; velocityX: number; lane: FeedSwipeLane; profileEnabled: boolean },
): FeedSwipeOutcome {
  "worklet";
  if (!committed(width, translationX, velocityX)) return null;
  return swipeTarget(startX, width, translationX, lane, profileEnabled);
}
