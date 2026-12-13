import React, { useEffect, useRef } from "react";
import { StyleProp, ViewStyle } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { easing } from "@/src/motion";

export interface GlideFillProps {
  /** 0..1. */
  progress: number;
  /** How often `progress` updates (ms). The fill tweens across each interval so it moves every frame. */
  tickMs: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * The filled part of a progress line. Players report their position a few times a second; stepping
 * the width on each report reads as a 1 to 4 fps stutter. GlideFill tweens linearly from one report
 * to the next, so the line moves on every display frame (60 fps, never under 24). A backward jump
 * (restart, seek) snaps, and Reduce Motion keeps the plain steps.
 */
export function GlideFill({ progress, tickMs, style, testID }: GlideFillProps) {
  const reduce = useReducedMotion();
  const p = useSharedValue(progress);
  const last = useRef(progress);

  useEffect(() => {
    const next = Math.max(0, Math.min(1, progress));
    if (reduce || next < last.current) {
      cancelAnimation(p);
      p.value = next;
    } else {
      p.value = withTiming(next, { duration: tickMs, easing: easing.linear });
    }
    last.current = next;
  }, [p, progress, reduce, tickMs]);
  useEffect(() => () => cancelAnimation(p), [p]);

  const fill = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return <Animated.View style={[style, fill]} testID={testID} />;
}
