// BeatHUB theme entry point. Night Volt is the only palette (issue 32); see ./tokens.
// Contract: docs/frontend-architecture.md#night-volt-theme-and-primitives.

import { Platform } from "react-native";

import { color } from "./tokens";

export { avatar, brandFont, brandWeight, color, feedLayout, fontSize, fontWeight, layout, motion, nightVolt, radius, spacing, TYPE_SCALE, weight } from "./tokens";
export type { ColorRole } from "./tokens";
export { fitPostTitle, fitTitle, POST_TITLE_STEPS, textStyles, TITLE_MAX_LINES, TITLE_STEPS, wordmarkStyle, wordmarkTracking } from "./typography";
export type { FittedTitle, TextVariant } from "./typography";
export { contrast, luminance, overBlack } from "./contrast";

/**
 * Legacy role names kept so screens that tasks 2, 3A and 3B have not rebuilt yet render in Night
 * Volt unchanged. Every value maps onto a Night Volt role; the old greens, greys and light palette
 * are retired. New code uses `color`.
 * @deprecated Use `color`.
 */
export const colors = {
  bg: color.canvas,
  bgAlt: color.canvas,
  surface: color.overlay,
  surfaceElevated: color.panel,
  surfaceHigh: color.panel,

  green: color.primary,
  greenDim: color.panel,
  greenBorder: color.primary,
  purple: color.accent,

  text: color.text,
  textSecondary: color.textSecondary,
  textMuted: color.outline,

  danger: color.error,
  success: color.primary,
  warning: color.textSecondary,

  border: color.divider,
  borderStrong: color.outline,
  divider: color.divider,

  onGreen: color.onPrimary,
  black: color.black,
  white: color.white,
} as const;

/** Flat UI: no glow or bloom. A single low elevation separates floating toasts from content. */
export const shadow = {
  card: Platform.select({
    web: { boxShadow: "0 2px 4px rgba(0,0,0,0.3)" },
    default: { elevation: 2, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4 },
  })!,
};
