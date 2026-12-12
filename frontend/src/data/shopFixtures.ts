// Shop fixture catalog. Every feed beat (FIXTURE_BEATS) and every legacy mock beat (MOCK_BEATS)
// has a beat listing keyed by the same id, so "License" on any post resolves to a product page.
// Kits, packs, vocals, presets and services are hand-written below. All names are fictional.
import { MOCK_BEATS } from "@/src/data/mockBeats";
import { FIXTURE_BEATS } from "@/src/data/sandboxFixtures";
import { OWNER_LISTING_MEDIA, OWNER_LISTINGS } from "@/src/data/ownerListings";
import { audioFor, audioIdFor, DEFAULT_PREVIEW_LENGTH, defaultLicenseTiers, defaultPreviewStart, defaultServicePackages } from "@/src/data/shopPricing";
import type { LicenseTier, Listing, ListingArtwork, ServicePackage, ShopProducer } from "@/src/types/shop";

/** Flat artwork fills. Muted, distinct hues with a light ink; never a gradient. */
const ART: [string, string][] = [
  ["#2B1F3D", "#CCFF00"],
  ["#123B34", "#9FF2D7"],
  ["#3D1E1E", "#FFB199"],
  ["#1E2B3D", "#A9C8FF"],
  ["#3A3217", "#F5DD8A"],
  ["#2E1530", "#F2A7E6"],
  ["#17302A", "#CCFF00"],
  ["#33241A", "#F7C59F"],
  ["#1F1F2E", "#D8D2FF"],
  ["#3B1F2B", "#FFC2D4"],
];

export function artworkFor(seed: number): ListingArtwork {
  const [colorValue, ink] = ART[Math.abs(seed) % ART.length];
  return { color: colorValue, ink, motif: Math.abs(seed) % 4 };
}

export const SHOP_PRODUCERS: ShopProducer[] = [
  { id: "producer_kaiyo", name: "Kaiyo", handle: "@kaiyo", bio: "Atlanta producer. Dark trap, drill and slow ambient textures.", location: "Atlanta", followers: 18400, color: "#2B1F3D" },
  { id: "producer_veyra", name: "Veyra", handle: "@veyra", bio: "Rage and boom bap from a basement in Detroit.", location: "Detroit", followers: 9200, color: "#3D1E1E" },
  { id: "producer_lumen", name: "Lumen", handle: "@lumen", bio: "Bright pop, pluggnb and afro grooves. Every kit is tested in real sessions.", location: "London", followers: 26100, color: "#123B34" },
  { id: "producer_mojo", name: "Mojo", handle: "@mojo", bio: "West coast bounce and late night R&B.", location: "Long Beach", followers: 7400, color: "#3A3217" },
  { id: "profile_ada", name: "Ada Nightshift", handle: "@adanightshift", bio: "Trap, ambient and house. Stems on request.", location: "Berlin", followers: 3100, color: "#1E2B3D" },
  { id: "profile_dex", name: "Dex Kairo", handle: "@dexkairo", bio: "Lo-fi and boom bap, recorded to tape first.", location: "Toronto", followers: 2400, color: "#33241A" },
  { id: "profile_eli", name: "Eli Marlowe", handle: "@elimarlowe", bio: "Ambient, afrobeat and phonk. Bulk deals all year.", location: "Lagos", followers: 4800, color: "#17302A" },
  { id: "producer_nadia", name: "Nadia Rae", handle: "@nadiarae", bio: "Session singer. Clean, dry vocals ready to chop.", location: "Nashville", followers: 5600, color: "#3B1F2B" },
  { id: "producer_hollis", name: "Hollis Grant", handle: "@hollismix", bio: "Mix and master engineer. 400+ released records.", location: "New York", followers: 11200, color: "#1F1F2E" },
  { id: "producer_lowfield", name: "Lowfield", handle: "@lowfield", bio: "Sound designer. Drum kits, presets and MIDI for fast sessions.", location: "Melbourne", followers: 21300, color: "#2E1530" },
];

const producer = (id: string) => SHOP_PRODUCERS.find((p) => p.id === id)!;

/** Price scale per producer so the catalog does not read like one template. */
const PRICE_SCALE: Record<string, number> = {
  producer_kaiyo: 1.2,
  producer_veyra: 1,
  producer_lumen: 1.4,
  producer_mojo: 0.9,
  profile_ada: 0.8,
  profile_dex: 0.7,
  profile_eli: 1,
};

/** Rounds to a .99 price point. */
const point = (cents: number) => Math.max(99, Math.round(cents / 500) * 500 - 1);

function tiersFor(producerId: string, seed: number): LicenseTier[] {
  const scale = PRICE_SCALE[producerId] ?? 1;
  return defaultLicenseTiers().map((t) => {
    const priceCents = point(t.priceCents * scale);
    if (t.id === "exclusive") return { ...t, priceCents: point(t.priceCents * scale * (1 + (seed % 3) * 0.25)), enabled: seed % 3 !== 1 };
    if (t.id === "unlimited") return { ...t, priceCents, enabled: seed % 4 !== 2 };
    return { ...t, priceCents };
  });
}

const BULK_PRODUCERS = new Set(["producer_kaiyo", "producer_lumen", "profile_eli"]);

const iso = (day: number, hour = 12) => new Date(Date.UTC(2026, 10, day, hour)).toISOString();

function beatDescription(genre: string, mood: string, bpm: number): string {
  return `${mood} ${genre.toLowerCase()} at ${bpm} BPM. Mixed with headroom for vocals, arranged with an 8 bar intro and a clear hook section.`;
}

const FEED_BEAT_LISTINGS: Listing[] = FIXTURE_BEATS.map((beat, index) => {
  const p = producer(beat.author.id);
  const tiers = tiersFor(p.id, index);
  return {
    id: beat.id,
    type: "beat",
    title: beat.title,
    producerId: p.id,
    producerName: p.name,
    producerHandle: p.handle,
    artwork: artworkFor(index),
    previewSec: beat.audio.durationSec ?? 30,
    bpm: beat.bpm,
    musicalKey: beat.musicalKey,
    genre: beat.genre,
    moods: [beat.mood],
    tags: beat.tags,
    plays: beat.counts.likes * 70 + ((index * 1301) % 5000),
    likes: beat.counts.likes,
    description: beat.caption ? `${beat.caption} ${beatDescription(beat.genre, beat.mood, beat.bpm)}` : beatDescription(beat.genre, beat.mood, beat.bpm),
    createdAt: beat.createdAt,
    licenses: tiers,
    freeDownload: index % 6 === 2,
    offersEnabled: tiers.some((t) => t.id === "exclusive" && t.enabled),
    exclusiveAvailable: tiers.some((t) => t.id === "exclusive" && t.enabled),
    bulkDeal: BULK_PRODUCERS.has(p.id) ? { buy: 2, free: 1 } : null,
  };
});

const LEGACY_BEAT_LISTINGS: Listing[] = MOCK_BEATS.map((beat, index) => {
  const p = producer(beat.producerId);
  const tiers = tiersFor(p.id, index + 2);
  return {
    id: beat.id,
    type: "beat",
    title: beat.title,
    producerId: p.id,
    producerName: p.name,
    producerHandle: p.handle,
    artwork: artworkFor(index + 3),
    previewSec: beat.previewDuration,
    bpm: beat.bpm,
    musicalKey: beat.key || null,
    genre: beat.genre,
    moods: [beat.mood],
    tags: beat.tags.map((t) => t.replace(/^#/, "")),
    plays: beat.previewClicks * 40 + beat.saves,
    likes: beat.saves,
    description: beat.description,
    createdAt: iso(3 + index),
    licenses: tiers,
    freeDownload: index % 5 === 3,
    offersEnabled: tiers.some((t) => t.id === "exclusive" && t.enabled),
    exclusiveAvailable: tiers.some((t) => t.id === "exclusive" && t.enabled),
    bulkDeal: BULK_PRODUCERS.has(p.id) ? { buy: 2, free: 1 } : null,
  };
});

type ItemSeed = Omit<Listing, "producerName" | "producerHandle" | "artwork" | "freeDownload" | "offersEnabled" | "exclusiveAvailable" | "bulkDeal" | "musicalKey" | "bpm"> &
  Partial<Pick<Listing, "freeDownload" | "bulkDeal" | "musicalKey" | "bpm">> & { art: number };

const pkg = (scale: number, overrides: Partial<Record<ServicePackage["id"], Partial<ServicePackage>>> = {}): ServicePackage[] =>
  defaultServicePackages().map((p) => ({ ...p, priceCents: point(p.priceCents * scale), ...overrides[p.id] }));

const ITEM_SEEDS: ItemSeed[] = [
  {
    id: "kit_low_end_theory", type: "drum_kit", title: "Low End Theory Drum Kit", producerId: "producer_lowfield", art: 1,
    previewSec: 28, genre: "Trap", moods: ["Dark", "Hard"], tags: ["808s", "one shots", "trap"], plays: 52400, likes: 3120,
    description: "Tuned 808s, crisp hats and claps pulled from two years of sessions. Every 808 is labelled with its key.",
    createdAt: iso(28), priceCents: 2999, contents: ["32 808s, labelled by key", "48 hi-hats and rolls", "24 claps and snares", "12 FX risers"], bulkDeal: { buy: 2, free: 1 },
  },
  {
    id: "kit_tape_dust", type: "drum_kit", title: "Tape Dust Drums", producerId: "profile_dex", art: 7,
    previewSec: 24, genre: "Boom Bap", moods: ["Gritty", "Warm"], tags: ["dusty", "vinyl", "breaks"], plays: 18200, likes: 940,
    description: "Breaks and one shots bounced to cassette and back. Swing is baked into the loops, the one shots stay dry.",
    createdAt: iso(25), priceCents: 1999, contents: ["20 drum breaks at 86 to 94 BPM", "60 one shots", "Tape noise beds"],
  },
  {
    id: "kit_club_tools", type: "drum_kit", title: "Club Tools Vol. 2", producerId: "producer_lumen", art: 4,
    previewSec: 20, genre: "House", moods: ["Euphoric"], tags: ["house", "percussion", "club"], plays: 9100, likes: 410,
    description: "Kicks that sit under a bassline, shakers with real hands behind them and fills for every 16 bars.",
    createdAt: iso(29), priceCents: 0, freeDownload: true, contents: ["16 kicks", "40 percussion loops", "24 fills"],
  },
  {
    id: "pack_night_market", type: "sample_pack", title: "Night Market Sample Pack", producerId: "producer_kaiyo", art: 0,
    previewSec: 30, bpm: 140, musicalKey: "F# minor", genre: "Trap", moods: ["Dark", "Cinematic"], tags: ["melodies", "strings", "royalty free"], plays: 31800, likes: 2210,
    description: "Fifteen composed melodies with strings, bells and choirs. Royalty free for releases, credit appreciated.",
    createdAt: iso(27), priceCents: 3499, contents: ["15 melody loops with stems", "Key and BPM in every file name"], bulkDeal: { buy: 2, free: 1 },
  },
  {
    id: "pack_sunroom", type: "sample_pack", title: "Sunroom Soul Samples", producerId: "producer_mojo", art: 4,
    previewSec: 30, bpm: 92, musicalKey: "E♭ major", genre: "Soul", moods: ["Warm", "Smooth"], tags: ["soul", "rhodes", "live"], plays: 14600, likes: 780,
    description: "Live rhodes, bass and guitar recorded in one room. Made to be chopped.",
    createdAt: iso(20), priceCents: 2499, contents: ["12 compositions", "Separate rhodes, bass and guitar stems"],
  },
  {
    id: "loop_glass_keys", type: "loop", title: "Glass Keys Loop", producerId: "producer_lumen", art: 8,
    previewSec: 16, bpm: 138, musicalKey: "B minor", genre: "Pluggnb", moods: ["Dreamy"], tags: ["keys", "pluggnb", "loop"], plays: 7400, likes: 520,
    description: "An 8 bar bell and piano loop. Leave room for the 808 underneath.",
    createdAt: iso(30), priceCents: 999, contents: ["Full loop WAV", "Bells and piano stems"], bulkDeal: { buy: 2, free: 1 },
  },
  {
    id: "loop_harbor_guitar", type: "loop", title: "Harbor Guitar Loop", producerId: "profile_eli", art: 1,
    previewSec: 16, bpm: 102, musicalKey: "G major", genre: "Afrobeat", moods: ["Warm"], tags: ["guitar", "afro", "highlife"], plays: 5300, likes: 260,
    description: "A clean highlife guitar figure, played live and quantized lightly.",
    createdAt: iso(26), priceCents: 0, freeDownload: true, contents: ["Loop WAV, 4 bars"],
  },
  {
    id: "vox_after_hours", type: "acapella", title: "After Hours Acapella", producerId: "producer_nadia", art: 9,
    previewSec: 30, bpm: 88, musicalKey: "A minor", genre: "R&B", moods: ["Warm", "Late night"], tags: ["female vocal", "hook", "dry"], plays: 21900, likes: 1640,
    description: "A full hook and two verses, dry and tuned lightly. Harmonies come as separate files.",
    createdAt: iso(29, 18), priceCents: 3999, contents: ["Lead vocal, dry", "Three harmony stacks", "Ad libs"],
  },
  {
    id: "vox_hook_pack", type: "acapella", title: "Hook Chops Vocal Pack", producerId: "producer_nadia", art: 5,
    previewSec: 20, bpm: 140, musicalKey: null, genre: "Pop", moods: ["Bright"], tags: ["vocal chops", "pop", "hooks"], plays: 12100, likes: 830,
    description: "Thirty short phrases and chops sung in key, ready to drag into a pop or pluggnb session.",
    createdAt: iso(22), priceCents: 1999, contents: ["30 vocal chops", "Labelled by key"],
  },
  {
    id: "midi_cinematic_keys", type: "midi_kit", title: "Cinematic Keys MIDI Kit", producerId: "producer_lowfield", art: 3,
    previewSec: 24, genre: "Trap", moods: ["Cinematic", "Dark"], tags: ["midi", "chords", "melodies"], plays: 16800, likes: 990,
    description: "Chord progressions and top lines as MIDI, so you pick the sound. Works in any DAW.",
    createdAt: iso(24), priceCents: 2499, contents: ["40 chord progressions", "40 melodies", "Labelled by key and BPM"], bulkDeal: { buy: 2, free: 1 },
  },
  {
    id: "midi_neo_soul", type: "midi_kit", title: "Neo Soul Voicings", producerId: "producer_mojo", art: 7,
    previewSec: 20, genre: "R&B", moods: ["Smooth"], tags: ["midi", "neo soul", "chords"], plays: 6100, likes: 340,
    description: "Ninth and eleventh chord voicings played by hand, velocity intact.",
    createdAt: iso(19), priceCents: 1499, contents: ["25 progressions", "Bass lines for each"],
  },
  {
    id: "preset_serum_night", type: "preset", title: "Night Drive Serum Bank", producerId: "producer_lowfield", art: 5,
    previewSec: 24, genre: "Phonk", moods: ["Dark"], tags: ["serum", "presets", "bass"], plays: 23400, likes: 1510,
    description: "Plucks, leads and reese basses for Serum. Macros mapped on every patch.",
    createdAt: iso(30, 9), priceCents: 2999, contents: ["64 Serum presets", "Macros mapped", "Demo project"], bulkDeal: { buy: 2, free: 1 },
  },
  {
    id: "preset_omni_pads", type: "preset", title: "Soft Focus Pads", producerId: "profile_ada", art: 3,
    previewSec: 24, genre: "Ambient", moods: ["Dreamy", "Chill"], tags: ["pads", "vital", "ambient"], plays: 4200, likes: 210,
    description: "Slow evolving pads for Vital, the free synth. Good under a vocal or on their own.",
    createdAt: iso(18), priceCents: 0, freeDownload: true, contents: ["30 Vital presets"],
  },
  {
    id: "svc_mix_master", type: "service", title: "Mixing and mastering", producerId: "producer_hollis", art: 8,
    previewSec: 30, genre: "Any genre", moods: ["Polished"], tags: ["mixing", "mastering", "engineer"], plays: 8800, likes: 620,
    description: "Send your stems and a reference. You get a radio ready mix and master with notes on every change.",
    createdAt: iso(27, 15), packages: pkg(1.2, {
      basic: { includes: ["Master only", "One revision"] },
      standard: { includes: ["Mix and master", "Three revisions", "Instrumental version"] },
      premium: { includes: ["Mix and master", "Five revisions", "Instrumental and clean versions", "Video call"] },
    }),
  },
  {
    id: "svc_master_only", type: "service", title: "Stem mastering", producerId: "producer_hollis", art: 2,
    previewSec: 20, genre: "Any genre", moods: ["Loud", "Clean"], tags: ["mastering", "streaming"], plays: 3900, likes: 150,
    description: "Mastering for streaming loudness, with a separate version for vinyl or club if you need it.",
    createdAt: iso(21), packages: pkg(0.5, { premium: { includes: ["Streaming and club masters", "Five revisions", "DDP for CD"] } }),
  },
  {
    id: "svc_custom_beat", type: "service", title: "Custom beat made for you", producerId: "producer_kaiyo", art: 0,
    previewSec: 30, genre: "Trap", moods: ["Dark"], tags: ["custom beat", "exclusive", "trap"], plays: 6600, likes: 480,
    description: "Tell me the vibe and send two references. You get an exclusive beat with full ownership of the instrumental.",
    createdAt: iso(26, 20), packages: pkg(2, {
      basic: { includes: ["One beat, MP3 and WAV", "One revision"] },
      standard: { includes: ["One beat with stems", "Three revisions"] },
      premium: { includes: ["One beat with stems", "Arrangement for your vocal", "Five revisions"] },
    }),
  },
  {
    id: "svc_feature_verse", type: "service", title: "Feature verse or hook", producerId: "producer_nadia", art: 9,
    previewSec: 30, genre: "R&B", moods: ["Warm"], tags: ["feature", "vocals", "hook"], plays: 4700, likes: 390,
    description: "A sung hook or verse on your record, written to your brief. Dry vocals and harmonies included.",
    createdAt: iso(23), packages: pkg(1.5, {
      basic: { includes: ["Hook, 8 bars", "One revision"] },
      standard: { includes: ["Verse or hook, 16 bars", "Harmonies", "Two revisions"] },
      premium: { includes: ["Verse and hook", "Harmonies and ad libs", "Promo clip"] },
    }),
  },
];

const ITEM_LISTINGS: Listing[] = ITEM_SEEDS.map(({ art, ...seed }) => {
  const p = producer(seed.producerId);
  return {
    bpm: null,
    musicalKey: null,
    freeDownload: false,
    bulkDeal: null,
    ...seed,
    producerName: p.name,
    producerHandle: p.handle,
    artwork: artworkFor(art),
    offersEnabled: false,
    exclusiveAvailable: false,
  };
});

/** Everything the Shop sells out of the box. Hand-written items first, then the feed's beats. */
const OWNER_SHOP_LISTINGS: Listing[] = OWNER_LISTINGS.map((listing) => ({ ...listing, audioId: OWNER_LISTING_MEDIA[listing.id] ?? listing.audioId }));

export const SHOP_LISTINGS: Listing[] = [...OWNER_SHOP_LISTINGS, ...ITEM_LISTINGS, ...FEED_BEAT_LISTINGS, ...LEGACY_BEAT_LISTINGS].map(withPreview);

/** Every listing except services plays one of the owner's beats, with a 30 second window a quarter in. */
function withPreview(listing: Listing): Listing {
  if (listing.type === "service") return listing;
  const audioId = listing.audioId ?? audioIdFor(listing.id);
  const audio = audioFor({ ...listing, audioId });
  if (!audio) return listing;
  const lengthSec = Math.min(DEFAULT_PREVIEW_LENGTH, Math.floor(audio.durationSec));
  return { ...listing, audioId, previewStartSec: defaultPreviewStart(audio.durationSec, lengthSec), previewLengthSec: lengthSec };
}

export const SHOP_GENRES = ["Trap", "Drill", "R&B", "Lo-fi", "Boom Bap", "Afrobeat", "House", "Ambient", "Phonk", "Pop"] as const;
export const SHOP_MOODS = ["Dark", "Chill", "Warm", "Dreamy", "Euphoric", "Gritty", "Melancholy", "Hype"] as const;
export const SHOP_KEYS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
