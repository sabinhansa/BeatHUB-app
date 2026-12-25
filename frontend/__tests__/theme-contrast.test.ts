import { accent, color, colors, contrast, fitTitle, palette, overBlack, TITLE_STEPS } from "@/src/theme";
import { avatarTones, coverColors } from "@/src/theme/palette";
import { scrimAlpha } from "@/src/theme/contrast";

// WCAG 2.2: 4.5:1 for normal text, 3:1 for large text and essential control boundaries.
const TEXT = 4.5;
const BOUNDARY = 3;

describe("BeatHUB palette", () => {
  test("matches the owner's values exactly", () => {
    expect(palette).toEqual({ black: "#05080B", slate: "#0E1A24", cyan: "#00B4F0", white: "#FFFFFF" });
    expect(color).toMatchObject({
      canvas: palette.black,
      panel: palette.slate,
      primary: palette.cyan,
      onPrimary: palette.black,
      text: palette.white,
      scrim: "rgba(0, 0, 0, 0.70)",
    });
  });

  const surfaces = { canvas: color.canvas, panel: color.panel, overlay: color.overlay, selected: color.selected };

  test.each(Object.entries(surfaces))("text roles reach 4.5:1 on %s", (_, surface) => {
    for (const fg of [color.text, color.textSecondary, color.outline, color.primary, color.error]) {
      expect(contrast(fg, surface)).toBeGreaterThanOrEqual(TEXT);
    }
  });

  test.each(Object.entries(surfaces))("control outline and cyan boundary reach 3:1 on %s", (_, surface) => {
    expect(contrast(color.outline, surface)).toBeGreaterThanOrEqual(BOUNDARY);
    expect(contrast(color.primary, surface)).toBeGreaterThanOrEqual(BOUNDARY);
    expect(contrast(color.error, surface)).toBeGreaterThanOrEqual(BOUNDARY);
  });

  test("labels on filled roles reach 4.5:1", () => {
    expect(contrast(color.onPrimary, color.primary)).toBeGreaterThanOrEqual(7);
    expect(contrast(color.onAccent, color.accent)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(color.onError, color.error)).toBeGreaterThanOrEqual(TEXT);
  });

  test("generated covers and initials use contrasting foregrounds", () => {
    for (const [ground, ink] of coverColors) expect(contrast(ground, ink)).toBeGreaterThanOrEqual(TEXT);
    for (const ground of avatarTones) expect(contrast(ground, color.text)).toBeGreaterThanOrEqual(TEXT);
  });

  test("the 70% scrim keeps art text readable even over pure white artwork", () => {
    expect(scrimAlpha(color.scrim)).toBe(0.7);
    const worst = overBlack("#FFFFFF", scrimAlpha(color.scrim));
    expect(contrast(color.artText, worst)).toBeGreaterThanOrEqual(8.4);
    expect(contrast(color.artTextSecondary, worst)).toBeGreaterThanOrEqual(6.2);
    expect(contrast(color.artAccent, worst)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(color.primary, worst)).toBeGreaterThanOrEqual(BOUNDARY);
  });

  test("legacy role names map onto BeatHUB only", () => {
    const allowed = new Set<string>(Object.values(color));
    for (const [name, value] of Object.entries(colors)) {
      expect({ name, ok: allowed.has(value) }).toEqual({ name, ok: true });
    }
    // The retired greens, greys and light palette are gone.
    const values = Object.values(colors).map((v) => v.toUpperCase());
    for (const retired of ["#CCFF00", "#8E2DE2", "#0F0A1A", "#55E36B", "#050807", "#F5F5F5", "#4A00E0", "#A1A1AA", "#71717A"]) expect(values).not.toContain(retired);
  });
});

describe("accents", () => {
  test("black ink reads on every accent fill, and every accent reads as text on the dark surfaces", () => {
    for (const [name, fill] of Object.entries(accent)) {
      expect({ name, ok: contrast(color.onPrimary, fill) >= 7 }).toEqual({ name, ok: true });
      for (const surface of [color.canvas, color.panel, color.overlay]) {
        expect({ name, surface, ok: contrast(fill, surface) >= TEXT }).toEqual({ name, surface, ok: true });
      }
    }
  });
});

describe("fitTitle (clamp long titles)", () => {
  test("short titles use the 15 sp post-title size", () => {
    expect(fitTitle("Night Drive")).toEqual({ fontSize: 15, lineHeight: 20, numberOfLines: 2 });
  });

  test("longer titles step down to the 14 sp floor and never below", () => {
    const sizes = [10, 32, 33, 80, 200].map((n) => fitTitle("x".repeat(n)).fontSize);
    expect(sizes).toEqual([15, 15, 14, 14, 14]);
    expect(Math.min(...sizes)).toBe(TITLE_STEPS[TITLE_STEPS.length - 1].fontSize);
  });

  test("maxSize caps the first step but not below the floor", () => {
    expect(fitTitle("Short", 14).fontSize).toBe(14);
    expect(fitTitle("Short", 8).fontSize).toBe(14);
  });
});

describe("BeatHUB on the thin chrome", () => {
  test("unselected tab labels (outline) and selected (text) read at 4.5:1 on the canvas tab bar", () => {
    expect(contrast(color.outline, color.canvas)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(color.text, color.canvas)).toBeGreaterThanOrEqual(TEXT);
  });

  test("the selected segment (canvas on white) and unselected (secondary on panel) reach 4.5:1", () => {
    expect(contrast(color.canvas, color.text)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(color.textSecondary, color.panel)).toBeGreaterThanOrEqual(TEXT);
  });

  test("link buttons (cyan text) read on every dark surface", () => {
    for (const surface of [color.canvas, color.panel, color.overlay]) expect(contrast(color.primary, surface)).toBeGreaterThanOrEqual(TEXT);
  });
});
