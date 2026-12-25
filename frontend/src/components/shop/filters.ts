import type { IconName } from "@/src/components/ui/IconButton";
import { startingPrice } from "@/src/data/shopPricing";
import { matchesQuery, sortListings } from "@/src/repositories/shopRepository";
import { accent, listingAccent } from "@/src/theme";
import type { Listing, ListingType, ShopFilters, ShopSort } from "@/src/types/shop";

export const BPM_RANGE: [number, number] = [60, 180];
/** Dollars. The top of the range means "and up". */
export const PRICE_RANGE: [number, number] = [0, 300];

export const DEFAULT_FILTERS: ShopFilters = {
  types: [],
  genres: [],
  bpm: BPM_RANGE,
  keys: [],
  moods: [],
  price: PRICE_RANGE,
  licenses: [],
  freeOnly: false,
};

/** Home category chips: few, broad groups (Hick's law). Finer types live in the filter sheet. */
export const CATEGORIES: { id: string; label: string; types: ListingType[]; accent?: string }[] = [
  { id: "all", label: "All", types: [] },
  { id: "beats", label: "Beats", types: ["beat"], accent: listingAccent.beat },
  { id: "kits", label: "Kits and packs", types: ["drum_kit", "sample_pack", "loop", "midi_kit", "preset"], accent: listingAccent.sample_pack },
  { id: "vocals", label: "Vocals", types: ["acapella"], accent: listingAccent.acapella },
  { id: "services", label: "Services", types: ["service"], accent: listingAccent.loop },
];

export const SORTS: { id: ShopSort; label: string; icon: IconName; accent: string }[] = [
  { id: "popular", label: "Most played", icon: "flame", accent: accent.coral },
  { id: "newest", label: "Newest", icon: "time", accent: accent.mint },
  { id: "price_low", label: "Price, low to high", icon: "trending-up", accent: accent.lime },
  { id: "price_high", label: "Price, high to low", icon: "trending-down", accent: accent.amber },
];

/** How many filter groups differ from the defaults (shown on the filter button). */
export function activeFilterCount(f: ShopFilters): number {
  return [
    f.types.length > 0,
    f.genres.length > 0,
    f.bpm[0] !== BPM_RANGE[0] || f.bpm[1] !== BPM_RANGE[1],
    f.keys.length > 0,
    f.moods.length > 0,
    f.price[0] !== PRICE_RANGE[0] || f.price[1] !== PRICE_RANGE[1],
    f.licenses.length > 0,
    f.freeOnly,
  ].filter(Boolean).length;
}

const keyRoot = (key: string | null) => (key ? key.replace("♭", "b").split(" ")[0].toUpperCase() : "");
const FLAT_TO_SHARP: Record<string, string> = { DB: "C#", EB: "D#", GB: "F#", AB: "G#", BB: "A#" };

export function applyFilters(listings: Listing[], query: string, category: string, f: ShopFilters, sort: ShopSort): Listing[] {
  const group = CATEGORIES.find((c) => c.id === category)?.types ?? [];
  const types = f.types.length ? f.types : group;
  const bpmFiltered = f.bpm[0] !== BPM_RANGE[0] || f.bpm[1] !== BPM_RANGE[1];
  const out = listings.filter((l) => {
    if (types.length && !types.includes(l.type)) return false;
    if (!matchesQuery(l, query)) return false;
    if (f.genres.length && !f.genres.some((g) => l.genre.toLowerCase().includes(g.toLowerCase()))) return false;
    if (f.moods.length && !f.moods.some((m) => l.moods.some((lm) => lm.toLowerCase() === m.toLowerCase()))) return false;
    if (bpmFiltered) {
      if (l.bpm === null) return false;
      if (l.bpm < f.bpm[0] || (f.bpm[1] < BPM_RANGE[1] && l.bpm > f.bpm[1])) return false;
    }
    if (f.keys.length) {
      const root = keyRoot(l.musicalKey);
      const norm = FLAT_TO_SHARP[root] ?? root;
      if (!f.keys.includes(norm)) return false;
    }
    const price = startingPrice(l) / 100;
    if (price < f.price[0] || (f.price[1] < PRICE_RANGE[1] && price > f.price[1])) return false;
    if (f.licenses.length && !f.licenses.every((id) => l.licenses?.some((t) => t.id === id && t.enabled))) return false;
    if (f.freeOnly && !l.freeDownload) return false;
    return true;
  });
  return sortListings(out, sort, startingPrice);
}
