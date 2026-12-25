import React from "react";
import { ScrollView, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import type { Edge } from "react-native-safe-area-context";

import { SafeArea } from "./SafeArea";

import { color, layout, spacing } from "@/src/theme";

export interface ScreenProps {
  children: React.ReactNode;
  /** Scrolls the content. Leave off for screens that manage their own lists. */
  scroll?: boolean;
  /** Safe-area edges to pad. Tab screens use ["top"]; the tab bar owns the bottom inset. */
  edges?: Edge[];
  /** Adds the standard horizontal gutter and vertical rhythm. */
  padded?: boolean;
  /** Pins content (usually the primary action) to the bottom, outside the scroll area. */
  footer?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Night Volt page: canvas background, safe area and an optional pinned footer. */
export function Screen({ children, scroll = false, edges = ["top", "bottom"], padded = true, footer, contentStyle, testID }: ScreenProps) {
  const pad = padded ? styles.padded : null;
  return (
    <SafeArea style={styles.root} edges={edges} testID={testID}>
      {scroll ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[pad, styles.grow, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, pad, contentStyle]}>{children}</View>
      )}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeArea>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  padded: { paddingHorizontal: layout.gutter, paddingVertical: spacing.md, gap: spacing.md },
  footer: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.xs },
});
