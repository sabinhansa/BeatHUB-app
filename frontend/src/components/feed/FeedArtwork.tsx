import React, { useState } from "react";
import { LayoutChangeEvent, StyleSheet, View, ViewStyle } from "react-native";

import { palette, tone } from "@/src/theme/palette";

// Deterministic flat artwork. No cover URL is ever loaded, so the feed works offline and the
// fixture `fixtures.invalid` references are never requested. Each id picks one of ten flat palettes
// and one of eight poster compositions (sunset, vinyl, bauhaus tiles, equaliser, scallop waves,
// stripes, orbit, checker), so neighbouring posts never look alike. Flat fills only: no gradients,
// glow or blur. Bright and dark palettes are both seeded on purpose: overlay legibility
// has to hold over the worst case, not just a flattering one.

export interface ArtworkLook {
  /** [background, secondary]. Kept as a pair for older thumbs that read it. */
  colors: [string, string];
  /** Main shape colour. */
  accent: string;
  /** Small detail colour (labels, dots, stickers). */
  detail: string;
  tone: "bright" | "dark";
}

export const ARTWORK_LOOKS: ArtworkLook[] = [
  { colors: [tone.ice, palette.slate], accent: palette.cyan, detail: palette.white, tone: "bright" },
  { colors: [tone.frost, tone.deep], accent: tone.ocean, detail: palette.white, tone: "bright" },
  { colors: [palette.white, tone.selected], accent: palette.cyan, detail: tone.sky, tone: "bright" },
  { colors: [tone.mist, tone.raised], accent: tone.ocean, detail: palette.white, tone: "bright" },
  { colors: [tone.sky, palette.black], accent: palette.white, detail: tone.ocean, tone: "bright" },
  { colors: [palette.black, tone.edge], accent: palette.cyan, detail: tone.frost, tone: "dark" },
  { colors: [palette.slate, tone.ocean], accent: tone.sky, detail: palette.white, tone: "dark" },
  { colors: [tone.deep, tone.steel], accent: tone.frost, detail: palette.cyan, tone: "dark" },
  { colors: [tone.raised, tone.ocean], accent: palette.cyan, detail: tone.ice, tone: "dark" },
  { colors: [palette.black, tone.selected], accent: palette.white, detail: tone.sky, tone: "dark" },
];

export const ARTWORK_STYLES = ["sunset", "vinyl", "bauhaus", "eq", "waves", "stripes", "orbit", "checker"] as const;
export type ArtworkStyle = (typeof ARTWORK_STYLES)[number];

function hash(id: string): number {
  let value = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    value ^= id.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

export function artworkFor(id: string): ArtworkLook {
  return ARTWORK_LOOKS[hash(id) % ARTWORK_LOOKS.length];
}

export function artworkStyleFor(id: string): ArtworkStyle {
  return ARTWORK_STYLES[Math.floor(hash(id) / ARTWORK_LOOKS.length) % ARTWORK_STYLES.length];
}

/** Small deterministic pseudo-random sequence for one id, in [0, 1). */
function rng(seed: number) {
  let state = seed || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 10000) / 10000;
  };
}

const circle = (size: number, left: number, top: number, backgroundColor: string, extra?: ViewStyle): ViewStyle => ({
  position: "absolute",
  width: size,
  height: size,
  borderRadius: size / 2,
  left,
  top,
  backgroundColor,
  ...extra,
});

const rect = (left: number, top: number, width: number, height: number, backgroundColor: string, extra?: ViewStyle): ViewStyle => ({
  position: "absolute",
  left,
  top,
  width,
  height,
  backgroundColor,
  ...extra,
});

/**
 * Compositions draw into a square stage of side `s` whose top-left is (x, y), plus the whole
 * surface (w, h) for elements that should run full-bleed on tall posts.
 */
function compose(kind: ArtworkStyle, look: ArtworkLook, seed: number, w: number, h: number): ViewStyle[] {
  const r = rng(seed);
  const s = Math.min(w, h);
  const x = (w - s) / 2;
  // On tall posts the stage sits in the upper part, clear of the copy at the bottom.
  const y = h > w * 1.2 ? h * 0.12 : (h - s) / 2;
  const [bg, second] = look.colors;
  const { accent, detail } = look;
  const out: ViewStyle[] = [];

  switch (kind) {
    case "sunset": {
      const d = s * 0.78;
      const top = y + s * 0.08;
      out.push(circle(d, x + (s - d) / 2, top, accent));
      // Bands cut through the lower half of the sun, each thicker than the last.
      let band = top + d * 0.5;
      for (let index = 0; index < 5; index += 1) {
        const thick = 4 + index * 4;
        out.push(rect(0, band, w, thick, bg));
        band += thick + 10 - index;
      }
      out.push(rect(0, top + d * 0.86, w, h, second));
      out.push(circle(s * 0.06, x + s * (0.12 + r() * 0.2), top + s * 0.05, detail));
      break;
    }
    case "vinyl": {
      const d = s * 1.15;
      const left = x + s * (0.15 + r() * 0.1);
      const top = y + s * 0.02;
      out.push(circle(d, left, top, second));
      for (let ring = 1; ring <= 6; ring += 1) {
        const rd = d * (0.92 - ring * 0.07);
        out.push(circle(rd, left + (d - rd) / 2, top + (d - rd) / 2, "transparent", { borderWidth: 1, borderColor: bg, opacity: 0.35 }));
      }
      const label = d * 0.34;
      out.push(circle(label, left + (d - label) / 2, top + (d - label) / 2, accent));
      const hole = d * 0.04;
      out.push(circle(hole, left + (d - hole) / 2, top + (d - hole) / 2, bg));
      const inner = label * 0.62;
      out.push(circle(inner, left + (d - inner) / 2, top + (d - inner) / 2, "transparent", { borderWidth: 2, borderColor: detail, opacity: 0.7 }));
      break;
    }
    case "bauhaus": {
      const cols = 3;
      const tile = w / cols;
      const rows = Math.ceil(h / tile);
      const fills = [accent, second, detail, bg];
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const pick = Math.floor(r() * 6);
          const fill = fills[Math.floor(r() * 3)];
          const left = col * tile;
          const top = row * tile;
          if (pick === 0) out.push(circle(tile * 0.8, left + tile * 0.1, top + tile * 0.1, fill));
          else if (pick === 1) out.push(rect(left, top, tile, tile, fill, { borderTopLeftRadius: tile }));
          else if (pick === 2) out.push(rect(left, top, tile, tile, fill, { borderBottomRightRadius: tile }));
          else if (pick === 3) out.push(rect(left, top + tile / 2, tile, tile / 2, fill, { borderTopLeftRadius: tile / 2, borderTopRightRadius: tile / 2 }));
          else if (pick === 4) out.push(rect(left + tile * 0.15, top + tile * 0.15, tile * 0.7, tile * 0.7, fill));
        }
      }
      break;
    }
    case "eq": {
      const count = 9;
      const gap = w * 0.025;
      const barW = (w - gap * (count + 1)) / count;
      const base = y + s * 0.95;
      out.push(rect(0, 0, w, h, bg));
      out.push(circle(s * 0.9, x + s * 0.05, y - s * 0.5, second));
      for (let index = 0; index < count; index += 1) {
        const bh = s * (0.2 + r() * 0.6);
        out.push(rect(gap + index * (barW + gap), base - bh, barW, bh, index % 3 === 1 ? detail : accent, { borderTopLeftRadius: barW / 2, borderTopRightRadius: barW / 2 }));
        out.push(circle(barW * 0.6, gap + index * (barW + gap) + barW * 0.2, base - bh - barW * 1.1, accent, { opacity: 0.6 }));
      }
      out.push(rect(0, base, w, h, second));
      break;
    }
    case "waves": {
      const rowsH = s * 0.12;
      const d = w / 4;
      const fills = [accent, second, detail, accent];
      const start = y + s * 0.1;
      for (let row = 0; row < 7; row += 1) {
        const top = start + row * rowsH;
        const shift = row % 2 === 0 ? 0 : -d / 2;
        const fill = fills[row % fills.length];
        for (let col = 0; col < 6; col += 1) {
          out.push(circle(d, shift + col * d, top, fill));
        }
      }
      out.push(rect(0, start + 7 * rowsH, w, h, fills[7 % fills.length]));
      break;
    }
    case "stripes": {
      const size = Math.hypot(w, h) * 1.2;
      const count = 14;
      const bar = size / count;
      const container: ViewStyle = {
        position: "absolute",
        width: size,
        height: size,
        left: (w - size) / 2,
        top: (h - size) / 2,
        transform: [{ rotate: `${-25 - Math.round(r() * 20)}deg` }],
      };
      out.push(container);
      // Children of the container are encoded with a marker so the renderer nests them.
      for (let index = 0; index < count; index += 2) {
        out.push({ ...rect(0, index * bar, size, bar * 0.55, accent), zIndex: -1 } as ViewStyle);
      }
      const sticker = s * 0.42;
      out.push(circle(sticker, x + s * 0.5, y + s * 0.38, detail));
      out.push(circle(sticker * 0.4, x + s * 0.5 + sticker * 0.3, y + s * 0.38 + sticker * 0.3, second));
      break;
    }
    case "orbit": {
      const cx = x + s * (0.35 + r() * 0.2);
      const cy = y + s * 0.42;
      const fills = [second, accent, detail, bg, accent];
      [1.1, 0.82, 0.58, 0.38, 0.2].forEach((k, index) => {
        const d = s * k;
        out.push(circle(d, cx - d / 2, cy - d / 2, fills[index]));
      });
      const moon = s * 0.14;
      out.push(circle(moon, x + s * 0.78, y + s * 0.82, accent));
      break;
    }
    case "checker": {
      const cols = 6;
      const cell = w / cols;
      const rows = Math.ceil(h / cell);
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          if ((row + col) % 2 === 0) out.push(rect(col * cell, row * cell, cell, cell, second));
        }
      }
      const diamond = s * 0.52;
      out.push(rect(x + (s - diamond) / 2, y + s * 0.18, diamond, diamond, accent, { transform: [{ rotate: "45deg" }] }));
      out.push(circle(diamond * 0.36, x + (s - diamond * 0.36) / 2, y + s * 0.18 + diamond * 0.32, detail));
      break;
    }
  }
  return out;
}

/**
 * Full-bleed flat artwork for a post or beat id. Fills its parent. Measures itself once, so it
 * renders only the background colour until layout is known (and in tests).
 */
/** `width` and `height`, when the caller knows them, draw it whole on the first frame instead of after measuring. */
export function FeedArtwork({ id, width: knownWidth, height: knownHeight }: { id: string; width?: number; height?: number }) {
  const [size, setSize] = useState(knownWidth && knownHeight ? { w: knownWidth, h: knownHeight } : null);
  const look = artworkFor(id);
  const kind = artworkStyleFor(id);
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (!size || Math.abs(size.w - width) > 1 || Math.abs(size.h - height) > 1) setSize({ w: width, h: height });
  };

  let shapes: React.ReactNode = null;
  if (size && size.w > 0 && size.h > 0) {
    const styles = compose(kind, look, hash(id), size.w, size.h);
    if (kind === "stripes") {
      const [container, ...rest] = styles;
      const bars = rest.filter((style) => style.zIndex === -1);
      const front = rest.filter((style) => style.zIndex !== -1);
      shapes = (
        <>
          <View style={container}>
            {bars.map((style, index) => <View key={index} style={{ ...style, zIndex: undefined }} />)}
          </View>
          {front.map((style, index) => <View key={`f${index}`} style={style} />)}
        </>
      );
    } else {
      shapes = styles.map((style, index) => <View key={index} style={style} />);
    }
  }

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: look.colors[0], pointerEvents: "none" }]}
      onLayout={onLayout}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      testID={`artwork-${kind}`}
    >
      {shapes}
    </View>
  );
}

const styles = StyleSheet.create({ root: { overflow: "hidden" } });
