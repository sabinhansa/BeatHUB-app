import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, StyleSheet, useWindowDimensions, View, ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { cancelAnimation, runOnJS, SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue } from "react-native-reanimated";

import { EntranceProvider, pageDepth, settlePage, swipeCommits, useEntrances } from "@/src/motion";
import { color } from "@/src/theme";

export interface CoverPagesProps {
  /** How deep people are. A higher page covers the lower ones. */
  index: number;
  renderPage: (index: number) => React.ReactNode;
  /** Goes one page back. With it, a swipe from the left edge does too. Leave it out while going back is not possible or has to be asked first. */
  onSwipeBack?: () => void;
  /** Keeps the pages underneath mounted, with what was typed or chosen there. */
  keepBelow?: boolean;
  testID?: string;
}

const WEB = Platform.OS === "web";
/** Where the swipe back may start, and how far it travels before it takes over. */
const BACK_EDGE = 24;
const ACTIVE_X = 10;

/**
 * Steps inside one screen, moving like the screens themselves (`DEEPER`): the next step covers this
 * one from the right while this one moves back and dims. Use it where the steps share their state and
 * can't be routes. Reduce Motion switches steps without a slide.
 */
export function CoverPages({ index, renderPage, onSwipeBack, keepBelow = false, testID = "steps" }: CoverPagesProps) {
  const reduce = useReducedMotion();
  const entrances = useEntrances();
  const { width } = useWindowDimensions();
  const position = useSharedValue(index);
  const [moving, setMoving] = useState<{ index: number; leaving: number | null; dragging: boolean; moved: boolean }>({ index, leaving: null, dragging: false, moved: false });
  // Worked out while rendering, so the step being left never disappears for a frame.
  if (moving.index !== index) setMoving({ index, leaving: reduce ? null : moving.index, dragging: false, moved: true });

  const goBack = useRef(onSwipeBack);
  goBack.current = onSwipeBack;
  /** Where `position` is, or is already heading. */
  const goal = useRef(index);
  const canSwipe = index > 0 && onSwipeBack !== undefined;
  /** The step a swipe starts from, or -1 when none may start: also right after one, until React has drawn the step it led to. */
  const open = useSharedValue(canSwipe ? index : -1);

  /** Where the last slide ended, or null while one runs. */
  const rest = useRef<number | null>(null);
  const clear = useCallback(() => setMoving((now) => (now.leaving === null && !now.dragging ? now : { ...now, leaving: null, dragging: false })), []);
  const settled = useCallback((to: number) => {
    rest.current = to;
    clear();
  }, [clear]);
  const dragStarted = useCallback(() => setMoving((now) => ({ ...now, leaving: null, dragging: true, moved: true })), []);
  const commit = useCallback((next: number) => {
    goal.current = next;
    rest.current = null;
    goBack.current?.();
  }, []);

  useEffect(() => { open.value = canSwipe ? index : -1; }, [canSwipe, index, open]);
  useEffect(() => {
    if (goal.current === index) return;
    goal.current = index;
    rest.current = null;
    if (reduce) position.value = index;
    else settlePage(position, index, 0, () => { "worklet"; runOnJS(settled)(index); });
  }, [index, position, reduce, settled]);
  // On a busy phone the slide can end before React has drawn the page it led to.
  useEffect(() => { if (moving.leaving !== null && rest.current === index) clear(); }, [clear, index, moving.leaving]);
  const drawn = useRef(index);
  useEffect(() => {
    if (drawn.current !== index) Keyboard.dismiss();
    drawn.current = index;
  }, [index]);

  const from = useSharedValue(-1);
  const origin = useSharedValue(0);
  const pan = useMemo(() => {
    const finish = (to: number, velocity: number) => {
      "worklet";
      if (reduce) position.value = to;
      else settlePage(position, to, velocity, () => { "worklet"; runOnJS(settled)(to); });
    };
    return Gesture.Pan()
      .enabled(canSwipe)
      .hitSlop({ left: 0, width: BACK_EDGE })
      .activeOffsetX(ACTIVE_X)
      .failOffsetX(-ACTIVE_X)
      .failOffsetY([-ACTIVE_X, ACTIVE_X])
      .onStart((event) => {
        from.value = open.value;
        origin.value = event.translationX;
        if (from.value < 0 || reduce) return;
        cancelAnimation(position);
        runOnJS(dragStarted)();
      })
      .onUpdate((event) => {
        if (from.value < 0 || reduce) return;
        position.value = Math.min(from.value, Math.max(from.value - 1, from.value - (event.translationX - origin.value) / width));
      })
      .onEnd((event) => {
        const start = from.value;
        if (start < 0) return;
        from.value = -1;
        const back = event.translationX > 0 && swipeCommits(width, event.translationX, event.velocityX);
        if (back) {
          open.value = -1;
          runOnJS(commit)(start - 1);
        }
        finish(back ? start - 1 : start, -event.velocityX / width);
      })
      .onFinalize(() => {
        // Cut off by the system: nothing was decided, so the step returns.
        if (from.value >= 0) finish(from.value, 0);
        from.value = -1;
      })
      .withTestId(`${testID}-swipe-back`);
  }, [canSwipe, commit, dragStarted, from, open, origin, position, reduce, settled, testID, width]);

  const shown = new Set([index]);
  if (moving.leaving !== null) shown.add(moving.leaving);
  if (moving.dragging && index > 0) shown.add(index - 1);
  if (keepBelow) for (let below = 0; below < index; below += 1) shown.add(below);

  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View style={styles.root} testID={testID} collapsable={false}>
        <EntranceProvider value={entrances && !moving.moved}>
          {[...shown].sort((a, b) => a - b).map((page) => (
            <CoverPage key={page} index={page} position={position} width={width} selected={page === index}>{renderPage(page)}</CoverPage>
          ))}
        </EntranceProvider>
      </View>
    </GestureDetector>
  );
}

function CoverPage({ index, position, width, selected, children }: { index: number; position: SharedValue<number>; width: number; selected: boolean; children: React.ReactNode }) {
  const slide = useAnimatedStyle(() => {
    // 1: still off the right edge. 0: here. -1: covered.
    const away = Math.min(1, Math.max(-1, index - position.value));
    const transform = [{ translateX: away * width * (away > 0 ? 1 : pageDepth.parallax) }];
    // A browser lets the keyboard into a page that is only covered, so there it is hidden.
    return WEB ? ({ transform, visibility: Math.abs(away) < 1 ? "inherit" : "hidden" } as unknown as ViewStyle) : { transform };
  }, [index, width]);
  const dim = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, position.value - index)) * pageDepth.dim }), [index]);
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, slide]}
      pointerEvents={selected ? "auto" : "none"}
      accessibilityElementsHidden={!selected}
      importantForAccessibility={selected ? "auto" : "no-hide-descendants"}
      aria-hidden={!selected}
    >
      {children}
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dim]} pointerEvents="none" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: "hidden" },
  dim: { backgroundColor: color.black },
});
