import React from "react";
import { StyleSheet, Text, TextProps } from "react-native";

import { color, hangingQuote, textStyles, TextVariant } from "@/src/theme";

const TONES = {
  default: color.text,
  secondary: color.textSecondary,
  muted: color.outline,
  primary: color.primary,
  money: color.money,
  keep: color.keep,
  onPrimary: color.onPrimary,
  error: color.error,
  art: color.artText,
  artSecondary: color.artTextSecondary,
} as const;

export type TextTone = keyof typeof TONES;

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: TextTone;
  align?: "left" | "center" | "right";
}

/**
 * Night Volt text. Scales with the system text size; clamp long copy with numberOfLines instead of
 * shrinking it, and give clamped copy its full text through accessibilityLabel. Copy that opens with
 * a quote mark hangs the mark outside the text edge (web).
 */
export function AppText({ variant = "body", tone = "default", align, style, ...rest }: AppTextProps) {
  const headingRole = variant === "title" || variant === "heading";
  const flat = StyleSheet.flatten(style);
  const hang = align === "center" || align === "right" ? null : hangingQuote(rest.children, flat?.fontSize ?? textStyles[variant].fontSize);
  return (
    <Text
      accessibilityRole={headingRole ? "header" : undefined}
      {...rest}
      style={[textStyles[variant], { color: TONES[tone] }, align ? { textAlign: align } : null, styles.base, style, hang]}
    />
  );
}

const styles = StyleSheet.create({ base: { includeFontPadding: false } });
