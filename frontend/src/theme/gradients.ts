// Eased gradients (final polish, Dec 2026). A two-stop linear gradient changes opacity at a
// constant rate, which leaves a visible hard edge where the ramp starts and ends. These helpers
// sample an ease-in-out curve into many stops so a scrim melts into the artwork instead.
// The only gradients in the app are scrims that protect text over artwork and the edge fades that
// let scrolling content dissolve under the screen edge; both go through here.

/** Smooth ease-in-out (cosine): slow at both ends, so neither end of the ramp shows a seam. */
export const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

export interface EasedGradient {
  colors: [string, string, ...string[]];
  locations: [number, number, ...number[]];
}

/** "#RRGGBB" to an [r, g, b] triple. */
export function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as [number, number, number];
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * One colour fading from `fromAlpha` to `toAlpha` along an eased curve, between `start` and `end`
 * (0..1 along the gradient axis). Outside that span the end alphas hold. 9 stops by default: enough
 * that no band shows on a phone, few enough to stay cheap.
 */
export function easedFade(
  rgb: [number, number, number],
  fromAlpha: number,
  toAlpha: number,
  { start = 0, end = 1, steps = 9, ease = easeInOutSine }: { start?: number; end?: number; steps?: number; ease?: (t: number) => number } = {},
): EasedGradient {
  const colors: string[] = [];
  const locations: number[] = [];
  for (let i = 0; i < steps; i += 1) {
    const t = i / (steps - 1);
    const alpha = fromAlpha + (toAlpha - fromAlpha) * ease(t);
    colors.push(`rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${round(alpha)})`);
    locations.push(round(start + (end - start) * t));
  }
  if (start > 0) {
    colors.unshift(colors[0]);
    locations.unshift(0);
  }
  if (end < 1) {
    colors.push(colors[colors.length - 1]);
    locations.push(1);
  }
  return { colors: colors as EasedGradient["colors"], locations: locations as EasedGradient["locations"] };
}
