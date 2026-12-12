import React, { useEffect, useState } from "react";
import { LayoutChangeEvent, Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { AppText } from "@/src/components/ui";
import { duration, easing } from "@/src/motion";
import { color, layout } from "@/src/theme";

export interface ProfileTabSpec<Key extends string> {
  key: Key;
  label: string;
}

const INDICATOR = 28;

/**
 * Equal-width text tabs with one shared indicator that moves between them (ease-in-out, base
 * duration) instead of each tab drawing its own underline. Selection also changes weight and tone.
 */
export function ProfileTabs<Key extends string>({ tabs, value, onChange }: { tabs: ProfileTabSpec<Key>[]; value: Key; onChange: (key: Key) => void }) {
  const reduce = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, tabs.findIndex((tab) => tab.key === value));
  const x = useSharedValue(0);
  const tabWidth = width / Math.max(1, tabs.length);

  useEffect(() => {
    if (!width) return;
    const target = tabWidth * index + (tabWidth - INDICATOR) / 2;
    x.value = reduce ? target : withTiming(target, { duration: duration.base, easing: easing.move });
  }, [index, reduce, tabWidth, width, x]);

  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View style={styles.root} accessibilityRole="tablist" onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.row}>
        {tabs.map((tab) => {
          const selected = tab.key === value;
          return (
            <Pressable
              key={tab.key}
              onPress={() => onChange(tab.key)}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected }}
              style={styles.tab}
              testID={`profile-tab-${tab.key}`}
            >
              <AppText variant={selected ? "label" : "bodyStrong"} tone={selected ? "default" : "muted"}>{tab.label}</AppText>
            </Pressable>
          );
        })}
      </View>
      {width ? <Animated.View pointerEvents="none" style={[styles.indicator, indicator]} testID="profile-tab-indicator" /> : null}
      <View style={styles.rule} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignSelf: "stretch" },
  row: { flexDirection: "row" },
  tab: { flex: 1, minHeight: layout.minTouch, alignItems: "center", justifyContent: "center" },
  indicator: { position: "absolute", left: 0, bottom: 0, width: INDICATOR, height: 2, borderRadius: 1, backgroundColor: color.text, zIndex: 1 },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: color.divider },
});
