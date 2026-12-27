import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";

import { PressableScale } from "@/src/components/ui/PressableScale";
import { AnimatedIconSwap } from "@/src/components/ui/AnimatedIconSwap";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "link" | "danger" | "money" | "record";
/** `lg` is a legacy alias of `md` (40 dp); nothing in the app is taller. */
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Puts the icon after the label (for "Continue →" style actions). */
  iconAfter?: boolean;
  /** Tints the icon alone, such as the coral mic on a quiet Record button. */
  iconColor?: string;
  fullWidth?: boolean;
  loading?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  /** Deeper press for a launch moment (Welcome): the pill winds up before it fires. */
  pressedScale?: number;
  onPressIn?: () => void;
  testID?: string;
}

const FG: Record<ButtonVariant, string> = {
  primary: color.onPrimary,
  secondary: color.text,
  ghost: color.text,
  link: color.primary,
  danger: color.error,
  money: color.onPrimary,
  record: color.onPrimary,
};

/**
 * Compact TikTok-style pill. `primary` is the volt main action (one per screen), `secondary` a
 * quiet filled pill with no outline, `ghost` plain text, `link` plain volt text (a lone text
 * action) and `danger` plain error text.
 * `money` (buying and paying) and `record` are the two accented main actions.
 * Heights: `md` 40 dp, `sm` 32 dp (`lg` is a legacy alias of `md`). Vertical hit slop lifts every
 * size to the 44 dp touch target.
 */
export function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  icon,
  iconAfter = false,
  iconColor,
  fullWidth = false,
  loading = false,
  disabled = false,
  accessibilityHint,
  style,
  pressedScale,
  onPressIn,
  testID,
}: ButtonProps) {
  const inactive = disabled || loading;
  const fg = FG[variant];
  const height = size === "sm" ? layout.buttonHeightSm : layout.buttonHeight;
  const slop = Math.max(0, (layout.minTouch - height) / 2);
  const handle = () => {
    if (inactive) return;
    onPress?.();
  };
  const iconNode = icon ? <AnimatedIconSwap icon={icon} size={layout.iconSizeSm} color={iconColor ?? fg} /> : null;

  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={handle}
      onPressIn={onPressIn}
      disabled={inactive}
      haptics={variant === "primary" || variant === "money" || variant === "record" ? "light" : "none"}
      pressedScale={pressedScale}
      hitSlop={{ top: slop, bottom: slop }}
      style={[
        styles.base,
        { minHeight: height, paddingHorizontal: size === "sm" ? spacing.md : spacing.lg },
        VARIANT[variant],
        fullWidth && styles.full,
        inactive && styles.inactive,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" accessibilityElementsHidden importantForAccessibility="no" />
      ) : (
        <View style={styles.row}>
          {!iconAfter ? iconNode : null}
          <Text style={[size === "sm" ? styles.labelSm : textStyles.label, styles.label, { color: fg }]} numberOfLines={1}>
            {label}
          </Text>
          {iconAfter ? iconNode : null}
        </View>
      )}
    </PressableScale>
  );
}

const VARIANT: Record<ButtonVariant, ViewStyle> = {
  primary: { backgroundColor: color.primary },
  secondary: { backgroundColor: color.raised },
  ghost: { backgroundColor: color.transparent },
  link: { backgroundColor: color.transparent },
  danger: { backgroundColor: color.transparent },
  money: { backgroundColor: color.money },
  record: { backgroundColor: color.record },
};

const styles = StyleSheet.create({
  base: { minWidth: layout.minTouch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, paddingVertical: spacing.xs },
  // Labels stay on one line: a button that wraps reads as two actions. Long labels truncate.
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, maxWidth: "100%" },
  label: { flexShrink: 1 },
  labelSm: { ...textStyles.label, fontSize: textStyles.caption.fontSize, lineHeight: textStyles.caption.lineHeight },
  full: { alignSelf: "stretch" },
  inactive: { opacity: 0.45 },
});
