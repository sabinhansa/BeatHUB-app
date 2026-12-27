export type GlyphTone = "main" | "shade" | "detail" | "ground";
/** One shape on the 24 unit canvas: filled, or stroked when it has a `width`. */
export interface GlyphLayer { d: string; tone: GlyphTone; width?: number }
export type TabGlyphName = "home" | "shop" | "messages";

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;
const box = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

/**
 * The menu bar's drawings, made for BeatHUB and picked by the owner (Dec 2026): a turntable for
 * Home, a record crate for Shop and a phone for Messages. Always shown with their label.
 */
export const TAB_GLYPHS: Record<TabGlyphName, readonly GlyphLayer[]> = {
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
};
