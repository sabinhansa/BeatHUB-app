export type GlyphTone = "main" | "shade" | "detail" | "ground";
/** One shape on the 24 unit canvas: filled, or stroked when it has a `width`. */
export interface GlyphLayer { d: string; tone: GlyphTone; width?: number }
export type TabGlyphName = "home" | "shop" | "messages";

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;
const box = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

/**
 * The menu bar's drawings, made for BeatHUB (Dec 2026) and always shown with their label:
 * - studio: gear and records (turntable, record crate, phone).
 * - block: 3D shapes lit like the B logo.
 * - solid: chunky two-tone shapes.
 */
export const TAB_GLYPH_SETS: Record<"solid" | "block" | "studio", Record<TabGlyphName, readonly GlyphLayer[]>> = {
  solid: {
    home: [
      { d: "M4.6 10h14.8v8.7a2.8 2.8 0 0 1-2.8 2.8H7.4a2.8 2.8 0 0 1-2.8-2.8z", tone: "shade" },
      { d: "M10.2 2.7 2.2 9.3c-1.5 1.3-.6 3.5 1.3 3.5h17c1.9 0 2.8-2.2 1.3-3.5l-8-6.6a2.8 2.8 0 0 0-3.6 0z", tone: "main" },
      { d: "M9.5 21.5v-3.3a2.5 2.5 0 0 1 5 0v3.3z", tone: "detail" },
    ],
    shop: [
      { d: "M7.7 10.5V6.9a4.3 4.3 0 0 1 8.6 0v3.6", tone: "shade", width: 2.6 },
      { d: "M6.2 7.8h11.6a2.3 2.3 0 0 1 2.3 2l1.1 8.5a2.9 2.9 0 0 1-2.9 3.2H5.7a2.9 2.9 0 0 1-2.9-3.2l1.1-8.5a2.3 2.3 0 0 1 2.3-2z", tone: "main" },
      { d: "M8.6 12.6a3.4 3.4 0 0 0 6.8 0", tone: "detail", width: 2.2 },
    ],
    messages: [
      { d: "M12 9h6.5a3.5 3.5 0 0 1 3.5 3.5v3.7a3.5 3.5 0 0 1-1.8 3v2.3c0 .7-.7 1-1.2.6l-3-2.4H12a3.5 3.5 0 0 1-3.5-3.5v-3.7A3.5 3.5 0 0 1 12 9z", tone: "shade" },
      { d: "M5.8 2h8.9a4 4 0 0 1 4 4v4.6a4 4 0 0 1-4 4H9.5l-3.7 3c-.5.4-1.3.1-1.3-.6v-2.7A4 4 0 0 1 1.8 10.6V6a4 4 0 0 1 4-4z", tone: "main" },
      { d: circle(7.4, 8.3, 1.4), tone: "detail" },
      { d: circle(13.1, 8.3, 1.4), tone: "detail" },
    ],
  },
  block: {
    home: [
      { d: "M11.7 15.1 20.3 10.2v6.5l-8.6 4.9z", tone: "shade" },
      { d: "M7.7 6.5 16.3 1.6l4 8.6-8.6 4.9z", tone: "detail" },
      { d: "M3.7 10.6 7.7 6.5l4 8.6v6.5l-8-4.5z", tone: "main" },
      { d: "M6.4 18.6v-4l2.8 1.6v4z", tone: "ground" },
    ],
    shop: [
      { d: "M12 2.3 20.7 7 12 11.8 3.3 7z", tone: "detail" },
      { d: "M12 11.8 20.7 7v9.9L12 21.7z", tone: "shade" },
      { d: "M3.3 7 12 11.8v9.9l-8.7-4.8z", tone: "main" },
      { d: "M6.6 8.8 15.3 4.1l2.1 1.2L8.7 10z", tone: "main" },
      { d: "M6.6 8.8 8.7 10v5.2l-2.1-1.2z", tone: "detail" },
    ],
    messages: [
      { d: "M6.8 8.2 3 6.1v10.6l3.8 2.1z", tone: "shade" },
      { d: "M6.8 8.2 3 6.1 17.7 0.9l3.8 2z", tone: "detail" },
      { d: "M6.8 8.2 21.5 2.9v10.8l-7.2 2.6-3.2 5.6v-4.5l-4.3 1.4z", tone: "main" },
      { d: "M10 10.5l8.3-3M10 14l5.3-1.9", tone: "ground", width: 1.7 },
    ],
  },
  studio: {
    home: [
      { d: box(1.6, 4, 20.8, 16, 3.2), tone: "main" },
      { d: circle(9.6, 12, 6), tone: "ground" },
      { d: circle(9.6, 12, 3.9), tone: "shade" },
      { d: circle(9.6, 12, 1.8), tone: "detail" },
      { d: "M18.9 7.3v5.5l-3.1 3.3", tone: "detail", width: 1.7 },
      { d: circle(18.9, 7.3, 1.6), tone: "detail" },
    ],
    shop: [
      { d: circle(15.2, 8.6, 6.3), tone: "shade" },
      { d: circle(15.2, 8.6, 1.9), tone: "main" },
      { d: "M2.9 4.2 10.9 2.7l2 10.8H4.6z", tone: "detail" },
      { d: box(1.6, 11.3, 20.8, 10.7, 2.4), tone: "main" },
      { d: "M9 15h6", tone: "ground", width: 2.4 },
      { d: "M4.8 18.9h14.4", tone: "shade", width: 1.3 },
    ],
    messages: [
      { d: "M8.3 2.2v7", tone: "main", width: 2.4 },
      { d: box(6, 6, 12, 16.6, 3), tone: "main" },
      { d: box(8.3, 8.4, 7.4, 4.8, 1.1), tone: "detail" },
      { d: "M9.2 16h.01M12 16h.01M14.8 16h.01M9.2 19.2h.01M12 19.2h.01M14.8 19.2h.01", tone: "ground", width: 1.9 },
      { d: "M14.5 1.8a4 4 0 0 1 4 3.6", tone: "shade", width: 1.7 },
    ],
  },
};
