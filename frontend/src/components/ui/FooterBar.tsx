import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { StyleProp, StyleSheet, View, ViewStyle } from "react-native";

import { color, easedFade, hexToRgb, layout, spacing } from "@/src/theme";

const FADE_HEIGHT = 24;
const FADE = easedFade(hexToRgb(color.canvas), 0, 1);

/**
 * The pinned bar for a screen's main action. Content scrolling underneath dissolves into it through
 * an eased fade, so it needs no rule across the screen.
 */
export function FooterBar({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return (
    <View style={[styles.bar, style]} testID={testID}>
      <LinearGradient {...FADE} style={styles.fade} pointerEvents="none" />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.sm, backgroundColor: color.canvas },
  fade: { position: "absolute", left: 0, right: 0, top: -FADE_HEIGHT, height: FADE_HEIGHT },
});
