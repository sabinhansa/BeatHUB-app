// License and cart pricing for the Shop. Pure functions, all money in integer cents.
// Defaults follow common beat-store conventions (BeatStars, Airbit): MP3 lease, WAV lease,
// trackout with stems, unlimited and exclusive, each widening the usage terms.
import { AUDIO, type MediaAsset, mediaById } from "@/src/media/catalog";
import { currentUri, isOnDevice } from "@/src/media/deviceFiles";
import type {
  BulkDeal,
  CartItem,
  LicenseTerms,
  LicenseTier,
  LicenseTierId,
  Listing,
  ListingType,
  ServicePackage,
} from "@/src/types/shop";

export const LICENSE_ORDER: readonly LicenseTierId[] = ["basic", "premium", "trackout", "unlimited", "exclusive"];

const tier = (id: LicenseTierId, name: string, priceCents: number, files: LicenseTier["files"], terms: LicenseTerms, enabled = true): LicenseTier => ({
  id, name, priceCents, files, terms, enabled,
});

/** Sensible producer defaults for a new beat. Exclusive is off until the producer opts in. */
export function defaultLicenseTiers(): LicenseTier[] {
  return [
    tier("basic", "Basic MP3 lease", 2999, ["MP3"], { streams: 50000, copies: 2500, musicVideos: 1, radio: false, performances: 0, stems: false, creditRequired: true }),
    tier("premium", "Premium WAV lease", 4999, ["MP3", "WAV"], { streams: 250000, copies: 5000, musicVideos: 1, radio: true, performances: 10, stems: false, creditRequired: true }),
    tier("trackout", "Trackout with stems", 9999, ["MP3", "WAV", "Stems"], { streams: 500000, copies: 10000, musicVideos: 2, radio: true, performances: 50, stems: true, creditRequired: true }),
    tier("unlimited", "Unlimited lease", 19999, ["MP3", "WAV", "Stems"], { streams: null, copies: null, musicVideos: null, radio: true, performances: null, stems: true, creditRequired: true }),
    tier("exclusive", "Exclusive rights", 79999, ["MP3", "WAV", "Stems"], { streams: null, copies: null, musicVideos: null, radio: true, performances: null, stems: true, creditRequired: false }, false),
  ];
}

export function defaultServicePackages(): ServicePackage[] {
  return [
    { id: "basic", name: "Basic", priceCents: 4900, deliveryDays: 5, revisions: 1, includes: ["One song", "One revision"] },
    { id: "standard", name: "Standard", priceCents: 9900, deliveryDays: 3, revisions: 3, includes: ["One song", "Three revisions", "Session notes"] },
    { id: "premium", name: "Premium", priceCents: 17900, deliveryDays: 2, revisions: 5, includes: ["One song", "Five revisions", "Stems back", "Video call"] },
  ];
}

export const TYPE_LABEL: Record<ListingType, string> = {
  beat: "Beat",
  acapella: "Acapella",
  loop: "Loop",
  sample_pack: "Sample pack",
  drum_kit: "Drum kit",
  midi_kit: "MIDI kit",
  preset: "Presets",
  service: "Service",
};

export const TYPE_LABEL_PLURAL: Record<ListingType, string> = {
  beat: "Beats",
  acapella: "Vocals",
  loop: "Loops",
  sample_pack: "Sample packs",
  drum_kit: "Drum kits",
  midi_kit: "MIDI kits",
  preset: "Presets",
  service: "Services",
};

/** Formats cents as dollars. Whole amounts drop the cents ("$30"), others keep two places. */
export function formatPrice(cents: number): string {
  if (cents <= 0) return "Free";
  const dollars = cents / 100;
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
}

/** Parses a typed price forgivingly ("$29.99", "29,99", " 30 "). Returns cents or null. */
export function parsePrice(input: string): number | null {
  const cleaned = input.replace(/[^0-9.,]/g, "").replace(",", ".");
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

export function enabledTiers(listing: Pick<Listing, "licenses">): LicenseTier[] {
  return (listing.licenses ?? []).filter((t) => t.enabled).sort((a, b) => LICENSE_ORDER.indexOf(a.id) - LICENSE_ORDER.indexOf(b.id));
}

/** The lowest price a buyer can pay for a listing (0 for free downloads is not counted). */
export function startingPrice(listing: Listing): number {
  if (listing.type === "beat") {
    const prices = enabledTiers(listing).map((t) => t.priceCents);
    return prices.length ? Math.min(...prices) : 0;
  }
  if (listing.type === "service") {
    const prices = (listing.packages ?? []).map((p) => p.priceCents);
    return prices.length ? Math.min(...prices) : 0;
  }
  return listing.priceCents ?? 0;
}

export function priceLabel(listing: Listing): string {
  const cents = startingPrice(listing);
  if (cents <= 0) return "Free";
  const multi = listing.type === "beat" ? enabledTiers(listing).length > 1 : listing.type === "service";
  return multi ? `From ${formatPrice(cents)}` : formatPrice(cents);
}

/** Resolves the option a buyer picked into a name and price. Unknown options return null. */
export function optionFor(listing: Listing, optionId: string): { id: string; name: string; priceCents: number } | null {
  if (listing.type === "beat") {
    const found = enabledTiers(listing).find((t) => t.id === optionId);
    return found ? { id: found.id, name: found.name, priceCents: found.priceCents } : null;
  }
  if (listing.type === "service") {
    const found = (listing.packages ?? []).find((p) => p.id === optionId);
    return found ? { id: found.id, name: `${found.name} package`, priceCents: found.priceCents } : null;
  }
  if (optionId !== "standard") return null;
  return { id: "standard", name: "Royalty free license", priceCents: listing.priceCents ?? 0 };
}

export function defaultOptionId(listing: Listing): string {
  if (listing.type === "beat") {
    const tiers = enabledTiers(listing);
    return (tiers.find((t) => t.id === "premium") ?? tiers[0])?.id ?? "basic";
  }
  if (listing.type === "service") return "standard";
  return "standard";
}

const count = (value: number | null, noun: string, singular = noun.replace(/s$/, "")) =>
  value === null ? `Unlimited ${noun}` : value === 0 ? `No ${noun}` : `${value.toLocaleString("en-US")} ${value === 1 ? singular : noun}`;

/** Whether a summary line limits the buyer (drawn muted with a dash instead of a check). */
export const isLimit = (line: string) => /^No /.test(line) && line !== "No credit required";

/** Short, plain-language lines describing a tier's terms, in a stable order. */
export function termsSummary(terms: LicenseTerms): string[] {
  return [
    count(terms.streams, "streams"),
    count(terms.copies, "distribution copies"),
    count(terms.musicVideos, "music videos"),
    terms.radio ? "Radio broadcasting" : "No radio",
    count(terms.performances, "paid performances"),
    terms.stems ? "Stems included" : "No stems",
    terms.creditRequired ? "Credit the creator" : "No credit required",
  ];
}

/** One comparison row value for the comparison sheet. */
export function termValue(terms: LicenseTerms, key: keyof LicenseTerms): string {
  const value = terms[key];
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === null) return "Unlimited";
  if (value === 0) return "None";
  if (value >= 1000000) return `${Number((value / 1000000).toFixed(1))}M`;
  if (value >= 1000) return `${Number((value / 1000).toFixed(1))}k`;
  return String(value);
}

export interface CartLinePrice {
  lineId: string;
  listCents: number;
  paidCents: number;
  /** True when the line is free through the producer's bulk deal. */
  bulkFree: boolean;
}

export interface CartTotals {
  lines: CartLinePrice[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  /** Producers whose deal is partly met: add this many more to unlock a free item. */
  dealHints: { producerId: string; producerName: string; deal: BulkDeal; needed: number }[];
}

/**
 * Applies each producer's "buy N get M free" deal. For every full group of N + M eligible lines
 * from that producer, the M cheapest lines in the group are free. Groups are taken from the most
 * expensive lines down, so the buyer always gets the best price. Exclusive rights never count.
 */
export function priceCart(items: CartItem[], listings: Listing[]): CartTotals {
  const byId = new Map(listings.map((l) => [l.id, l]));
  const lines = new Map<string, CartLinePrice>(items.map((i) => [i.id, { lineId: i.id, listCents: i.priceCents, paidCents: i.priceCents, bulkFree: false }]));
  const groups = new Map<string, { deal: BulkDeal; name: string; items: CartItem[] }>();
  for (const item of items) {
    const listing = byId.get(item.listingId);
    if (!listing?.bulkDeal || item.optionId === "exclusive" || item.priceCents <= 0) continue;
    const group = groups.get(listing.producerId) ?? { deal: listing.bulkDeal, name: listing.producerName, items: [] };
    group.items.push(item);
    groups.set(listing.producerId, group);
  }
  const dealHints: CartTotals["dealHints"] = [];
  for (const [producerId, group] of groups) {
    const size = group.deal.buy + group.deal.free;
    const sorted = [...group.items].sort((a, b) => b.priceCents - a.priceCents);
    const full = Math.floor(sorted.length / size);
    for (let g = 0; g < full; g += 1) {
      const chunk = sorted.slice(g * size, (g + 1) * size);
      for (const free of chunk.slice(group.deal.buy)) {
        const line = lines.get(free.id)!;
        line.paidCents = 0;
        line.bulkFree = true;
      }
    }
    const remainder = sorted.length % size;
    if (remainder > 0) dealHints.push({ producerId, producerName: group.name, deal: group.deal, needed: size - remainder });
  }
  const all = items.map((i) => lines.get(i.id)!);
  const subtotalCents = all.reduce((sum, l) => sum + l.listCents, 0);
  const totalCents = all.reduce((sum, l) => sum + l.paidCents, 0);
  return { lines: all, subtotalCents, discountCents: subtotalCents - totalCents, totalCents, dealHints };
}

export function dealLabel(deal: BulkDeal): string {
  return `Buy ${deal.buy} get ${deal.free} free`;
}

/** The lowest price a buyer can be charged. Card payments cost more than anything below it brings in. */
export const MIN_PRICE_CENTS = 50;

/** Why an option's price cannot be published, or null when it can. */
export function priceIssue({ name, priceCents }: { name: string; priceCents: number }): string | null {
  if (priceCents <= 0) return `Set a price for ${name}.`;
  return priceCents < MIN_PRICE_CENTS ? `${name} must cost at least ${formatPrice(MIN_PRICE_CENTS)}.` : null;
}

/** Problems with a producer's tier setup, in plain words. Empty when it can be published. */
export function validateTiers(tiers: LicenseTier[]): string[] {
  const issues: string[] = [];
  const on = tiers.filter((t) => t.enabled);
  if (on.length === 0) issues.push("Turn on at least one license.");
  for (const t of on) {
    const issue = priceIssue(t);
    if (issue) issues.push(issue);
  }
  const ordered = on.filter((t) => t.priceCents > 0).sort((a, b) => LICENSE_ORDER.indexOf(a.id) - LICENSE_ORDER.indexOf(b.id));
  for (let i = 1; i < ordered.length; i += 1) {
    if (ordered[i].priceCents < ordered[i - 1].priceCents) {
      issues.push(`${ordered[i].name} costs less than ${ordered[i - 1].name}.`);
    }
  }
  return issues;
}

// Preview playback math. Shared with other lanes so every surface plays a listing's preview the same
// way: `previewWindowFor(listing)` gives the audio and the window, `clampSeek` keeps seeks in range.

/** Preview window lengths a producer can choose when posting, in seconds. */
export const PREVIEW_LENGTHS = [15, 30, 45, 60] as const;
export const DEFAULT_PREVIEW_LENGTH = 30;

/** The owner's beats, in a fixed order, so listing ids map to them deterministically. */
export const SHOP_AUDIO: readonly MediaAsset[] = Object.values(AUDIO);

/** FNV-1a hash of a string, as an unsigned 32-bit integer. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The owner beat a listing id maps to. Same id, same beat, every run. */
export function audioIdFor(listingId: string): string {
  return SHOP_AUDIO[hash(listingId) % SHOP_AUDIO.length].id;
}

/**
 * The audio that plays for a listing, or undefined when it has none (every service). A listing from
 * the server plays its own preview or nothing, never a bundled beat.
 */
export function audioFor(listing: Pick<Listing, "id" | "type" | "audioId" | "preview">): MediaAsset | undefined {
  if (listing.type === "service") return undefined;
  if (listing.preview === null) return undefined;
  if (listing.preview && isOnDevice(listing.preview.url)) {
    const uri = currentUri(listing.preview.url);
    return { id: `device_${listing.id}`, kind: "audio", source: { uri }, durationSec: listing.preview.durationSec ?? DEFAULT_PREVIEW_LENGTH, original: listing.preview.path };
  }
  if (listing.preview) {
    return { id: `remote_${listing.id}`, kind: "audio", source: 0, remoteId: listing.id, durationSec: listing.preview.durationSec ?? DEFAULT_PREVIEW_LENGTH, original: listing.preview.path };
  }
  const asset = mediaById(listing.audioId ?? audioIdFor(listing.id));
  return asset?.kind === "audio" ? asset : undefined;
}

/** A sensible default start: a quarter into the track, on a whole second, with room for the window. */
export function defaultPreviewStart(durationSec: number, lengthSec: number = DEFAULT_PREVIEW_LENGTH): number {
  const length = Math.min(lengthSec, durationSec);
  return Math.max(0, Math.min(Math.round(durationSec * 0.25), Math.floor(durationSec - length)));
}

/** Keeps a window inside the track: the length never exceeds the track, the start never runs past it. */
export function clampPreviewWindow(startSec: number, lengthSec: number, durationSec: number): { startSec: number; lengthSec: number } {
  const duration = Math.max(0, durationSec);
  const length = Math.max(0, Math.min(Number.isFinite(lengthSec) ? lengthSec : DEFAULT_PREVIEW_LENGTH, duration));
  const start = Math.max(0, Math.min(Number.isFinite(startSec) ? startSec : 0, duration - length));
  return { startSec: start, lengthSec: length };
}

/** Clamps a seek target to [0, duration - 0.1] so a seek never lands on the very end. */
export function clampSeek(sec: number, durationSec: number): number {
  const max = Math.max(0, durationSec - 0.1);
  if (!Number.isFinite(sec)) return 0;
  return Math.max(0, Math.min(sec, max));
}

export interface PreviewWindow {
  audio: MediaAsset;
  audioId: string;
  durationSec: number;
  startSec: number;
  lengthSec: number;
  endSec: number;
}

/** Where a listing's preview plays: its audio, and the window the producer chose (clamped). Null without audio. */
export function previewWindowFor(listing: Pick<Listing, "id" | "type" | "audioId" | "preview" | "previewStartSec" | "previewLengthSec">): PreviewWindow | null {
  const audio = audioFor(listing);
  if (!audio) return null;
  const wanted = listing.previewLengthSec ?? DEFAULT_PREVIEW_LENGTH;
  const { startSec, lengthSec } = clampPreviewWindow(listing.previewStartSec ?? defaultPreviewStart(audio.durationSec, wanted), wanted, audio.durationSec);
  return { audio, audioId: audio.id, durationSec: audio.durationSec, startSec, lengthSec, endSec: startSec + lengthSec };
}

/** "0:42" for 42.7 seconds. */
export const formatClock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** "Preview 0:42 to 1:12". */
export const previewWindowLabel = (startSec: number, lengthSec: number) => `Preview ${formatClock(startSec)} to ${formatClock(startSec + lengthSec)}`;
