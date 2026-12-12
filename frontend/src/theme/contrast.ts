// WCAG 2.2 relative luminance and contrast helpers. Used by the token tests and available to
// screens that need to pick readable text for generated artwork.

function channel(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function parseHex(hex: string): [number, number, number] {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) throw new Error(`Expected #RRGGBB, got ${hex}`);
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Composites black at `alpha` over an opaque colour and returns the resulting #rrggbb. */
export function overBlack(hex: string, alpha: number): string {
  const rgb = parseHex(hex);
  return `#${rgb.map((v) => Math.round(v * (1 - alpha)).toString(16).padStart(2, "0")).join("")}`;
}

/** Reads the alpha of an `rgba(0, 0, 0, a)` scrim. */
export function scrimAlpha(rgba: string): number {
  const match = /^rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*([0-9.]+)\s*\)$/.exec(rgba);
  if (!match) throw new Error(`Expected a black rgba() scrim, got ${rgba}`);
  return Number(match[1]);
}
