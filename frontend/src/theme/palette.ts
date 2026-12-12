/** The four brand swatches, shared by UI, generated covers and avatar initials. */
export const palette = {
  black: "#05080B",
  slate: "#0E1A24",
  cyan: "#00B4F0",
  white: "#FFFFFF",
} as const;

/** Cool shades and tints for separation, secondary type and generated art. */
export const tone = {
  deep: "#0A1118",
  raised: "#152B3B",
  selected: "#0B354A",
  edge: "#294354",
  steel: "#425F73",
  muted: "#92ABBC",
  mist: "#BED3E0",
  ice: "#E3F7FF",
  ocean: "#006D92",
  sky: "#66D2F6",
  frost: "#ABEAFF",
} as const;

// Dark backgrounds for white initials, including chat and shop profiles.
export const avatarTones = [
  tone.raised, tone.ocean, tone.steel, tone.selected, "#0A5170", tone.edge, "#214B60",
] as const;

/** Paired backgrounds and inks for the shop picker and generated beat covers. */
export const coverColors = [
  [palette.slate, palette.cyan],
  [tone.selected, tone.frost],
  [tone.ocean, palette.white],
  [tone.raised, tone.sky],
  [tone.steel, tone.ice],
  [palette.black, tone.mist],
  [tone.deep, palette.cyan],
  [tone.edge, tone.frost],
  [palette.slate, palette.white],
  [palette.black, tone.sky],
] as const;
