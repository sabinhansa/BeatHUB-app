import React, { useCallback, useEffect, useMemo, useState } from "react";
import { LayoutChangeEvent, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";

import { AppText } from "@/src/components/ui";
import { duration, easing, rubberClamp, scale, spring } from "@/src/motion";
import { color, layout, spacing } from "@/src/theme";

export interface RangeSliderProps {
  label: string;
  min: number;
  max: number;
  step: number;
  value: [number, number];
  onChange: (value: [number, number]) => void;
  format: (value: number) => string;
  /** Colour of the track and the knobs' rims. */
  tint?: string;
  testID?: string;
}

const KNOB = 24;
const TARGET = layout.minTouch;

/**
 * Dual-knob range slider. Knobs stretch 12% along the track while dragged, rubber band a little
 * past the ends and settle back. Each knob is an adjustable control for assistive tech.
 */
export function RangeSlider({ label, min, max, step, value, onChange, format, tint = color.primary, testID }: RangeSliderProps) {
  const [width, setWidth] = useState(0);
  const [live, setLive] = useState(value);
  const reduce = useReducedMotion();
  useEffect(() => setLive(value), [value]);

  const span = max - min;
  const lowX = useSharedValue(0);
  const highX = useSharedValue(0);
  const lowActive = useSharedValue(0);
  const highActive = useSharedValue(0);
  const startX = useSharedValue(0);

  const toX = useCallback((v: number) => (width * (v - min)) / span, [min, span, width]);

  useEffect(() => {
    if (!width) return;
    lowX.value = toX(value[0]);
    highX.value = toX(value[1]);
  }, [highX, lowX, toX, value, width]);

  const commit = useCallback((next: [number, number], final: boolean) => {
    setLive(next);
    if (final) onChange(next);
  }, [onChange]);

  const makePan = useCallback((which: "low" | "high") => {
    const pos = which === "low" ? lowX : highX;
    const active = which === "low" ? lowActive : highActive;
    const other = which === "low" ? highX : lowX;
    const snap = (x: number) => {
      "worklet";
      const raw = min + (Math.min(Math.max(x, 0), width) / Math.max(1, width)) * span;
      return Math.round(raw / step) * step;
    };
    return Gesture.Pan()
      .activeOffsetX([-4, 4])
      .failOffsetY([-16, 16])
      .hitSlop({ top: 10, bottom: 10, left: 10, right: 10 })
      .onBegin(() => {
        startX.value = pos.value;
        active.value = withTiming(1, { duration: reduce ? 0 : duration.instant, easing: easing.enter });
      })
      .onUpdate((e) => {
        const lo = which === "low" ? 0 : other.value;
        const hi = which === "low" ? other.value : width;
        pos.value = rubberClamp(startX.value + e.translationX, lo, hi, 40);
        const v = snap(Math.min(Math.max(pos.value, lo), hi));
        const otherV = snap(other.value);
        runOnJS(commit)(which === "low" ? [v, otherV] : [otherV, v], false);
      })
      .onFinalize(() => {
        const lo = which === "low" ? 0 : other.value;
        const hi = which === "low" ? other.value : width;
        const v = snap(Math.min(Math.max(pos.value, lo), hi));
        const x = (width * (v - min)) / span;
        pos.value = reduce ? x : withSpring(x, spring.ui);
        active.value = withTiming(0, { duration: reduce ? 0 : duration.fast, easing: easing.exit });
        const otherV = snap(other.value);
        runOnJS(commit)(which === "low" ? [v, otherV] : [otherV, v], true);
      });
  }, [commit, highActive, highX, lowActive, lowX, min, reduce, span, startX, step, width]);

  const lowPan = useMemo(() => makePan("low"), [makePan]);
  const highPan = useMemo(() => makePan("high"), [makePan]);

  const lowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: lowX.value - TARGET / 2 }, { scaleX: 1 + (scale.knobStretch - 1) * lowActive.value }],
  }));
  const highStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: highX.value - TARGET / 2 }, { scaleX: 1 + (scale.knobStretch - 1) * highActive.value }],
  }));
  const fill = useAnimatedStyle(() => ({
    left: Math.max(0, lowX.value),
    width: Math.max(0, Math.min(width, highX.value) - Math.max(0, lowX.value)),
  }));

  const nudge = (which: 0 | 1, dir: 1 | -1) => {
    const next: [number, number] = [...value];
    next[which] = Math.min(which === 0 ? value[1] : max, Math.max(which === 0 ? min : value[0], value[which] + dir * step));
    onChange(next);
  };

  return (
    <View testID={testID}>
      <View style={styles.head}>
        <AppText variant="bodyStrong" style={styles.flex}>{label}</AppText>
        <AppText variant="meta" tone="secondary">{format(live[0])} to {format(live[1])}</AppText>
      </View>
      <View style={styles.trackArea} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        <View style={styles.track} />
        <Animated.View style={[styles.fill, { backgroundColor: tint }, fill]} />
        {[lowPan, highPan].map((pan, i) => (
          <GestureDetector key={i} gesture={pan}>
            <Animated.View
              style={[styles.knobTarget, i === 0 ? lowStyle : highStyle]}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={`${label}, ${i === 0 ? "minimum" : "maximum"}`}
              accessibilityValue={{ text: format(value[i]) }}
              accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
              onAccessibilityAction={(e) => nudge(i as 0 | 1, e.nativeEvent.actionName === "increment" ? 1 : -1)}
              testID={testID ? `${testID}-${i === 0 ? "min" : "max"}` : undefined}
            >
              <View style={[styles.knob, { borderColor: tint }]} />
            </Animated.View>
          </GestureDetector>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", marginBottom: spacing.xs },
  trackArea: { height: TARGET, justifyContent: "center", marginHorizontal: KNOB / 2 },
  track: { height: 4, borderRadius: 2, backgroundColor: color.divider },
  fill: { position: "absolute", height: 4, borderRadius: 2 },
  knobTarget: { position: "absolute", left: 0, width: TARGET, height: TARGET, alignItems: "center", justifyContent: "center" },
  knob: { width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: color.text, borderWidth: 2 },
});
