import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import Animated, { interpolateColor, useAnimatedStyle } from "react-native-reanimated";

import { PressableScale } from "@/src/components/ui/PressableScale";
import { duration, useVisibility } from "@/src/motion";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  /** "radio" for one-of-many choices, "tab" inside a tablist, "button" for toggles and filters. */
  role?: "button" | "radio" | "tab";
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Compact selectable pill (32 dp, 13 sp, 44 dp touch target). Unselected is a flat panel fill with
 * no border; selected is a volt fill plus a check (or the given icon) so the state never relies on
 * colour alone, and it is exposed as selected/checked to assistive tech.
 */
export function Chip({ label, selected = false, onPress, icon, role = "button", disabled = false, style, testID }: ChipProps) {
  const fg = selected ? color.onPrimary : color.text;
  const glyph = selected ? (icon ?? "checkmark") : icon;
  const state = role === "radio" ? { checked: selected, disabled } : { selected, disabled };
  // The fill crossfades panel to volt (a colour change, not a jump); the check scales in with it.
  const p = useVisibility(selected, duration.fast);
  const fill = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.value, [0, 1], [color.panel, color.primary]) }));
  const check = useAnimatedStyle(() => ({ opacity: icon ? 1 : p.value, transform: [{ scale: icon ? 1 : 0.6 + 0.4 * p.value }] }));
  return (
    <PressableScale
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={state}
      onPress={onPress}
      disabled={disabled}
      haptics={role === "button" ? "none" : "selection"}
      hitSlop={{ top: SLOP, bottom: SLOP }}
      style={[styles.base, selected ? styles.on : styles.off, disabled && styles.disabled, style]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.fill, fill]} pointerEvents="none" />
      <View style={styles.row}>
        {glyph ? (
          <Animated.View style={check}>
            <Ionicons name={glyph} size={14} color={fg} />
          </Animated.View>
        ) : null}
        <Text style={[selected ? styles.labelOn : styles.label, { color: fg }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </PressableScale>
  );
}

const SLOP = (layout.minTouch - layout.buttonHeightSm) / 2;

const styles = StyleSheet.create({
  base: { minHeight: layout.buttonHeightSm, minWidth: layout.minTouch, paddingHorizontal: spacing.md, borderRadius: radius.pill, justifyContent: "center", alignItems: "center" },
  on: { backgroundColor: color.primary },
  off: { backgroundColor: color.panel },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  label: { ...textStyles.bodyStrong, fontSize: textStyles.caption.fontSize, lineHeight: textStyles.caption.lineHeight },
  labelOn: { ...textStyles.label, fontSize: textStyles.caption.fontSize, lineHeight: textStyles.caption.lineHeight },
  fill: { borderRadius: radius.pill },
  disabled: { opacity: 0.45 },
});
