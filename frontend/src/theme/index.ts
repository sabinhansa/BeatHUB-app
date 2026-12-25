import { Platform } from "react-native";

import { color } from "./tokens";

export { avatar, brandFont, brandWeight, color, feedLayout, fontSize, fontWeight, layout, motion, radius, spacing, tabGlyph, TYPE_SCALE, weight } from "./tokens";
export { palette } from "./palette";
export { overlayInks } from "./overlayInks";
export { accent, listingAccent, wordAccent } from "./accents";
export type { AccentName } from "./accents";
export type { ColorRole } from "./tokens";
export { codeFont, codeStyle, fitPostTitle, fitTitle, hangingQuote, numericStyle, POST_TITLE_STEPS, textStyles, TITLE_MAX_LINES, TITLE_STEPS, wordmarkStyle, wordmarkTracking } from "./typography";
export type { FittedTitle, TextVariant } from "./typography";
export { contrast, luminance, overBlack, scrimAlpha } from "./contrast";
export { easedFade, easeInOutSine, hexToRgb } from "./gradients";
export type { EasedGradient } from "./gradients";

/** @deprecated Use the semantic roles in `color`. */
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

/**
 * Flat UI: no glow or bloom. A single low elevation separates floating toasts from content. The
 * shadow is tinted with the slate hue (`color.shadow`), never neutral black, so it reads as depth
 * in the same ink as the surface it falls on.
 */
export const shadow = {
  card: Platform.select({
    web: { boxShadow: "0 2px 6px rgba(2, 6, 10, 0.45)" },
    default: { elevation: 2, shadowColor: color.shadow, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.45, shadowRadius: 6 },
  })!,
};

/**
 * Text and glyph shadow for copy and icons placed straight on artwork (on top of the scrim). Tinted
 * with the shadow ink instead of black. `soft` is the wider shadow behind the double-tap heart.
 */
export const artShadow = {
  text: { textShadowColor: "rgba(2, 6, 10, 0.65)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  soft: { textShadowColor: "rgba(2, 6, 10, 0.4)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 6 },
} as const;

/** A dim, tinted veil behind sheets and over artwork for a paused disc (not a text-protection scrim). */
export const veil = "rgba(2, 6, 10, 0.5)";
