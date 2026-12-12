import React from "react";
import { StyleProp, StyleSheet, View, ViewStyle } from "react-native";

import { IconButton, IconName } from "@/src/components/ui/IconButton";
import { spacing } from "@/src/theme";

export interface RailAction {
  key: string;
  icon: IconName;
  activeIcon?: IconName;
  /** Accessible name, including the count when there is one ("Like, 151"). */
  label: string;
  count?: string | number;
  active?: boolean;
  onPress: () => void;
  /** Bump after a confirmed action (shared, purchased) to pulse the glyph. */
  pulseKey?: number;
  accessibilityHint?: string;
  testID?: string;
}

export interface ActionRailProps {
  actions: readonly RailAction[];
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * The feed's right-side column of bare icons (like, save, share, more), TikTok style. White glyphs
 * with a soft shadow sit straight on the artwork: no discs or boxes. The caller positions it.
 * Motion: each glyph presses to 0.97, crossfades outline to filled when `active` flips, pulses on
 * turning active (the count echoes it as a secondary action) and pulses again whenever the caller
 * bumps `pulseKey` after a confirmed action.
 */
export function ActionRail({ actions, style, testID }: ActionRailProps) {
  return (
    <View style={[styles.rail, style]} testID={testID}>
      {actions.map(({ key, ...action }) => (
        <IconButton key={key} tone="art" size={28} {...action} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { alignItems: "center", gap: spacing.md },
});
