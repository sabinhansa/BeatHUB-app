import { palette } from "./palette";

/**
 * The accents beside the brand blue (Dec 2026). Blue still leads: navigation, follow, post, send and
 * every plain primary action. On an action or a status an accent always means the same thing; on
 * filters and lists it is a label that a type, genre or mood keeps everywhere. An icon or a word
 * always says it too. All are flat fills with black ink on top, never gradients.
 */
export const accent = {
  blue: palette.cyan,
  /** Recording: the mic, the record button, takes. */
  coral: "#FF6A55",
  /** Affection: likes and hearts. */
  pink: "#FF7DB4",
  /** Money: prices, buying, sales, licences. */
  lime: "#B6EC4F",
  /** Kept for later or needs attention: saves, deals, offers, deadlines. */
  amber: "#FFBE45",
  /** Fresh and in motion: newest, loops, services. */
  mint: "#3FE0BC",
  orange: "#FF9C52",
  ice: "#C9E9F7",
} as const;

export type AccentName = keyof typeof accent;

/** What each kind of listing looks like in filters, menus and lists. */
export const listingAccent = {
  beat: accent.blue,
  acapella: accent.pink,
  loop: accent.mint,
  sample_pack: accent.amber,
  drum_kit: accent.coral,
  midi_kit: accent.lime,
  preset: accent.orange,
  service: accent.ice,
} as const;

const WORDS: Record<string, string> = {
  trap: accent.coral,
  drill: accent.ice,
  "r&b": accent.pink,
  "lo-fi": accent.mint,
  "boom bap": accent.amber,
  afrobeat: accent.lime,
  house: accent.blue,
  ambient: accent.mint,
  phonk: accent.orange,
  pop: accent.pink,
  dark: accent.ice,
  chill: accent.mint,
  warm: accent.orange,
  dreamy: accent.pink,
  euphoric: accent.amber,
  gritty: accent.coral,
  melancholy: accent.blue,
  hype: accent.lime,
};
const ROTATION = [accent.blue, accent.coral, accent.amber, accent.mint, accent.pink, accent.lime, accent.orange];

/** A genre or mood keeps its colour everywhere. Names we don't know get a steady one from the set. */
export function wordAccent(word: string): string {
  const key = word.trim().toLowerCase();
  let sum = 0;
  for (const char of key) sum += char.charCodeAt(0);
  return WORDS[key] ?? ROTATION[sum % ROTATION.length];
}
