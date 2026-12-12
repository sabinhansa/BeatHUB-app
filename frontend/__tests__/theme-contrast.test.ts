import { color, colors, contrast, fitTitle, nightVolt, overBlack, TITLE_STEPS } from "@/src/theme";
import { scrimAlpha } from "@/src/theme/contrast";

// WCAG 2.2: 4.5:1 for normal text, 3:1 for large text and essential control boundaries.
const TEXT = 4.5;
const BOUNDARY = 3;

describe("Night Volt palette", () => {
  test("matches the owner's values exactly", () => {
    expect(nightVolt).toMatchObject({
      canvas: "#0F0A1A",
      panel: "#1B1429",
      overlay: "#151021",
      text: "#FAF7FF",
      textSecondary: "#CBBFDB",
      outline: "#8D7C9F",
      volt: "#CCFF00",
      onVolt: "#0F0A1A",
      purple: "#8E2DE2",
      onPurple: "#FFFFFF",
      error: "#FF9DA9",
      scrim: "rgba(0, 0, 0, 0.70)",
    });
  });

  const surfaces = { canvas: color.canvas, panel: color.panel, overlay: color.overlay };

  test.each(Object.entries(surfaces))("text roles reach 4.5:1 on %s", (_, surface) => {
    for (const fg of [color.text, color.textSecondary, color.outline, color.primary, color.error]) {
      expect(contrast(fg, surface)).toBeGreaterThanOrEqual(TEXT);
    }
  });

  test.each(Object.entries(surfaces))("control outline and volt boundary reach 3:1 on %s", (_, surface) => {
    expect(contrast(color.outline, surface)).toBeGreaterThanOrEqual(BOUNDARY);
    expect(contrast(color.primary, surface)).toBeGreaterThanOrEqual(BOUNDARY);
    expect(contrast(color.error, surface)).toBeGreaterThanOrEqual(BOUNDARY);
  });

  test("labels on filled roles reach 4.5:1", () => {
    expect(contrast(color.onPrimary, color.primary)).toBeGreaterThanOrEqual(16);
    expect(contrast(color.onAccent, color.accent)).toBeCloseTo(5.8, 1);
    expect(contrast(color.onError, color.error)).toBeGreaterThanOrEqual(TEXT);
  });

  test("volt on canvas matches the PM's 16.57:1", () => {
    expect(contrast(color.primary, color.canvas)).toBeCloseTo(16.57, 1);
  });

  test("purple is a fill, not small text on dark surfaces", () => {
    // Documented limit: purple text on canvas is below 4.5:1, so it is only used as a fill.
    expect(contrast(color.accent, color.canvas)).toBeLessThan(TEXT);
    expect(contrast(color.accent, color.canvas)).toBeGreaterThanOrEqual(BOUNDARY);
  });

  test("the 70% scrim keeps art text readable even over pure white artwork", () => {
    expect(scrimAlpha(color.scrim)).toBe(0.7);
    const worst = overBlack("#FFFFFF", scrimAlpha(color.scrim));
    expect(contrast(color.artText, worst)).toBeGreaterThanOrEqual(8.4);
    expect(contrast(color.artTextSecondary, worst)).toBeGreaterThanOrEqual(6.2);
    expect(contrast(color.primary, worst)).toBeGreaterThanOrEqual(TEXT);
  });

  test("legacy role names map onto Night Volt only", () => {
    const allowed = new Set<string>(Object.values(color));
    for (const [name, value] of Object.entries(colors)) {
      expect({ name, ok: allowed.has(value) }).toEqual({ name, ok: true });
    }
    // The retired greens, greys and light palette are gone.
    const values = Object.values(colors).map((v) => v.toUpperCase());
    for (const retired of ["#55E36B", "#050807", "#F5F5F5", "#4A00E0", "#A1A1AA", "#71717A"]) expect(values).not.toContain(retired);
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

describe("Night Volt on the thin chrome", () => {
  test("unselected tab labels (outline) and selected (text) read at 4.5:1 on the canvas tab bar", () => {
    expect(contrast(color.outline, color.canvas)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(color.text, color.canvas)).toBeGreaterThanOrEqual(TEXT);
  });

  test("the selected segment (canvas on white) and unselected (secondary on panel) reach 4.5:1", () => {
    expect(contrast(color.canvas, color.text)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(color.textSecondary, color.panel)).toBeGreaterThanOrEqual(TEXT);
  });

  test("link buttons (volt text) read on every dark surface", () => {
    for (const surface of [color.canvas, color.panel, color.overlay]) expect(contrast(color.primary, surface)).toBeGreaterThanOrEqual(TEXT);
  });
});
