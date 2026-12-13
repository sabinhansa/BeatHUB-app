import { useEffect, useMemo, useRef } from "react";
import { AccessibilityInfo } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";

import { feedSwipeOutcome, swipeTarget } from "@/src/feed/swipe";
import { duration, easing, exit, rubberBand, spring } from "@/src/motion";
import { FEED_LANES, type FeedTab } from "./FeedLanes";

/** A horizontal drag has to travel this far before it takes over from taps and the pager. */
const SWIPE_ACTIVE_X = 20;
/** Moving this far vertically first hands the touch to the pager. */
const SWIPE_FAIL_Y = 15;
/** The bottom strip (scrub line and copy) keeps its own horizontal gestures. */
const SWIPE_BOTTOM_EXCLUDE = 56;
/** How much of the finger's travel the feed follows, toward a destination and toward nothing. */
const FOLLOW = 0.5;
const FOLLOW_NOWHERE = 0.3;
/** Where the next tab's posts start their slide in, as a share of the width. */
const ENTER_FROM = 0.25;
const PROFILE_EXIT_MS = exit(duration.fast);

interface SwipeOptions {
  lane: FeedTab;
  width: number;
  reduceMotion: boolean;
  sheetOpen: boolean;
  changeLane: (next: FeedTab) => void;
  openCreator?: () => void;
}

export function useFeedSwipe({ lane, width, reduceMotion, sheetOpen, openCreator, changeLane }: SwipeOptions) {
  // The feed follows the finger; a committed swipe changes tab (the new posts slide in from the
  // side the finger left) or opens the creator’s profile. Vertical paging, taps, the hold and the scrub
  // line keep working: the swipe only takes over after a clearly horizontal move.
  const slide = useSharedValue(0);
  const dim = useSharedValue(1);
  const swipeStartX = useRef(0);
  const profileTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (profileTimer.current) clearTimeout(profileTimer.current); }, []);
  const swipeState = useRef({ lane, width, reduceMotion, openCreator, changeLane });
  swipeState.current = { lane, width, reduceMotion, openCreator, changeLane };

  const swipe = useMemo(() => {
    const settle = () => {
      slide.value = withSpring(0, spring.ui);
      dim.value = withTiming(1, { duration: duration.fast, easing: easing.enter });
    };
    return Gesture.Pan()
      .activeOffsetX([-SWIPE_ACTIVE_X, SWIPE_ACTIVE_X])
      .failOffsetY([-SWIPE_FAIL_Y, SWIPE_FAIL_Y])
      .hitSlop({ bottom: -SWIPE_BOTTOM_EXCLUDE })
      .enabled(!sheetOpen)
      .runOnJS(true)
      .onBegin((event) => { swipeStartX.current = event.x; })
      .onUpdate((event) => {
        const { lane: current, width: w, reduceMotion: reduce, openCreator: toProfile } = swipeState.current;
        if (reduce) return;
        const target = swipeTarget(swipeStartX.current, w, event.translationX, current, !!toProfile);
        slide.value = target ? event.translationX * FOLLOW : rubberBand(event.translationX, w) * FOLLOW_NOWHERE;
      })
      .onEnd((event) => {
        const { lane: current, width: w, reduceMotion: reduce, openCreator: toProfile, changeLane: change } = swipeState.current;
        const outcome = feedSwipeOutcome({ startX: swipeStartX.current, width: w, translationX: event.translationX, velocityX: event.velocityX, lane: current, profileEnabled: !!toProfile });
        if (outcome === null) return settle();
        if (outcome === "profile") {
          if (reduce || !toProfile) {
            slide.value = 0;
            toProfile?.();
            return undefined;
          }
          slide.value = withTiming(-w * ENTER_FROM, { duration: PROFILE_EXIT_MS, easing: easing.exit });
          dim.value = withTiming(0.4, { duration: PROFILE_EXIT_MS, easing: easing.exit });
          if (profileTimer.current) clearTimeout(profileTimer.current);
          profileTimer.current = setTimeout(() => {
            profileTimer.current = null;
            toProfile();
            // Profile covers the feed by now, so the feed is back in place when you return.
            slide.value = 0;
            dim.value = 1;
          }, PROFILE_EXIT_MS);
          return undefined;
        }
        change(outcome);
        AccessibilityInfo.announceForAccessibility(FEED_LANES.find((item) => item.key === outcome)?.label ?? "");
        if (reduce) {
          slide.value = 0;
          return undefined;
        }
        const from = event.translationX < 0 ? 1 : -1;
        slide.value = from * w * ENTER_FROM;
        dim.value = 0.4;
        slide.value = withTiming(0, { duration: duration.base, easing: easing.enter });
        dim.value = withTiming(1, { duration: duration.base, easing: easing.enter });
        return undefined;
      })
      .onFinalize((_event, success) => {
        // Cancelled (the pager or the scrub line took the touch): put the feed back.
        if (!success) settle();
      })
      .withTestId("feed-swipe");
  }, [dim, sheetOpen, slide]);

  const slideStyle = useAnimatedStyle(() => ({ opacity: dim.value, transform: [{ translateX: slide.value }] }));
  return { swipe, slideStyle };
}
