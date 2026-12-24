// Horizontal swipes on the feed. A left swipe that starts at the right edge opens the visible
// post’s creator profile. A swipe that starts anywhere else moves between the two feed tabs,
// laid out left to right as Drops, Following. Pure functions, so the gesture and the tests share
// one rule.

import { swipeCommits } from "@/src/motion/pages";

export type FeedSwipeLane = "for_you" | "following";
export type FeedSwipeOutcome = "profile" | FeedSwipeLane | null;

/**
 * The right edge zone, as a share of the screen width. Wide enough that a swipe starting just
 * inside Android's system back zone still counts, so the edge stays reachable with gesture nav.
 */
export const EDGE_ZONE_RATIO = 0.15;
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

/** What a released swipe does: open Profile, change tab, or nothing (the feed springs back). */
export function feedSwipeOutcome(
  { startX, width, translationX, velocityX, lane, profileEnabled }:
  { startX: number; width: number; translationX: number; velocityX: number; lane: FeedSwipeLane; profileEnabled: boolean },
): FeedSwipeOutcome {
  "worklet";
  if (!swipeCommits(width, translationX, velocityX)) return null;
  return swipeTarget(startX, width, translationX, lane, profileEnabled);
}
