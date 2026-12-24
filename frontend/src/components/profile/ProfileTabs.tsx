import React, { useState } from "react";
import { LayoutChangeEvent, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { SharedValue, useAnimatedStyle } from "react-native-reanimated";

import { AppText } from "@/src/components/ui";
import { color, layout } from "@/src/theme";

export interface ProfileTabSpec<Key extends string> {
  key: Key;
  label: string;
}

const INDICATOR = 28;

/**
 * Equal-width text tabs with one shared indicator that moves with the pages below, also
 * under the finger, instead of each tab drawing its own underline. Selection also changes weight and tone.
 */
export function ProfileTabs<Key extends string>({ tabs, value, position, onChange }: { tabs: ProfileTabSpec<Key>[]; value: Key; position: SharedValue<number>; onChange: (key: Key) => void }) {
  // The tabs span the screen, so the indicator is in place before the row is measured.
  const { width: screen } = useWindowDimensions();
  const [width, setWidth] = useState(screen);
  const tabWidth = width / Math.max(1, tabs.length);

  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: tabWidth * position.value + (tabWidth - INDICATOR) / 2 }] }), [tabWidth]);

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
      <Animated.View pointerEvents="none" style={[styles.indicator, indicator]} testID="profile-tab-indicator" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignSelf: "stretch" },
  row: { flexDirection: "row" },
  tab: { flex: 1, minHeight: layout.minTouch, alignItems: "center", justifyContent: "center" },
  indicator: { position: "absolute", left: 0, bottom: 0, width: INDICATOR, height: 2, borderRadius: 1, backgroundColor: color.text, zIndex: 1 },
});
