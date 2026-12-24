import { useCallback, useEffect, useRef } from "react";
import {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { useEntrances } from "./entrance";
import { duration, easing, exit, scale, spring, staggerDelay } from "./tokens";

/**
 * Press feedback: scale to 0.97 while held (no tween while held: it snaps in `instant`),
 * then follows through back to 1 on release.
 */
export function usePressScale(to: number = scale.press) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  const onPressIn = useCallback(() => {
    cancelAnimation(s);
    s.value = withTiming(reduce ? 1 : to, { duration: duration.instant, easing: easing.enter });
  }, [reduce, s, to]);
  const onPressOut = useCallback(() => {
    s.value = withSpring(1, spring.settle);
  }, [s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return { style, onPressIn, onPressOut };
}

/** One-shot success pulse (scale up then settle). Call `pulse()` after a confirmed action. */
export function usePulse(peak: number = scale.pulse) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  const pulse = useCallback(() => {
    if (reduce) return;
    s.value = withSequence(
      withTiming(peak, { duration: duration.pulse * 0.4, easing: easing.enter }),
      withSpring(1, spring.settle),
    );
  }, [peak, reduce, s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return { style, pulse };
}

/**
 * Staggered entrance for list rows / details: fades and rises 8pt with ease-out,
 * delayed by 30ms per index (capped). Use once per mount.
 */
export function useStaggeredEntrance(index: number, opts?: { step?: number; distance?: number; enabled?: boolean }) {
  const reduce = useReducedMotion();
  const allowed = useEntrances();
  const enabled = allowed && (opts?.enabled ?? true);
  const p = useSharedValue(enabled && !reduce ? 0 : 1);
  useEffect(() => {
    if (!enabled || reduce) return;
    p.value = withDelay(
      staggerDelay(index, opts?.step),
      withTiming(1, { duration: duration.base, easing: easing.enter }),
    );
  }, [enabled, index, opts?.step, p, reduce]);
  const distance = opts?.distance ?? 8;
  return useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * distance }],
  }));
}

/** Visibility progress (0..1) with entrance/exit timing: exits are 20% shorter and ease-in. */
export function useVisibility(visible: boolean, enter: number = duration.base) {
  const reduce = useReducedMotion();
  const p = useSharedValue(visible ? 1 : 0);
  useEffect(() => {
    p.value = withTiming(visible ? 1 : 0, {
      duration: reduce ? 0 : visible ? enter : exit(enter),
      easing: visible ? easing.enter : easing.exit,
    });
  }, [enter, p, reduce, visible]);
  return p;
}

/** Popover/dropdown style: scales from 0.95 at the trigger's origin, fades with it. */
export function usePopover(visible: boolean) {
  const p = useVisibility(visible, duration.fast);
  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ scale: scale.popoverFrom + (1 - scale.popoverFrom) * p.value }],
  }));
  return { progress: p, style };
}

/** Icon crossfade between two states with a light blur-like scale dip. Render both icons stacked. */
export function useCrossfade(on: boolean) {
  const p = useVisibility(on, duration.fast);
  const onStyle = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ scale: 0.8 + 0.2 * p.value }] }));
  const offStyle = useAnimatedStyle(() => ({ opacity: 1 - p.value, transform: [{ scale: 1 - 0.2 * p.value }] }));
  return { onStyle, offStyle };
}

/**
 * Pulse whenever `trigger` changes after mount (a counter, or `true` when a toggle turns on).
 * Falsy values never pulse, so `useChangePulse(liked)` confirms a like but not an unlike.
 */
export function useChangePulse(trigger: unknown, peak: number = scale.pulse) {
  const { style, pulse } = usePulse(peak);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (trigger) pulse();
  }, [pulse, trigger]);
  return style;
}
