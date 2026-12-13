/** The four brand swatches, shared by UI, generated covers and avatar initials. */
export const palette = {
  black: "#05080B",
  slate: "#0E1A24",
  cyan: "#00B4F0",
  white: "#FFFFFF",
} as const;

/**
 * Cool shades and tints for separation, secondary type and generated art.
 *
 * One hue per family (final polish, Dec 2026): every neutral shade (deep to mist) sits on the slate
 * hue (207 degrees) and every cyan tint (selected to frost) on the cyan hue (195 degrees), so a ramp
 * reads as one ink getting lighter instead of drifting between teal and steel. Only lightness and
 * saturation step between shades.
 */
export const tone = {
  deep: "#0A1218",
  raised: "#152A3B",
  selected: "#0B3A4A",
  edge: "#294054",
  steel: "#425D73",
  muted: "#92A9BC",
  mist: "#BED1E0",
  ice: "#E3F8FF",
  ocean: "#006E92",
  sky: "#66D2F6",
  frost: "#ABEAFF",
} as const;

// Dark backgrounds for white initials, including chat and shop profiles.
export const avatarTones = [
  tone.raised, tone.ocean, tone.steel, tone.selected, "#0A5670", tone.edge, "#215060",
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
