// BeatHUB motion contract (owner direction, Dec 2026). Every animation in the app reads these
// tokens instead of hard-coding numbers. See docs/motion.md for the rules behind each value.
import { Easing } from "react-native-reanimated";

/** Durations in ms. Everyday UI lives in 150-250. Exits are 20% shorter than their entrance. */
export const duration = {
  /** Press feedback, icon crossfades. */
  instant: 100,
  /** Dropdowns, popovers, chips, toggles. */
  fast: 160,
  /** Sheets, cards, list rows, tab indicator. */
  base: 220,
  /** Screen-level reveals, masks, staged focus. */
  slow: 320,
  /** A whole page or sheet travelling: tabs, sheets, tasks rising from the bottom. */
  page: 340,
  /** Success pulse, one cycle. */
  pulse: 360,
} as const;

/** Exit duration for an entrance duration (20% shorter). */
export const exit = (enter: number) => Math.round(enter * 0.8);

/** Gap between list rows / staggered details as they settle. */
export const stagger = { row: 30, detail: 45, max: 8 } as const;

/** Clamp the stagger index so long lists never wait more than `max` steps. */
export const staggerDelay = (index: number, step: number = stagger.row) =>
  Math.min(index, stagger.max) * step;

/**
 * Raw cubic-bezier control points behind `easing`, for the few places that still drive React
 * Native's Animated (gesture-driven sheets): `RNEasing.bezier(...curve.enter)`.
 */
export const curve = {
  enter: [0.22, 1, 0.36, 1],
  exit: [0.4, 0, 1, 1],
  move: [0.65, 0, 0.35, 1],
  anticipate: [0.36, 0, 0.66, -0.36],
  glide: [0.32, 0.72, 0, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

export const easing = {
  /** Entrances: ease-out (fast start, slow settle). */
  enter: Easing.bezier(0.22, 1, 0.36, 1),
  /** Exits: ease-in toward the trigger. */
  exit: Easing.bezier(0.4, 0, 1, 1),
  /** Moves between two on-screen positions: ease-in-out (slow in, slow out). */
  move: Easing.bezier(0.65, 0, 0.35, 1),
  /** Anticipation wind-up before a launch (back-in, small). */
  anticipate: Easing.bezier(0.36, 0, 0.66, -0.36),
  /** Whole pages and sheets, both ways: leaves the finger fast and lands softly, like iOS. */
  glide: Easing.bezier(0.32, 0.72, 0, 1),
  linear: Easing.linear,
} as const;

/**
 * Springs. Everyday UI never bounces (critically damped). `playful` is reserved for expressive,
 * exaggerated feedback (like burst, success) and must not be used for menus, sheets or nav.
 */
export const spring = {
  /** Critically damped, snappy. Sheets, indicators, shared layouts. */
  ui: { damping: 26, stiffness: 320, mass: 1, overshootClamping: true },
  /** Follow-through on release: settles with a whisper of overshoot, no visible bounce. */
  settle: { damping: 22, stiffness: 240, mass: 1 },
  /** Expressive feedback only (likes, purchase success). */
  playful: { damping: 11, stiffness: 260, mass: 0.9 },
} as const;

export const scale = {
  /** Pressed state for every tappable surface. */
  press: 0.97,
  /** Popovers, dropdowns and menus start here and grow from their trigger. */
  popoverFrom: 0.95,
  /** Success pulse peak. */
  pulse: 1.12,
  /** Moving knobs (scrubbers, sliders, toggles) stretch along their travel axis. */
  knobStretch: 1.12,
  /** Squash on landing (perpendicular axis). */
  squash: 0.9,
} as const;

/** Rubber-band resistance past bounds (0..1, lower = stiffer). */
export const rubberBandK = 0.55;

/** Hit areas: never below 44pt, primary actions 48pt+ (Fitts). */
export const hit = { min: 44, primary: 48, slop: { top: 10, bottom: 10, left: 10, right: 10 } } as const;

/** Pages that open deeper: the new page covers the old one, which moves back by this share of the width. */
export const pageDepth = { parallax: 0.3, dim: 0.3 } as const;

/** Sound between posts, in ms. Short enough to feel instant, long enough not to click. */
export const sound = { fadeIn: 160, fadeOut: 90 } as const;
