import React, { useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import { AppText } from "@/src/components/ui";
import { color, layout, numericStyle, spacing } from "@/src/theme";

interface LevelSliderProps {
  label: string;
  value: number;
  max?: number;
  step: number;
  onChange: (value: number) => void;
  /** The value as people read it, such as "80%" or "0:12". */
  format: (value: number) => string;
  testID?: string;
}

const KNOB = 20;

/** One labelled level. Drag or tap the line; with a screen reader, swipe up and down. */
export function LevelSlider({ label, value, max = 1, step, onChange, format, testID }: LevelSliderProps) {
  const [width, setWidth] = useState(0);
  const latest = useRef({ width, max, step, onChange });
  latest.current = { width, max, step, onChange };
  const gesture = useMemo(() => {
    const move = (x: number) => {
      const now = latest.current;
      if (now.width <= KNOB) return;
      const share = Math.min(1, Math.max(0, (x - KNOB / 2) / (now.width - KNOB)));
      now.onChange(Math.min(now.max, Math.round((share * now.max) / now.step) * now.step));
    };
    return Gesture.Pan().minDistance(0).runOnJS(true).onBegin((event) => move(event.x)).onUpdate((event) => move(event.x));
  }, []);
  const share = max > 0 ? Math.min(1, value / max) : 0;
  const nudge = (by: number) => onChange(Math.min(max, Math.max(0, value + by)));
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <AppText variant="caption">{label}</AppText>
        <AppText variant="caption" tone="secondary" style={numericStyle}>{format(value)}</AppText>
      </View>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.target}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text: format(value) }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={({ nativeEvent }) => nudge((nativeEvent.actionName === "increment" ? 1 : -1) * Math.max(step, max / 10))}
          testID={testID}
        >
          <View style={styles.track}><View style={[styles.fill, { width: `${share * 100}%` }]} /></View>
          <View style={[styles.knob, { left: share * Math.max(0, width - KNOB) }]} />
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "stretch" },
  head: { flexDirection: "row", justifyContent: "space-between" },
  target: { height: layout.minTouch, justifyContent: "center" },
  track: { height: 4, borderRadius: 2, marginHorizontal: spacing.xs, backgroundColor: color.divider, overflow: "hidden" },
  fill: { height: 4, backgroundColor: color.primary },
  knob: { position: "absolute", width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: color.text },
});
