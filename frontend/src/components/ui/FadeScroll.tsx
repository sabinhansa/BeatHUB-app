import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView, ScrollViewProps, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { duration, easing } from "@/src/motion";
import { color, easedFade, hexToRgb, spacing } from "@/src/theme";

export interface FadeScrollProps extends Omit<ScrollViewProps, "horizontal"> {
  /** The surface the row sits on, so the fade melts into it (canvas by default, `overlay` in sheets). */
  edgeColor?: string;
  /** Reaches the row itself, to scroll it from outside. */
  scrollRef?: React.Ref<ScrollView>;
  children?: React.ReactNode;
}

const FADE_WIDTH = spacing.xl;
/** Scroll distance (dp) treated as "at the edge", so a fade does not flicker on a 1 dp bounce. */
const EDGE_SLACK = 2;

/**
 * A horizontal row (chips, shelves) whose content dissolves under the screen edge instead of being
 * cut by it. An eased fade sits over each end that still has content beyond it and fades away once
 * the row reaches that end, so the overlap reads as "more this way" rather than a clipped label.
 * The fades never take touches. `style` lands on the outer wrapper.
 */
export function FadeScroll({ edgeColor = color.canvas, style, onScroll, onLayout, onContentSizeChange, scrollRef, children, ...rest }: FadeScrollProps) {
  const [box, setBox] = useState({ width: 0, content: 0, x: 0 });
  const latest = useRef(box);
  latest.current = box;
  const start = useSharedValue(0);
  const end = useSharedValue(0);

  const rgb = hexToRgb(edgeColor);
  const startFade = easedFade(rgb, 1, 0);
  const endFade = easedFade(rgb, 0, 1);

  useEffect(() => {
    const overflow = box.content - box.width;
    const timing = { duration: duration.fast, easing: easing.move };
    start.value = withTiming(overflow > EDGE_SLACK && box.x > EDGE_SLACK ? 1 : 0, timing);
    end.value = withTiming(overflow > EDGE_SLACK && box.x < overflow - EDGE_SLACK ? 1 : 0, timing);
  }, [box, end, start]);

  const startStyle = useAnimatedStyle(() => ({ opacity: start.value }));
  const endStyle = useAnimatedStyle(() => ({ opacity: end.value }));

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      // Only the edge state matters, so skip renders while the row scrolls through its middle.
      const prev = latest.current;
      const overflow = prev.content - prev.width;
      const edgeOf = (v: number) => (v <= EDGE_SLACK ? 0 : v >= overflow - EDGE_SLACK ? 2 : 1);
      if (edgeOf(x) !== edgeOf(prev.x)) setBox((b) => ({ ...b, x }));
      onScroll?.(e);
    },
    [onScroll],
  );

  return (
    <View style={[styles.wrap, style]}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        {...rest}
        style={styles.scroll}
        onScroll={handleScroll}
        onLayout={(e: LayoutChangeEvent) => {
          const width = e.nativeEvent.layout.width;
          setBox((b) => (b.width === width ? b : { ...b, width }));
          onLayout?.(e);
        }}
        onContentSizeChange={(w, h) => {
          setBox((b) => (b.content === w ? b : { ...b, content: w }));
          onContentSizeChange?.(w, h);
        }}
      >
        {children}
      </ScrollView>
      <Animated.View style={[styles.fade, styles.start, startStyle]} pointerEvents="none" accessible={false}>
        <LinearGradient {...startFade} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View style={[styles.fade, styles.end, endStyle]} pointerEvents="none" accessible={false}>
        <LinearGradient {...endFade} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "relative" },
  scroll: { flexGrow: 0 },
  fade: { position: "absolute", top: 0, bottom: 0, width: FADE_WIDTH },
  start: { left: 0 },
  end: { right: 0 },
});
