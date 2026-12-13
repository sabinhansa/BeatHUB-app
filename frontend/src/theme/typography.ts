import { Platform, type TextStyle } from "react-native";

import { brandFont, brandWeight, fontSize, weight } from "./tokens";

// TikTok density (issue 39). One family (the system sans), three weights, nothing above 17 sp.
// Sizes are in sp and scale with the system text size. Never set allowFontScaling={false} on
// readable copy; long copy clamps instead (see fitTitle) and the full text lives in the post hub.
// No all-caps: emphasis comes from weight, never from uppercase or letter spacing.

export const textStyles = {
  /** Screen titles in slim headers. The largest text in the app. */
  title: { ...weight.semibold, fontSize: fontSize.xl, lineHeight: 22 },
  /** Post titles, usernames, section and sheet headings. */
  heading: { ...weight.semibold, fontSize: fontSize.lg, lineHeight: 20 },
  /** Sheet and list row labels (post hub, settings): 15 sp regular. */
  row: { ...weight.regular, fontSize: fontSize.lg, lineHeight: 20 },
  body: { ...weight.regular, fontSize: fontSize.md, lineHeight: 19 },
  bodyStrong: { ...weight.medium, fontSize: fontSize.md, lineHeight: 19 },
  /** Button and chip labels. */
  label: { ...weight.semibold, fontSize: fontSize.md, lineHeight: 18 },
  /** Captions and short supporting lines. */
  caption: { ...weight.regular, fontSize: fontSize.base, lineHeight: 17 },
  /** Secondary metadata. Medium, not regular: at 12 sp a regular stroke reads thin on the dark canvas. */
  meta: { ...weight.medium, fontSize: fontSize.sm, lineHeight: 16 },
  /** Counts under icons and tiny badges. */
  count: { ...weight.medium, fontSize: fontSize.xs, lineHeight: 14 },
  /** Tab bar labels (PM review: 11 sp). */
  tab: { ...weight.medium, fontSize: fontSize.xs, lineHeight: 14 },
  /** Feed post title. Long titles step down to 14 sp through fitPostTitle. */
  postTitle: { ...weight.semibold, fontSize: fontSize.post, lineHeight: 21 },
} satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof textStyles;

/**
 * The BeatHUB wordmark (launch lockup only). A logotype, so it is not an AppText variant and is
 * excluded from text scaling and from the type scale.
 */
export const wordmarkStyle = { fontFamily: brandFont, fontWeight: brandWeight, fontSize: 32, lineHeight: 38, letterSpacing: -1.4 } satisfies TextStyle;

/**
 * Codes (sign-in code digits, order numbers): the platform monospace, which draws a slashed zero
 * on iOS (Menlo) and on the web (`slashed-zero`), so a 0 never reads as an O. Like the wordmark this
 * is not a copy face: it is kept out of `textStyles`, which stay on the one system sans.
 * Android's monospace has no slashed zero; tabular digits still keep codes aligned there.
 */
export const codeFont: string = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: 'ui-monospace, "SF Mono", Menlo, "Roboto Mono", Consolas, monospace',
});

/** Spread into any style that shows a code: `{ ...codeStyle }`. Keeps the size and weight it lands on. */
export const codeStyle = {
  fontFamily: codeFont,
  fontVariant: (Platform.OS === "web" ? "tabular-nums slashed-zero" : ["tabular-nums"]) as TextStyle["fontVariant"],
} satisfies TextStyle;

/**
 * Prices, timers and counts: tabular figures so changing digits do not jitter, and a slashed zero on
 * the web. Same sans family as the copy around them.
 */
export const numericStyle = {
  fontVariant: (Platform.OS === "web" ? "tabular-nums slashed-zero" : ["tabular-nums"]) as TextStyle["fontVariant"],
} satisfies TextStyle;

/** Opening quote marks that hang outside the text block. */
const OPENING_QUOTES = /^[\u201C\u2018\u201E\u00AB"']/;
/** How far an opening quote hangs, as a share of the font size (the mark's advance in the system sans). */
const QUOTE_HANG = 0.42;

/**
 * Hanging punctuation: when copy opens with a quote mark, pull the first line left by the mark's
 * width so the letters, not the mark, line up with the text edge above and below. Web only (CSS
 * `text-indent`); native Text has no first-line indent, so it keeps the plain alignment there.
 */
export function hangingQuote(children: unknown, fontSize: number): TextStyle | null {
  if (Platform.OS !== "web") return null;
  const first = Array.isArray(children) ? children[0] : children;
  if (typeof first !== "string" || !OPENING_QUOTES.test(first)) return null;
  return { textIndent: -Math.round(fontSize * QUOTE_HANG * 10) / 10 } as TextStyle;
}

/** Tracking for the logotype at any size: tight, about -4.5% of the size. */
export const wordmarkTracking = (size: number) => -Math.round(size * 0.045 * 10) / 10;

/** Size steps for long titles, largest first. The last step is the 14 sp floor from the PM plan. */
export const TITLE_STEPS = [
  { maxChars: 32, fontSize: fontSize.lg },
  { maxChars: Infinity, fontSize: fontSize.md },
] as const;

export const TITLE_MAX_LINES = 2;

/** Feed post titles (PM review): 16 sp semibold, 14 sp for long titles, two lines. */
export const POST_TITLE_STEPS = [
  { maxChars: 28, fontSize: fontSize.post },
  { maxChars: Infinity, fontSize: fontSize.md },
] as const;

export interface FittedTitle {
  fontSize: number;
  lineHeight: number;
  numberOfLines: number;
}

/**
 * TikTok-style title fitting: step a long title down to a smaller readable size, then clamp it to
 * two lines. Give the full title to assistive tech (accessibilityLabel) and show it in the hub.
 * `maxSize` caps the first step for denser layouts.
 */
export function fitTitle(title: string, maxSize: number = TITLE_STEPS[0].fontSize): FittedTitle {
  const length = Array.from(title.trim()).length;
  const step = TITLE_STEPS.find((s) => length <= s.maxChars) ?? TITLE_STEPS[TITLE_STEPS.length - 1];
  const size = Math.max(TITLE_STEPS[TITLE_STEPS.length - 1].fontSize, Math.min(step.fontSize, maxSize));
  return { fontSize: size, lineHeight: Math.round(size * 1.3), numberOfLines: TITLE_MAX_LINES };
}

/** The feed's title fit: 16 sp up to 28 characters, 14 sp beyond, always two lines at most. */
export function fitPostTitle(title: string): FittedTitle {
  const length = Array.from(title.trim()).length;
  const step = POST_TITLE_STEPS.find((s) => length <= s.maxChars) ?? POST_TITLE_STEPS[POST_TITLE_STEPS.length - 1];
  return { fontSize: step.fontSize, lineHeight: Math.round(step.fontSize * 1.3), numberOfLines: TITLE_MAX_LINES };
}
