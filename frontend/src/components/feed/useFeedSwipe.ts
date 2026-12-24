import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { cancelAnimation, runOnJS, useSharedValue } from "react-native-reanimated";

import { usePageCover } from "@/src/components/navigation/PageCover";
import { feedSwipeOutcome, swipeTarget } from "@/src/feed/swipe";
import { dragPage, settlePage } from "@/src/motion";
import { FEED_LANES, type FeedTab } from "./FeedLanes";

/** A horizontal drag has to travel this far before it takes over from taps and the pager. */
const SWIPE_ACTIVE_X = 20;
/** Moving this far vertically first hands the touch to the pager. */
const SWIPE_FAIL_Y = 15;
/** The bottom strip (scrub line and copy) keeps its own horizontal gestures. */
const SWIPE_BOTTOM_EXCLUDE = 56;
/** The pulled-in profile stays until the real one has drawn over it. */
const COVER_HOLD_MS = 350;
/** Puts the feed back even if the profile never opened. */
const COVER_LIMIT_MS = 2000;

const laneIndex = (lane: FeedTab) => FEED_LANES.findIndex((item) => item.key === lane);

const laneAt = (index: number): FeedTab => {
  "worklet";
  return index === 0 ? "for_you" : "following";
};

interface SwipeOptions {
  lane: FeedTab;
  width: number;
  focused: boolean;
  reduceMotion: boolean;
  sheetOpen: boolean;
  changeLane: (next: FeedTab) => void;
  /** The visible post's creator, or undefined when there is no profile to open. */
  creatorId?: string;
  /** `arrived`: the profile is already on screen, so it opens without a transition. */
  openCreator: (profileId: string, arrived: boolean) => void;
}

/**
 * Sideways swipes on the feed. Drops and Following sit side by side and follow the finger. A swipe
 * from the right edge pulls the creator's profile in over the feed. It runs on the UI thread, so it
 * keeps up while a page is being built. Paging, taps, the hold and the scrub line keep working: the
 * swipe only takes over after a clearly horizontal move.
 */
export function useFeedSwipe({ lane, width, focused, reduceMotion, sheetOpen, creatorId, openCreator, changeLane }: SwipeOptions) {
  const index = laneIndex(lane);
  const position = useSharedValue(index);
  const cover = usePageCover();
  const progress = cover?.progress;
  const show = cover?.show;
  /** The tab the feed rests on. Differs from `lane` only while the pages slide. */
  const [restingLane, setRestingLane] = useState(lane);
  const [dragging, setDragging] = useState(false);

  const latest = useRef({ changeLane, openCreator, lane, creatorId });
  latest.current = { changeLane, openCreator, lane, creatorId };
  /** Where `position` is, or is already heading. */
  const goal = useRef(index);
  /** The same, for the gesture: a second swipe can start before React has drawn the first one's tab. */
  const at = useSharedValue(index);

  const settled = useCallback(() => {
    setDragging(false);
    setRestingLane(latest.current.lane);
  }, []);
  const commitLane = useCallback((next: FeedTab) => {
    goal.current = laneIndex(next);
    latest.current.changeLane(next);
    AccessibilityInfo.announceForAccessibility(FEED_LANES[goal.current].label);
  }, []);
  // A tap on a tab slides the same way.
  useEffect(() => {
    if (goal.current === index) return;
    goal.current = index;
    at.value = index;
    if (reduceMotion) {
      position.value = index;
      settled();
    } else settlePage(position, index, 0, () => { "worklet"; runOnJS(settled)(); });
  }, [at, index, position, reduceMotion, settled]);

  // The cover goes away once the real profile has taken its place.
  const coverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [arrived, setArrived] = useState(false);
  const clearCover = useCallback(() => {
    if (coverTimer.current) clearTimeout(coverTimer.current);
    coverTimer.current = null;
    setArrived(false);
    if (progress) progress.value = 0;
    show?.(null);
  }, [progress, show]);
  /** The profile being pulled in. */
  const pulled = useRef<string | null>(null);
  const pull = useCallback(() => {
    pulled.current = latest.current.creatorId ?? null;
    show?.(pulled.current);
  }, [show]);
  const arrive = useCallback(() => {
    if (!pulled.current) return clearCover();
    setArrived(true);
    latest.current.openCreator(pulled.current, true);
  }, [clearCover]);
  useEffect(() => {
    if (!arrived) return undefined;
    coverTimer.current = setTimeout(clearCover, focused ? COVER_LIMIT_MS : COVER_HOLD_MS);
    return () => { if (coverTimer.current) clearTimeout(coverTimer.current); };
  }, [arrived, clearCover, focused]);

  const open = useCallback(() => {
    const { creatorId: id, openCreator: go } = latest.current;
    if (id) go(id, false);
  }, []);
  const dragLanes = useCallback(() => setDragging(true), []);

  const startX = useSharedValue(0);
  const origin = useSharedValue(0);
  const from = useSharedValue(index);
  /** What the drag has shown so far, so each page is asked for once. */
  const pulling = useSharedValue<"profile" | "lanes" | null>(null);

  // A shared value, so moving to a post with or without a profile never rebuilds the gesture.
  const hasProfile = useSharedValue(creatorId !== undefined);
  useLayoutEffect(() => { hasProfile.value = creatorId !== undefined; }, [creatorId, hasProfile]);
  const swipe = useMemo(() => {
    const restLanes = (to: number, velocity: number) => {
      "worklet";
      if (position.value === to) runOnJS(settled)();
      else settlePage(position, to, velocity, () => { "worklet"; runOnJS(settled)(); });
    };
    const dropCover = () => {
      "worklet";
      if (progress && progress.value > 0) settlePage(progress, 0, 0, () => { "worklet"; runOnJS(clearCover)(); });
      else if (pulling.value === "profile") runOnJS(clearCover)();
    };
    return Gesture.Pan()
      .activeOffsetX([-SWIPE_ACTIVE_X, SWIPE_ACTIVE_X])
      .failOffsetY([-SWIPE_FAIL_Y, SWIPE_FAIL_Y])
      .hitSlop({ bottom: -SWIPE_BOTTOM_EXCLUDE })
      .enabled(!sheetOpen && !arrived)
      .onBegin((event) => {
        startX.value = event.x;
        pulling.value = null;
      })
      .onStart((event) => {
        origin.value = event.translationX;
        cancelAnimation(position);
        from.value = position.value;
      })
      .onUpdate((event) => {
        if (reduceMotion) return;
        const dragged = (event.translationX - origin.value) / Math.max(width, 1);
        const target = swipeTarget(startX.value, width, event.translationX, laneAt(at.value), hasProfile.value);
        if (target === "profile" && progress) {
          if (pulling.value !== "profile") {
            pulling.value = "profile";
            runOnJS(pull)();
          }
          position.value = at.value;
          progress.value = Math.min(1, Math.max(0, -dragged));
          return;
        }
        if (progress && progress.value > 0) progress.value = 0;
        if (target === "profile") return; // the navigator opens it on release
        if (pulling.value !== "lanes") {
          pulling.value = "lanes";
          runOnJS(dragLanes)();
        }
        position.value = dragPage(from.value, at.value, FEED_LANES.length - 1, dragged);
      })
      .onEnd((event) => {
        const outcome = feedSwipeOutcome({ startX: startX.value, width, translationX: event.translationX, velocityX: event.velocityX, lane: laneAt(at.value), profileEnabled: hasProfile.value });
        const velocity = -event.velocityX / Math.max(width, 1);
        if (outcome === "profile") {
          if (reduceMotion || !progress || pulling.value !== "profile") {
            runOnJS(open)();
            return;
          }
          settlePage(progress, 1, velocity, () => { "worklet"; runOnJS(arrive)(); });
          return;
        }
        dropCover();
        const next = outcome === "for_you" || outcome === "following" ? outcome : null;
        if (next) runOnJS(commitLane)(next);
        const to = next === null ? at.value : next === "for_you" ? 0 : 1;
        at.value = to;
        if (reduceMotion) {
          position.value = to;
          runOnJS(settled)();
        } else restLanes(to, velocity);
      })
      .onFinalize((_event, success) => {
        // Cancelled (the pager or the scrub line took the touch): put the feed back.
        if (success || pulling.value === null) return;
        dropCover();
        restLanes(at.value, 0);
      })
      .withTestId("feed-swipe");
  }, [arrive, arrived, at, clearCover, commitLane, dragLanes, from, hasProfile, open, origin, position, progress, pull, pulling, reduceMotion, settled, sheetOpen, startX, width]);

  return { swipe, position, dragging, restingLane };
}
