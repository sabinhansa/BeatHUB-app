import React, { useEffect, useState } from "react";
import { LayoutChangeEvent, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import Animated, {
  interpolateColor,
  SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { PressableScale } from "@/src/components/ui/PressableScale";
import { duration, easing, scale } from "@/src/motion";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  testID?: string;
}

export interface SegmentedProps<T extends string> {
  /** Names the group for assistive tech. */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * A compact one-of-many switch (32 dp segments in a 36 dp pill). One shared white indicator slides
 * between segments with ease-in-out and stretches 12% along its travel; each label's colour follows
 * the indicator, so the selected text is always dark on white. Exposed as a radiogroup. Each segment
 * keeps a 44 dp touch target.
 */
export function Segmented<T extends string>({ label, options, value, onChange, style, testID }: SegmentedProps<T>) {
  const reduce = useReducedMotion();
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const [width, setWidth] = useState(0);
  const pos = useSharedValue(index);
  const stretch = useSharedValue(1);

  useEffect(() => {
    if (reduce) {
      pos.value = index;
      return;
    }
    pos.value = withTiming(index, { duration: duration.base, easing: easing.move });
    stretch.value = withSequence(
      withTiming(scale.knobStretch, { duration: duration.base / 2, easing: easing.move }),
      withTiming(1, { duration: duration.base / 2, easing: easing.move }),
    );
  }, [index, pos, reduce, stretch]);

  const segment = options.length > 0 ? (width - TRACK_PAD * 2) / options.length : 0;
  const indicator = useAnimatedStyle(() => ({
    width: segment,
    transform: [{ translateX: pos.value * segment }, { scaleX: stretch.value }],
  }));

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.track, style]} testID={testID} onLayout={onLayout}>
      {width > 0 ? <Animated.View pointerEvents="none" style={[styles.indicator, indicator]} /> : null}
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <PressableScale
            key={o.value}
            onPress={() => onChange(o.value)}
            haptics={on ? "none" : "selection"}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ checked: on }}
            hitSlop={{ top: SLOP, bottom: SLOP }}
            testID={o.testID}
            style={[styles.segment, on && width === 0 && styles.on]}
          >
            <SegmentLabel text={o.label} index={i} on={on} pos={pos} />
          </PressableScale>
        );
      })}
    </View>
  );
}

function SegmentLabel({ text, index, on, pos }: { text: string; index: number; on: boolean; pos: SharedValue<number> }) {
  const tint = useAnimatedStyle(() => {
    const near = Math.max(0, 1 - Math.abs(pos.value - index));
    return { color: interpolateColor(near, [0, 1], [color.textSecondary, color.canvas]) };
  });
  return (
    <Animated.Text style={[on ? textStyles.label : textStyles.bodyStrong, tint]} numberOfLines={1}>
      {text}
    </Animated.Text>
  );
}

const TRACK_PAD = 2;
/** Vertical hit slop that lifts a 32 dp segment inside the 2 dp track padding to 44 dp. */
const SLOP = (layout.minTouch - layout.buttonHeightSm) / 2;

const styles = StyleSheet.create({
  track: { flexDirection: "row", padding: TRACK_PAD, borderRadius: radius.pill, backgroundColor: color.panel },
  indicator: {
    position: "absolute",
    top: TRACK_PAD,
    bottom: TRACK_PAD,
    left: TRACK_PAD,
    borderRadius: radius.pill,
    backgroundColor: color.text,
  },
  segment: {
    flex: 1,
    minHeight: layout.buttonHeightSm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  on: { backgroundColor: color.text },
});
