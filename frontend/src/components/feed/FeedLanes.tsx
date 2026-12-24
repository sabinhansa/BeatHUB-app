import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useState } from "react";
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { PressableScale } from "@/src/components/ui/PressableScale";
import { duration, easing, usePressScale } from "@/src/motion";
import { artShadow, color, feedLayout, layout, spacing, textStyles, weight } from "@/src/theme";

/** The feed's two tabs. Drops (key for_you) is everyone's posts; Following shows posts from profiles the viewer follows. */
export type FeedTab = "for_you" | "following";
type Lane = FeedTab;

export const FEED_LANES: { key: FeedTab; label: string }[] = [
  { key: "for_you", label: "Drops" },
  { key: "following", label: "Following" },
];

interface FeedLanesProps {
  /** Top safe-area inset; the row sits right below the status bar. */
  top: number;
  lane: Lane;
  onLaneChange: (lane: Lane) => void;
  /** Shows a magnifier at the end of the row. */
  onSearch?: () => void;
}

type Frame = { x: number; width: number };

/** Underline width relative to its label. */
const UNDERLINE_RATIO = 0.55;

function LaneTab({ item, selected, onPress, onFrame }: { item: (typeof FEED_LANES)[number]; selected: boolean; onPress: () => void; onFrame: (frame: Frame) => void }) {
  const press = usePressScale();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      onLayout={(event: LayoutChangeEvent) => onFrame({ x: event.nativeEvent.layout.x, width: event.nativeEvent.layout.width })}
      style={styles.lane}
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected }}
      aria-selected={selected}
      testID={`feed-lane-${item.key}`}
    >
      <Animated.View style={press.style}>
        <Text style={[styles.label, selected ? styles.labelOn : styles.labelOff]} numberOfLines={1} maxFontSizeMultiplier={1.5}>
          {item.label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/**
 * The two feed tabs as one quiet row of 14 sp text over the artwork: no pill, box or chip. One shared
 * underline slides between tabs with an ease-in-out move and stretches to the selected label's
 * width, so the indicator is a single object travelling, never three toggling.
 */
export function FeedLanes({ top, lane, onLaneChange, onSearch }: FeedLanesProps) {
  const reduce = useReducedMotion();
  const [frames, setFrames] = useState<Partial<Record<Lane, Frame>>>({});
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const placed = useSharedValue(0);

  const onFrame = useCallback((key: Lane, frame: Frame) => {
    setFrames((current) => {
      const prev = current[key];
      if (prev && prev.x === frame.x && prev.width === frame.width) return current;
      return { ...current, [key]: frame };
    });
  }, []);

  useEffect(() => {
    const frame = frames[lane];
    if (!frame) return;
    const width = frame.width * UNDERLINE_RATIO;
    const left = frame.x + (frame.width - width) / 2;
    if (!placed.value || reduce) {
      x.value = left;
      w.value = width;
      placed.value = 1;
      return;
    }
    const config = { duration: duration.base, easing: easing.move };
    x.value = withTiming(left, config);
    w.value = withTiming(width, config);
  }, [frames, lane, placed, reduce, w, x]);

  const underline = useAnimatedStyle(() => ({ opacity: placed.value, width: w.value, transform: [{ translateX: x.value }] }));

  return (
    <View style={[styles.row, { top, pointerEvents: "box-none" }]} accessibilityRole="tablist" testID="feed-lanes">
      <View style={styles.tabs}>
        {FEED_LANES.map((item) => (
          <LaneTab
            key={item.key}
            item={item}
            selected={item.key === lane}
            onPress={() => onLaneChange(item.key)}
            onFrame={(frame) => onFrame(item.key, frame)}
          />
        ))}
        <Animated.View style={[styles.underline, underline]} testID="feed-lane-underline" />
      </View>
      {onSearch ? (
        <PressableScale onPress={onSearch} accessibilityRole="button" accessibilityLabel="Search" style={styles.search} testID="feed-search">
          <Ionicons name="search" size={layout.headerIcon} color={color.artText} style={artShadow.text} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 20,
    minHeight: feedLayout.laneRowHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  tabs: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  lane: {
    minHeight: layout.minTouch,
    minWidth: layout.minTouch,
    paddingHorizontal: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  search: {
    position: "absolute",
    right: spacing.sm,
    width: layout.minTouch,
    height: layout.minTouch,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    ...textStyles.bodyStrong,
    ...artShadow.text,
  },
  labelOn: { ...weight.semibold, color: color.artText },
  labelOff: { color: color.artTextSecondary },
  underline: {
    position: "absolute",
    left: 0,
    bottom: 6,
    height: feedLayout.laneUnderline.height,
    borderRadius: 1,
    backgroundColor: color.artAccent,
  },
});
