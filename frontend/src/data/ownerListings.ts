// The owner's real beats as Shop listings (lane S, additive). Producer is Kaiyo, the demo user.
// Not wired into SHOP_LISTINGS here: the lead adds `OWNER_LISTINGS` to the catalog at merge so the
// feed's product chips on these beats open a real product page. Ids are stable (`owner_<beat>`).
import { defaultLicenseTiers } from "@/src/data/shopPricing";
import { AUDIO } from "@/src/media/catalog";
import type { Listing, ListingArtwork } from "@/src/types/shop";

const KAIYO = { producerId: "producer_kaiyo", producerName: "Kaiyo", producerHandle: "@kaiyo" } as const;

/** Rounds to a .99 price point (same rule as the Shop catalog). */
const point = (cents: number) => Math.max(99, Math.round(cents / 500) * 500 - 1);

const ART: ListingArtwork[] = [
  { color: "#2B1F3D", ink: "#CCFF00", motif: 0 },
  { color: "#17302A", ink: "#9FF2D7", motif: 1 },
  { color: "#3D1E1E", ink: "#FFB199", motif: 2 },
  { color: "#1E2B3D", ink: "#A9C8FF", motif: 3 },
  { color: "#3A3217", ink: "#F5DD8A", motif: 0 },
  { color: "#2E1530", ink: "#F2A7E6", motif: 1 },
  { color: "#33241A", ink: "#F7C59F", motif: 2 },
];

interface OwnerSeed {
  id: string;
  title: string;
  mediaId: string;
  previewSec: number;
  bpm: number;
  musicalKey: string;
  genre: string;
  moods: string[];
  tags: string[];
  plays: number;
  likes: number;
  description: string;
  day: number;
}

const SEEDS: OwnerSeed[] = [
  { id: "owner_george", title: "George", mediaId: AUDIO.george.id, previewSec: AUDIO.george.durationSec, bpm: 140, musicalKey: "C# minor", genre: "Trap", moods: ["Dark"], tags: ["808s", "bells", "night"], plays: 48200, likes: 2310, description: "Dark trap with bells and a long 808 tail. Room for a vocal from bar one.", day: 28 },
  { id: "owner_dark_forest", title: "Dark Forest", mediaId: AUDIO.darkForest.id, previewSec: AUDIO.darkForest.durationSec, bpm: 72, musicalKey: "D minor", genre: "Ambient", moods: ["Dark", "Melancholy"], tags: ["pads", "cold", "slow"], plays: 15400, likes: 712, description: "Slow and cold, with wide pads and plenty of space for a vocal.", day: 24 },
  { id: "owner_contagious", title: "Contagious", mediaId: AUDIO.contagious.id, previewSec: AUDIO.contagious.durationSec, bpm: 104, musicalKey: "B♭ major", genre: "Afrobeat", moods: ["Euphoric"], tags: ["percussion", "dance", "sunny"], plays: 21900, likes: 845, description: "Bright afro groove with live percussion. Mastered and ready to write to.", day: 26 },
  { id: "owner_very_much_bass", title: "Very Much Bass", mediaId: AUDIO.veryMuchBass.id, previewSec: AUDIO.veryMuchBass.durationSec, bpm: 150, musicalKey: "F minor", genre: "Trap", moods: ["Hype"], tags: ["808s", "bass", "loud"], plays: 39800, likes: 1874, description: "Exactly what it says. Built for car speakers and a loud hook.", day: 27 },
  { id: "owner_step_team_141", title: "Step Team 141", mediaId: AUDIO.stepTeam141.id, previewSec: AUDIO.stepTeam141.durationSec, bpm: 141, musicalKey: "A minor", genre: "Drill", moods: ["Gritty"], tags: ["drill", "slide", "hard"], plays: 27100, likes: 1203, description: "Drill at 141 with sliding 808s and a stepping hi hat pattern.", day: 22 },
  { id: "owner_doamna_diriginta", title: "Doamna Diriginta", mediaId: AUDIO.doamnaDiriginta.id, previewSec: AUDIO.doamnaDiriginta.durationSec, bpm: 142, musicalKey: "E minor", genre: "Drill", moods: ["Melancholy"], tags: ["melodic", "strings", "drill"], plays: 11800, likes: 530, description: "Melodic drill with a string lead. Named after an old form teacher.", day: 20 },
  { id: "owner_swag_it_out", title: "Swag It Out", mediaId: AUDIO.swagItOut.id, previewSec: AUDIO.swagItOut.durationSec, bpm: 145, musicalKey: "G minor", genre: "Trap", moods: ["Hype"], tags: ["bounce", "hook", "808s"], plays: 19600, likes: 964, description: "Bouncy trap with a chant hook. Stems come with the trackout.", day: 25 },
];

/** Kaiyo's tiers: the store defaults at Kaiyo's 1.2 price scale, exclusive on. */
function kaiyoTiers() {
  return defaultLicenseTiers().map((tier) => ({ ...tier, priceCents: point(tier.priceCents * 1.2), enabled: true }));
}

/**
 * Owner beats as listings.
 * Wired into SHOP_LISTINGS (src/data/shopFixtures.ts), which sets audioId from OWNER_LISTING_MEDIA
 * and a default preview window.
 */
export const OWNER_LISTINGS: Listing[] = SEEDS.map((seed, index) => ({
  id: seed.id,
  type: "beat",
  title: seed.title,
  ...KAIYO,
  artwork: ART[index % ART.length],
  previewSec: seed.previewSec,
  bpm: seed.bpm,
  musicalKey: seed.musicalKey,
  genre: seed.genre,
  moods: seed.moods,
  tags: seed.tags,
  plays: seed.plays,
  likes: seed.likes,
  description: seed.description,
  createdAt: new Date(Date.UTC(2026, 10, seed.day, 18)).toISOString(),
  licenses: kaiyoTiers(),
  freeDownload: false,
  offersEnabled: true,
  exclusiveAvailable: true,
  bulkDeal: { buy: 2, free: 1 },
}));

/** Listing id -> bundled media id (`mediaById` in src/media/catalog.ts) for real previews. */
export const OWNER_LISTING_MEDIA: Record<string, string> = Object.fromEntries(SEEDS.map((seed) => [seed.id, seed.mediaId]));
