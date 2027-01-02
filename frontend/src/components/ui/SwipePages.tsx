import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { cancelAnimation, runOnJS, SharedValue, useReducedMotion, useSharedValue } from "react-native-reanimated";

import { PageSlot } from "@/src/components/ui/PageSlot";
import { dragPage, EntranceProvider, settlePage, swipeCommits, useEntrances } from "@/src/motion";

export interface SwipePagesProps {
  index: number;
  count: number;
  onIndexChange: (index: number) => void;
  renderPage: (index: number) => React.ReactNode;
  /** From `usePagePosition`. Give the same one to the tabs above, so their indicator moves with the pages. */
  position: SharedValue<number>;
  /** Pages scroll by themselves and fill the space. Otherwise the row is as tall as the selected page. */
  fill?: boolean;
  testID?: string;
}

/** Sideways travel before a drag takes over from taps and vertical scrolling. */
const ACTIVE_X = 16;
const FAIL_Y = 12;
/** The left edge belongs to the system's swipe back. */
const BACK_EDGE = 24;

export const usePagePosition = (index: number) => useSharedValue(index);

/**
 * Tabs whose pages sit side by side. They follow the finger, and a tap on a tab slides the same way.
 * Only the selected page is kept, plus the ones in view while something moves. Reduce Motion
 * switches pages without a slide.
 */
export function SwipePages({ index, count, onIndexChange, renderPage, position, fill = false, testID = "pages" }: SwipePagesProps) {
  const reduce = useReducedMotion();
  const entrances = useEntrances();
  const { width } = useWindowDimensions();
  const [moving, setMoving] = useState<{ index: number; leaving: number | null; dragging: boolean; moved: boolean }>({ index, leaving: null, dragging: false, moved: false });
  // Worked out while rendering, so the page being left never disappears for a frame.
  if (moving.index !== index) setMoving({ index, leaving: reduce ? null : moving.index, dragging: false, moved: true });

  const change = useRef(onIndexChange);
  change.current = onIndexChange;
  /** Where `position` is, or is already heading. */
  const goal = useRef(index);
  /** The same, for the gesture: a second swipe can start before React has drawn the first one's page. */
  const at = useSharedValue(index);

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
    change.current(next);
  }, []);

  useEffect(() => {
    if (goal.current === index) return;
    goal.current = index;
    rest.current = null;
    at.value = index;
    if (reduce) position.value = index;
    else settlePage(position, index, 0, () => { "worklet"; runOnJS(settled)(index); });
  }, [at, index, position, reduce, settled]);
  // On a busy phone the slide can end before React has drawn the page it led to.
  useEffect(() => { if (moving.leaving !== null && rest.current === index) clear(); }, [clear, index, moving.leaving]);

  const origin = useSharedValue(0);
  const from = useSharedValue(index);
  const pan = useMemo(() => {
    const finish = (to: number, velocity: number) => {
      "worklet";
      if (reduce) position.value = to;
      else settlePage(position, to, velocity, () => { "worklet"; runOnJS(settled)(to); });
    };
    return Gesture.Pan()
      .activeOffsetX([-ACTIVE_X, ACTIVE_X])
      .failOffsetY([-FAIL_Y, FAIL_Y])
      .hitSlop({ left: -BACK_EDGE })
      .onStart((event) => {
        origin.value = event.translationX;
        from.value = position.value;
        if (reduce) return;
        cancelAnimation(position);
        runOnJS(dragStarted)();
      })
      .onUpdate((event) => {
        if (!reduce) position.value = dragPage(from.value, at.value, count - 1, (event.translationX - origin.value) / width);
      })
      .onEnd((event) => {
        const next = at.value - Math.sign(event.translationX);
        const go = next >= 0 && next < count && swipeCommits(width, event.translationX, event.velocityX);
        if (go) runOnJS(commit)(next);
        if (go) at.value = next;
        finish(at.value, -event.velocityX / width);
      })
      .onFinalize((_event, success) => {
        if (!success && position.value !== at.value) finish(at.value, 0);
      })
      .withTestId(`${testID}-swipe`);
  }, [at, commit, count, dragStarted, from, origin, position, reduce, settled, testID, width]);

  const shown = new Set([index]);
  if (moving.leaving !== null) shown.add(moving.leaving);
  if (moving.dragging) [index - 1, index + 1].forEach((near) => { if (near >= 0 && near < count) shown.add(near); });
  const span = moving.leaving === null ? 1 : Math.max(1, Math.abs(index - moving.leaving));

  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View style={fill ? styles.fill : undefined} testID={testID} collapsable={false}>
        <EntranceProvider value={entrances && !moving.moved}>
          {[...shown].sort((a, b) => a - b).map((page) => (
            <PageSlot key={page} index={page} position={position} width={width} span={span} selected={page === index} fill={fill}>
              {renderPage(page)}
            </PageSlot>
          ))}
        </EntranceProvider>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, overflow: "hidden" } });
