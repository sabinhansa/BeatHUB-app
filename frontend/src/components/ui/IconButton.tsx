import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleProp, StyleSheet, Text, ViewStyle } from "react-native";
import Animated from "react-native-reanimated";

import { AnimatedIconSwap } from "@/src/components/ui/AnimatedIconSwap";
import { PressableScale } from "@/src/components/ui/PressableScale";
import { HapticKind, useChangePulse } from "@/src/motion";
import { color, layout, textStyles } from "@/src/theme";

export type IconName = keyof typeof Ionicons.glyphMap;

export interface IconButtonProps {
  icon: IconName;
  /** Glyph shown while `active` (usually the filled variant). */
  activeIcon?: IconName;
  /** Accessible name. Required: the glyph alone says nothing to a screen reader. */
  label: string;
  onPress?: () => void;
  /** Tiny count under the glyph (likes, saves). Decorative: include it in `label` too. */
  count?: string | number;
  /** Toggle state (liked, saved). Exposed as selected and tinted volt. */
  active?: boolean;
  /** Glyph size in dp, 24 to 28. The touch target stays at least 44 dp either way. */
  size?: number;
  /** "art" draws white glyphs with a soft shadow for use over artwork. */
  tone?: "default" | "secondary" | "art";
  disabled?: boolean;
  accessibilityHint?: string;
  /** Spoken value, such as a count ("151 likes"). */
  accessibilityValue?: string;
  /** Square touch target in dp. At least 44; the feed rail uses 48. */
  targetSize?: number;
  /**
   * Change this (a counter) to pulse the glyph after a confirmed action. Turning `active` on pulses
   * on its own, so a like or save confirms itself.
   */
  pulseKey?: number;
  haptics?: HapticKind;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const TINT = { default: color.text, secondary: color.textSecondary, art: color.artText } as const;

/**
 * A bare glyph with no container (TikTok style), a 44 dp touch target and an optional 11 sp count
 * beneath. Selection shows as the filled glyph plus volt, so it never relies on colour alone.
 */
export function IconButton({
  icon,
  activeIcon,
  label,
  onPress,
  count,
  active,
  size = layout.iconSize,
  tone = "default",
  disabled = false,
  accessibilityHint,
  accessibilityValue,
  targetSize = layout.minTouch,
  pulseKey,
  haptics = "light",
  style,
  testID,
}: IconButtonProps) {
  const target = Math.max(layout.minTouch, targetSize);
  const tint = active ? color.primary : TINT[tone];
  const shadow = tone === "art" ? styles.shadow : null;
  const activePulse = useChangePulse(active === true);
  const keyPulse = useChangePulse(pulseKey);
  // Secondary action: the count follows the glyph with a smaller, later echo of its pulse.
  const countPulse = useChangePulse(active === true, 1.06);
  const handle = () => {
    if (disabled) return;
    onPress?.();
  };
  return (
    <PressableScale
      testID={testID}
      onPress={handle}
      disabled={disabled}
      haptics={haptics}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityValue={accessibilityValue ? { text: accessibilityValue } : undefined}
      accessibilityState={active === undefined ? { disabled } : { selected: active, disabled }}
      style={[styles.base, { minWidth: target, minHeight: target }, disabled && styles.disabled, style]}
    >
      <Animated.View style={activePulse}>
        <Animated.View style={keyPulse}>
          <AnimatedIconSwap icon={active && activeIcon ? activeIcon : icon} size={size} color={tint} style={shadow} />
        </Animated.View>
      </Animated.View>
      {count !== undefined ? (
        <Animated.View style={countPulse}>
          <Text style={[styles.count, { color: tone === "art" ? color.artText : color.textSecondary }, shadow]} numberOfLines={1}>
            {count}
          </Text>
        </Animated.View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { minWidth: layout.minTouch, minHeight: layout.minTouch, alignItems: "center", justifyContent: "center", gap: 2 },
  count: { ...textStyles.count, textAlign: "center" },
  shadow: { textShadowColor: "rgba(0, 0, 0, 0.6)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1 },
  disabled: { opacity: 0.45 },
});
