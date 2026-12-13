import { Tabs } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import Animated, { SharedValue, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { AnimatedTabGlyph, TabGlyphName } from "@/src/components/navigation/TabGlyphs";
import { PressableScale } from "@/src/components/ui/PressableScale";
import { duration, easing, exit } from "@/src/motion";
import { color, layout, textStyles, weight } from "@/src/theme";

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>>[0];

export interface TabSpec {
  /** Route name inside the tab group (e.g. "feed", or "shop" for a folder with its own layout). */
  name: string;
  title: string;
  /** Our own glyph (see TabGlyphs): outline when idle, filled volt when selected. */
  glyph: TabGlyphName;
  testID: string;
}

/**
 * The one tab bar everybody gets: Home, Shop, a centre Create (play) button (rendered by the layout through
 * `center`), Messages and Profile. Saved and drafts live in Profile. Titles are the accessible names;
 * the bar itself shows glyphs only.
 */
export const ARTIST_TABS: readonly TabSpec[] = [
  { name: "feed", title: "Home", glyph: "home", testID: "tab-home" },
  { name: "shop", title: "Shop", glyph: "shop", testID: "tab-shop" },
  { name: "messages", title: "Messages", glyph: "messages", testID: "tab-messages" },
  { name: "profile", title: "Profile", glyph: "profile", testID: "tab-profile" },
];

/** Where the bar puts its centre Create button: after Home and Shop. */
export const ARTIST_CENTER_AFTER = 2;

/** A route matches a spec by name; a folder route without its own layout is named "<name>/index". */
const matches = (routeName: string, spec: TabSpec) => routeName === spec.name || routeName === `${spec.name}/index`;

/** The box every glyph sits in, and the volt dot under the selected glyph. */
export const TAB_ICON_BOX = { width: 44, height: 28 } as const;
export const TAB_DOT = { size: 4, gap: 3 } as const;

/**
 * Compact tab bar: a 48 dp body plus the system inset, split into exactly equal slots (four tabs and
 * the centre play button), each 48 dp+ wide with its glyph centred and no text label (the tab title
 * is the accessible name). The selected glyph crossfades from grey outline to filled volt and a small
 * volt dot pops in under it while the previous tab's dot shrinks and fades out, so selection never
 * depends on colour alone.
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
        accessibilityLabel={options.tabBarAccessibilityLabel ?? (options.tabBarBadge ? `${spec.title}, ${options.tabBarBadge} unread` : spec.title)}
        accessibilityState={{ selected: focused }}
        testID={spec.testID}
        style={[styles.item, slotStyle]}
      >
        <View style={styles.iconBox}>
          <AnimatedTabGlyph name={spec.glyph} focused={focused} size={layout.tabIconSize} color={color.outline} focusedColor={color.primary} cutout={color.canvas} testID={`${spec.testID}-glyph`} />
          {options.tabBarBadge ? <TabBadge value={options.tabBarBadge} testID={`${spec.testID}-badge`} /> : null}
        </View>
        <TabBubble slot={slotOf(i)} active={focused} activeSlot={activeSlot} reduce={reduce} testID={focused ? "tab-indicator" : undefined} />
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
 * The selected-tab dot of one tab. It does not travel: when the selection moves, the old tab's
 * dot shrinks and fades out (ease-in, exit timing) while the new tab's pops in from a smaller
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

/** The size a dot pops in from and shrinks back to. */
const BUBBLE_FROM = 0.2;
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
    justifyContent: "center",
    // Room under the glyph for the dot, mirrored above so the glyph sits on the bar's centre line.
    paddingTop: TAB_DOT.size + TAB_DOT.gap,
    gap: TAB_DOT.gap,
  },
  iconBox: { width: TAB_ICON_BOX.width, height: TAB_ICON_BOX.height, alignItems: "center", justifyContent: "center" },
  // The play button centres on the same line as the glyphs.
  center: { minHeight: layout.tabBarHeight, alignItems: "center", justifyContent: "center" },
  centerBox: { alignItems: "center", justifyContent: "center" },
  badge: {
    position: "absolute",
    top: -2,
    left: TAB_ICON_BOX.width / 2 + layout.tabIconSize / 2 - 7,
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
    width: TAB_DOT.size,
    height: TAB_DOT.size,
    borderRadius: TAB_DOT.size / 2,
    backgroundColor: color.primary,
  },
});
