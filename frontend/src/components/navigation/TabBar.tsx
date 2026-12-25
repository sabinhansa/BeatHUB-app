import { Tabs } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import Animated, { SharedValue, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { PressableScale } from "@/src/components/ui/PressableScale";
import { duration, easing, exit } from "@/src/motion";
import { color, layout, textStyles, weight } from "@/src/theme";

import { TabAvatar, TabGlyph, TabPerson } from "./TabGlyphs";
import type { TabGlyphName } from "./tabGlyphShapes";

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>>[0];

export interface TabSpec {
  /** Route name inside the tab group (e.g. "feed", or "shop" for a folder with its own layout). */
  name: string;
  title: string;
  /** Our own drawing for the tab, or the person's photo. */
  icon: TabGlyphName | "avatar";
  testID: string;
}

/**
 * The one tab bar everybody gets (TikTok layout): Home, Shop, a centre Create button (rendered by the layout through
 * `center`), Messages and Profile. Saved and drafts live in Profile.
 */
export const ARTIST_TABS: readonly TabSpec[] = [
  { name: "feed", title: "Home", icon: "home", testID: "tab-home" },
  { name: "shop", title: "Shop", icon: "shop", testID: "tab-shop" },
  { name: "messages", title: "Messages", icon: "messages", testID: "tab-messages" },
  { name: "profile", title: "Profile", icon: "avatar", testID: "tab-profile" },
];

/** Where the bar puts its centre Create button: after Home and Shop. */
export const ARTIST_CENTER_AFTER = 2;

const NOBODY: TabPerson = { name: "Profile", seed: "profile" };

/** A route matches a spec by name; a folder route without its own layout is named "<name>/index". */
const matches = (routeName: string, spec: TabSpec) => routeName === spec.name || routeName === `${spec.name}/index`;

/** The active indicator: a Material 3 style pill behind the selected icon. */
export const TAB_PILL = { width: 56, height: 30, top: 6 } as const;

/**
 * Thin tab bar: a 52 dp body plus the system inset, split into exactly equal slots (four tabs and
 * the centre Create button), each 48 dp+ wide with its icon and label centred. The selected tab
 * sits on a pill (Material 3 style) that pops in under it while the previous tab's pill shrinks and
 * fades out, never sliding or bouncing; its icon crossfades from slate to
 * lit blue and the label turns white and semibold, so selection never depends on colour alone.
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
  badges,
  person = NOBODY,
}: TabBarProps & { /** Whose photo the Profile tab shows. */ person?: TabPerson; /** Counts by tab name. Zero shows nothing. */ badges?: Record<string, number>; specs: readonly TabSpec[]; center?: React.ReactNode; centerAfter?: number }) {
  const reduce = useReducedMotion();
  const [rowWidth, setRowWidth] = useState(0);
  const slotCount = specs.length + (center ? 1 : 0);
  const slotWidth = rowWidth > 0 ? rowWidth / slotCount : 0;
  const focusedName = state.routes[state.index]?.name;
  const focusedSpec = specs.find((s) => focusedName !== undefined && matches(focusedName, s));
  /** Slot index of a spec: tabs before the centre keep their index, the rest move one along. */
  const slotOf = useCallback((specIndex: number) => (center && specIndex >= centerAfter ? specIndex + 1 : specIndex), [center, centerAfter]);
  const focusedSlot = focusedSpec ? slotOf(specs.indexOf(focusedSpec)) : -1;

  /**
   * The slot whose bubble is showing, on the UI thread. A press sets it before navigating, so the old
   * bubble leaves and the new one arrives at once even while the next screen mounts; the focus
   * effect keeps it in step with any other change of tab.
   */
  const activeSlot = useSharedValue(focusedSlot);
  useEffect(() => {
    activeSlot.value = focusedSlot;
  }, [activeSlot, focusedSlot]);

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
    const badge = badges?.[spec.name] || options.tabBarBadge;
    const onPress = () => {
      const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
      if (focused || event.defaultPrevented) return;
      activeSlot.value = slotOf(i);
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
        accessibilityLabel={options.tabBarAccessibilityLabel ?? (badge ? `${spec.title}, ${badge} unread` : spec.title)}
        accessibilityState={{ selected: focused }}
        testID={spec.testID}
        style={[styles.item, slotStyle]}
      >
        <View style={styles.iconBox}>
          <TabBubble slot={slotOf(i)} active={focused} activeSlot={activeSlot} reduce={reduce} testID={focused ? "tab-indicator" : undefined} />
          {spec.icon === "avatar" ? (
            <TabAvatar person={person} size={layout.tabIconSize} testID={`${spec.testID}-avatar`} />
          ) : (
            <TabGlyph name={spec.icon} focused={focused} size={layout.tabIconSize} />
          )}
          {badge ? <TabBadge value={badge} testID={`${spec.testID}-badge`} /> : null}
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
        {items}
      </View>
    </View>
  );
}

/**
 * The selected-tab bubble of one tab. It does not travel: when the selection moves, the old tab's
 * bubble shrinks and fades out (ease-in, exit timing) while the new tab's pops in from a smaller
 * size (ease-out), with no overshoot. Reduce Motion switches it with no animation.
 */
function TabBubble({ slot, active, activeSlot, reduce, testID }: { slot: number; active: boolean; activeSlot: SharedValue<number>; reduce: boolean; testID?: string }) {
  // Starts from the focus React already knows, never from `activeSlot.value`: reading a shared
  // value during render warns and can block on the UI thread.
  const on = useSharedValue(active ? 1 : 0);
  useAnimatedReaction(
    () => activeSlot.value === slot,
    (active, previous) => {
      if (previous === null || active === previous) return;
      if (reduce) on.value = active ? 1 : 0;
      else if (active) on.value = withTiming(1, { duration: BUBBLE_IN_MS, easing: easing.enter });
      else on.value = withTiming(0, { duration: BUBBLE_OUT_MS, easing: easing.exit });
    },
    [reduce, slot],
  );
  const style = useAnimatedStyle(() => ({
    opacity: on.value,
    transform: [{ scaleX: BUBBLE_FROM + (1 - BUBBLE_FROM) * on.value }, { scaleY: BUBBLE_FROM + (1 - BUBBLE_FROM) * on.value }],
  }));
  return <Animated.View pointerEvents="none" style={[styles.indicator, style]} testID={testID} />;
}

/** The size a bubble pops in from and shrinks back to. */
const BUBBLE_FROM = 0.6;
/**
 * Bubble timings, worked out on the JS thread. The reaction above runs on the UI thread, where
 * calling a plain JS helper such as `exit()` throws and crashes the app on iOS and Android
 * (web runs worklets as plain JS, so it never showed there). Worklets may only read constants.
 */
const BUBBLE_IN_MS = duration.base;
const BUBBLE_OUT_MS = exit(duration.base);

/** Unread count on a tab (Messages): a small cyan dot with the count, pinned to the glyph's corner. */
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
    left: TAB_PILL.width / 2 + layout.tabIconSize / 2 - 6,
    // Round for one digit: 8 dp of content between 4 dp of padding each side.
    minWidth: 8,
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
    top: 0,
    left: 0,
    width: TAB_PILL.width,
    height: TAB_PILL.height,
    borderRadius: TAB_PILL.height / 2,
    // A subtle cyan surface behind the selected glyph.
    backgroundColor: color.selectedIconBackground,
  },
});
