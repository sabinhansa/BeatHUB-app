import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated";

import { AnimatedIconSwap } from "@/src/components/ui/AnimatedIconSwap";
import { PressableScale } from "@/src/components/ui/PressableScale";
import { duration, easing, exit, scale } from "@/src/motion";
import { color, layout, textStyles, weight } from "@/src/theme";

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>>[0];

export interface TabSpec {
  /** Route name inside the tab group (e.g. "feed", or "shop" for a folder with its own layout). */
  name: string;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconFocused: keyof typeof Ionicons.glyphMap;
  testID: string;
}

/**
 * The one tab bar everybody gets (TikTok layout): Home, Shop, a centre Create button (rendered by the layout through
 * `center`), Messages and Profile. Saved and drafts live in Profile.
 */
export const ARTIST_TABS: readonly TabSpec[] = [
  { name: "feed", title: "Home", icon: "home-outline", iconFocused: "home", testID: "tab-home" },
  { name: "shop", title: "Shop", icon: "bag-handle-outline", iconFocused: "bag-handle", testID: "tab-shop" },
  { name: "messages", title: "Messages", icon: "chatbubble-ellipses-outline", iconFocused: "chatbubble-ellipses", testID: "tab-messages" },
  { name: "profile", title: "Profile", icon: "person-outline", iconFocused: "person", testID: "tab-profile" },
];

/** Where the bar puts its centre Create button: after Home and Shop. */
export const ARTIST_CENTER_AFTER = 2;

/** A route matches a spec by name; a folder route without its own layout is named "<name>/index". */
const matches = (routeName: string, spec: TabSpec) => routeName === spec.name || routeName === `${spec.name}/index`;

/** The active indicator: a Material 3 style pill behind the selected icon. */
export const TAB_PILL = { width: 56, height: 30, top: 6 } as const;

/**
 * Thin tab bar: a 52 dp body plus the system inset, split into exactly equal slots (four tabs and
 * the centre Create button), each 48 dp+ wide with its icon and label centred. The selected tab
 * sits on one shared pill (Material 3 / iOS 26 style) that slides between slots with an ease-in-out
 * move and stretches slightly along its travel, never bouncing; its icon crossfades from outline to
 * filled volt and the label turns white and semibold, so selection never depends on colour alone.
 * Tabs render in `specs` order; `center` sits after `centerAfter` tabs. Exposed as a tablist; owns
 * the bottom safe-area inset.
 */
export function NightVoltTabBar({
  state,
  descriptors,
  navigation,
  insets,
  specs,
  center,
  centerAfter = 1,
}: TabBarProps & { specs: readonly TabSpec[]; center?: React.ReactNode; centerAfter?: number }) {
  const reduce = useReducedMotion();
  const [rowWidth, setRowWidth] = useState(0);
  const slotCount = specs.length + (center ? 1 : 0);
  const slotWidth = rowWidth > 0 ? rowWidth / slotCount : 0;
  const focusedName = state.routes[state.index]?.name;
  const focusedSpec = specs.find((s) => focusedName !== undefined && matches(focusedName, s));
  /** Slot index of a spec: tabs before the centre keep their index, the rest move one along. */
  const slotOf = useCallback((specIndex: number) => (center && specIndex >= centerAfter ? specIndex + 1 : specIndex), [center, centerAfter]);
  const focusedSlot = focusedSpec ? slotOf(specs.indexOf(focusedSpec)) : -1;

  const x = useSharedValue(0);
  const stretch = useSharedValue(1);
  const shown = useSharedValue(0);
  /** The slot the pill is on or travelling to, so a press and the focus change never start the same slide twice. */
  const target = useRef(-1);

  /**
   * Slides the pill to a slot. A press calls it before navigating, so the pill leaves at once on the
   * UI thread even while the next screen mounts (a cold tab used to hold the JS thread and the pill
   * then jumped late); the focus effect below calls it too and settles any other change of tab.
   */
  const slideTo = useCallback(
    (slot: number) => {
      if (slot === target.current || slotWidth <= 0) return;
      const from = target.current;
      target.current = slot;
      const to = slot * slotWidth + (slotWidth - TAB_PILL.width) / 2;
      if (reduce || from < 0) {
        x.value = to;
      } else {
        // Shared layout move: ease-in-out, a little longer for longer trips so a jump across the bar
        // still reads as a slide, stretching along the travel and settling back, no overshoot.
        const span = Math.min(1, (Math.abs(slot - from) - 1) / Math.max(1, slotCount - 2));
        const ms = Math.round(duration.base + (duration.slow - duration.base) * span);
        x.value = withTiming(to, { duration: ms, easing: easing.move });
        stretch.value = withSequence(
          withTiming(1 + (scale.knobStretch - 1) * 1.5, { duration: ms / 2, easing: easing.move }),
          withTiming(1, { duration: ms / 2, easing: easing.move }),
        );
      }
      shown.value = withTiming(1, { duration: duration.fast, easing: easing.enter });
    },
    [reduce, shown, slotCount, slotWidth, stretch, x],
  );

  useEffect(() => {
    if (focusedSlot < 0 || slotWidth <= 0) {
      target.current = -1;
      shown.value = withTiming(0, { duration: exit(duration.fast), easing: easing.exit });
      return;
    }
    slideTo(focusedSlot);
  }, [focusedSlot, shown, slideTo, slotWidth]);

  // A new width (rotation, split screen) moves the pill under its slot without a slide.
  useEffect(() => {
    if (slotWidth > 0 && target.current >= 0) x.value = target.current * slotWidth + (slotWidth - TAB_PILL.width) / 2;
  }, [slotWidth, x]);

  const indicator = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: x.value }, { scaleX: stretch.value }],
  }));

  const onRowLayout = useCallback((e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    setRowWidth((prev) => (Math.abs(prev - width) < 0.5 ? prev : width));
  }, []);

  // Exactly equal slots once the row is measured; equal flex shares until then.
  const slotStyle = slotWidth > 0 ? { width: slotWidth, flexGrow: 0, flexShrink: 0 } : styles.slotFlex;
  const centerNode = center ? <View key="__center" style={[styles.center, slotStyle]} testID="tab-slot-center"><View style={styles.centerBox}>{center}</View></View> : null;

  const items: React.ReactNode[] = [];
  specs.forEach((spec, i) => {
    if (centerNode && i === centerAfter) items.push(centerNode);
    const route = state.routes.find((r) => matches(r.name, spec));
    if (!route) {
      // Keep the slot so the others stay put.
      items.push(<View key={`__empty-${spec.name}`} style={[styles.item, slotStyle]} />);
      return;
    }
    const focused = focusedSpec?.name === spec.name;
    const { options } = descriptors[route.key];
    const onPress = () => {
      const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
      if (focused || event.defaultPrevented) return;
      slideTo(slotOf(i));
      navigation.navigate(route.name, route.params);
    };
    const onLongPress = () => navigation.emit({ type: "tabLongPress", target: route.key });
    items.push(
      <PressableScale
        key={route.key}
        onPress={onPress}
        onLongPress={onLongPress}
        haptics={focused ? "none" : "selection"}
        accessibilityRole="tab"
        accessibilityLabel={options.tabBarAccessibilityLabel ?? (options.tabBarBadge ? `${spec.title}, ${options.tabBarBadge} unread` : spec.title)}
        accessibilityState={{ selected: focused }}
        testID={spec.testID}
        style={[styles.item, slotStyle]}
      >
        <View style={styles.iconBox}>
          <AnimatedIconSwap icon={focused ? spec.iconFocused : spec.icon} size={layout.tabIconSize} color={focused ? color.primary : color.outline} />
          {options.tabBarBadge ? <TabBadge value={options.tabBarBadge} testID={`${spec.testID}-badge`} /> : null}
        </View>
        <Text style={[styles.label, focused && styles.labelOn, { color: focused ? color.text : color.outline }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {spec.title}
        </Text>
      </PressableScale>,
    );
  });
  if (centerNode && centerAfter >= specs.length) items.push(centerNode);

  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]} accessibilityRole="tablist">
      <View style={styles.row} onLayout={onRowLayout} testID="tab-row">
        <Animated.View pointerEvents="none" style={[styles.indicator, indicator]} testID="tab-indicator" />
        {items}
      </View>
    </View>
  );
}

/** Unread count on a tab (Messages): a small volt dot with the count, pinned to the glyph's corner. */
function TabBadge({ value, testID }: { value: string | number; testID?: string }) {
  const n = typeof value === "number" && value > 9 ? "9+" : String(value);
  return (
    <View style={styles.badge} testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={styles.badgeText} maxFontSizeMultiplier={1.2}>{n}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: color.canvas,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.divider,
  },
  row: { flexDirection: "row" },
  slotFlex: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  item: {
    minHeight: layout.tabBarHeight,
    minWidth: 48,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: TAB_PILL.top,
    gap: 1,
  },
  // The icon sits in a box the size of the pill, so icon, pill and label share one centre line.
  iconBox: { width: TAB_PILL.width, height: TAB_PILL.height, alignItems: "center", justifyContent: "center" },
  // The Create slot has the same box as a tab (pill top inset, pill, gap, one label line) and
  // centres the button in it, so the button lines up with the tabs' icon-and-label stacks.
  center: { minHeight: layout.tabBarHeight, alignItems: "center", justifyContent: "flex-start", paddingTop: TAB_PILL.top },
  centerBox: { height: TAB_PILL.height + 1 + (textStyles.tab.lineHeight ?? 14), alignItems: "center", justifyContent: "center" },
  label: { ...textStyles.tab, textAlign: "center" },
  labelOn: { ...weight.semibold },
  badge: {
    position: "absolute",
    top: 0,
    left: TAB_PILL.width / 2 + layout.tabIconSize / 2 - 8,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.primary,
    borderWidth: 2,
    borderColor: color.canvas,
    boxSizing: "content-box",
  },
  badgeText: { ...textStyles.count, ...weight.semibold, lineHeight: 12, color: color.onPrimary },
  indicator: {
    position: "absolute",
    top: TAB_PILL.top,
    left: 0,
    width: TAB_PILL.width,
    height: TAB_PILL.height,
    borderRadius: TAB_PILL.height / 2,
    // Volt at low alpha: a quiet surface under the volt filled icon (contrast holds on canvas).
    backgroundColor: "rgba(204, 255, 0, 0.16)",
  },
});
