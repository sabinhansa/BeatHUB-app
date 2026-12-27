import { Platform } from "react-native";

import { accent } from "./accents";
import { palette, tone } from "./palette";

/** Semantic roles shared across the Expo app. */
export const color = {
  canvas: palette.black,
  panel: palette.slate,
  overlay: tone.deep,
  /** Fill of a secondary button: one step above panel, so it reads on canvas and on cards without an outline. */
  raised: tone.raised,
  selected: tone.selected,
  selectedIconBackground: "rgba(0, 180, 240, 0.16)",
  text: palette.white,
  textSecondary: tone.mist,
  outline: tone.muted,
  divider: tone.edge,
  /**
   * Shadow ink: the slate hue at full depth. Shadows and text shadows use it instead of neutral black,
   * so a shadow on a coloured surface reads as part of that surface, not a grey smudge.
   */
  shadow: "#02060A",

  primary: palette.cyan,
  onPrimary: palette.black,
  /** Accents with one meaning each (accents.ts). */
  record: accent.coral,
  like: accent.pink,
  money: accent.lime,
  keep: accent.amber,
  accent: tone.ocean,
  onAccent: palette.white,
  // Always beside an icon or a sentence. Lighter than the record coral, so it reads as a warning.
  error: "#FF8E80",
  onError: palette.black,

  scrim: "rgba(0, 0, 0, 0.70)",
  artText: palette.white,
  artTextSecondary: tone.ice,
  // Lighter cyan stays legible against a scrim over white artwork.
  artAccent: tone.sky,

  white: palette.white,
  black: palette.black,
  transparent: "transparent",
} as const;

export type ColorRole = keyof typeof color;

// Density (issue 39): TikTok-like sizing so content is the hero and chrome nearly disappears.
// docs/frontend-architecture.md#night-volt-theme-and-primitives records every number below.

/** 4-based rhythm. Screens use 8, 12 and 16 between elements. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  "2xl": 32,
  "3xl": 48,
} as const;

export const radius = {
  sm: 4,
  md: 8,
  lg: 12,
  /** Sheet top corners. */
  xl: 16,
  pill: 999,
} as const;

/**
 * One family: the platform system sans (Roboto on Android, SF Pro on iOS). It has true regular,
 * medium and semibold weights, needs no download or font load, follows the OS text-size setting
 * and is the neutral sans TikTok-style UIs use. `fontFamily` stays unset; weight carries emphasis.
 */
export const fontWeight = {
  regular: "400",
  medium: "500",
  semibold: "600",
} as const;

/** Spread into a style: `{ ...weight.semibold }`. */
export const weight = {
  regular: { fontWeight: fontWeight.regular },
  medium: { fontWeight: fontWeight.medium },
  semibold: { fontWeight: fontWeight.semibold },
} as const;

/**
 * The BeatHUB wordmark is a logotype, not text: the platform system sans in its heaviest cut with
 * tight tracking (SF Pro Heavy on iOS, Roboto Black on Android). No bundled face, no font load.
 * Used only by the launch lockup and BrandMark; never for readable copy. `brandFont` names the
 * family so audits can tell the logotype from copy.
 */
export const brandFont: string = Platform.select({
  ios: "System",
  android: "sans-serif-black",
  default: 'system-ui, -apple-system, "SF Pro Display", "Helvetica Neue", Roboto, Arial, sans-serif',
});

/** The logotype's weight. Outside `fontWeight` on purpose: copy never goes this heavy. */
export const brandWeight = "900" as const;

/**
 * The type scale in sp (TikTok density). Nothing in the app is larger than `xl` (17, the screen
 * title). Prefer the `textStyles` variants in ./typography.
 */
export const fontSize = {
  /** Tab labels, counts under icons, badges. */
  xs: 11,
  /** Secondary metadata. */
  sm: 12,
  /** Captions. */
  base: 13,
  /** Body. */
  md: 14,
  /** Username, section and sheet headings, hub rows. */
  lg: 15,
  /** Feed post title (PM review). Long titles step down to `md` (14). */
  post: 16,
  /** Screen title. The largest size in the app. */
  xl: 17,
  /** @deprecated Legacy step, capped at the screen title size. */
  "2xl": 17,
  /** @deprecated Legacy step, capped at the screen title size. */
  "3xl": 17,
  /** @deprecated Legacy step, capped at the screen title size. */
  "4xl": 17,
  /** @deprecated Legacy step, capped at the screen title size. */
  "5xl": 17,
} as const;

/** Every size the scale allows (sp). __tests__/density.test.tsx fails on anything else. */
export const TYPE_SCALE: readonly number[] = [11, 12, 13, 14, 15, 16, 17];

export const layout = {
  /** Minimum touch target in dp, even when the glyph or pill is smaller (hitSlop makes up the rest). */
  minTouch: 44,
  /** Thin tab bar body above the bottom safe-area inset (PM review: 52 dp, 48 dp targets). */
  tabBarHeight: 52,
  /** Tab bar glyphs (PM review: 22 to 24 dp). */
  tabIconSize: 26,
  /** Slim header height. */
  headerHeight: 44,
  /** Primary pill height (`Button` size md). */
  buttonHeight: 40,
  /** Compact pill height (`Button` size sm, `Chip`). */
  buttonHeightSm: 32,
  /** Glyph size for container-less icon buttons and tab icons. */
  iconSize: 26,
  /** Small inline glyphs (inside pills and rows). */
  iconSizeSm: 16,
  /** Horizontal screen gutter. */
  gutter: spacing.lg,
  /**
   * Header glyphs: the back chevron, close and every right-side action on every header and sheet
   * title row. The touch target stays 44 dp.
   */
  headerIcon: 24,
  /** Inline glyphs inside rows, cards and search fields. */
  inlineIcon: 20,
  /**
   * Space after the last item of every scrolling screen, so the end of a list clears the tab bar
   * (or the home indicator on stacked screens) with room to breathe.
   */
  scrollEnd: spacing["3xl"],
  /** Hairline for the few borders a control needs. */
  controlBorder: 1,
} as const;

/**
 * Avatar diameters. One size per context so the same person looks the same everywhere:
 * `meta` beside a name in a byline, `sm` in a header or comment, `md` in people lists, `lg` in the
 * inbox, `xl` at the top of a conversation or a creator's Shop, `hero` on a profile.
 */
export const avatar = {
  meta: 24,
  sm: 32,
  md: 40,
  lg: 52,
  xl: 72,
  hero: 88,
} as const;

/**
 * Feed overlay geometry (issue 33, PM TikTok review). Every number the feed card, lane row, rail
 * and hub use lives here. docs/frontend-architecture.md#feed-and-post-hub-issue-33 records them.
 */
export const feedLayout = {
  /** Rail glyphs: Like and More. */
  railGlyph: 24,
  /** Rail touch targets, square. */
  railTarget: 48,
  /** Vertical gap between the two rail targets. */
  railGap: 8,
  /** Rail distance from the right edge. */
  railInset: 12,
  /** Post copy starts this far from the left edge. */
  copyInset: 16,
  /** Post copy and rail sit at least this far above the bottom bar (and the progress line). */
  copyBottom: 12,
  /** Space kept free between the post copy and the rail. */
  copyRailGap: 8,
  /** Lane label row: min target height below the status bar. */
  laneRowHeight: 44,
  /** Quiet underline under the selected lane. */
  laneUnderline: { width: 16, height: 2 },
  /** Thin playback progress line on the bottom edge of the post, right above the tab bar. */
  progressHeight: 2,
  /** Paused indicator glyph on the artwork (the only playback chrome). */
  pausedGlyph: 28,
  /** Double-tap heart. */
  heartGlyph: 28,
  /** Height of the fade above the bottom scrim. */
  scrimFade: 48,
  /** Long press that opens the hub (ms). */
  holdMs: 450,
  /** Max gap between the taps of a double tap (ms). */
  doubleTapMs: 250,
  /** Hub rows: height, glyph. */
  hubRowHeight: 48,
  hubGlyph: 22,
  /** A drag down this far (dp) or a flick this fast (dp/s) closes the hub. */
  hubDismissDistance: 80,
  hubDismissVelocity: 800,
} as const;

export const motion = {
  /** Whole launch animation (spin and swipe into place), before the hand-off fade. */
  launchMs: 1000,
  /** Hand-off fade from the launch overlay to the destination. */
  launchFadeMs: 220,
  /** Reduce Motion: the static mark simply fades out over this time. */
  reducedFadeMs: 260,
  /** UI transitions (press, selection, sheets) stay within 150 to 250 ms. */
  fastMs: 150,
  baseMs: 200,
  pressScale: 0.97,
} as const;

/** The tab bar's drawings: slate at rest, lit blue when selected. `ground` cuts through to the bar. */
export const tabGlyph = {
  off: { main: "#8AA3B3", shade: "#456073", detail: "#E3EEF4", ground: palette.black },
  on: { main: palette.cyan, shade: "#00739C", detail: palette.white, ground: palette.black },
} as const;
