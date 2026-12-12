// Deterministic M1 fixtures. Fictional handles, placeholder media paths on the reserved
// `.invalid` TLD, and no production values. Titles and captions are invented so the local feed
// reads like a real product while staying obviously synthetic.
import type { Beat, Demo, MediaRef, Profile } from "@/src/contracts/m1";
import { contentForFixturePost, KAIYO_POST_SEEDS } from "@/src/data/feedContent";

const media = (path: string, durationSec: number | null, contentType = "audio/mpeg"): MediaRef => ({
  path,
  url: `https://fixtures.invalid/${path}`,
  contentType,
  bytes: 4096,
  durationSec,
});

export const FIXTURE_PROFILES: Profile[] = [
  { id: "profile_ada", handle: "adanightshift", displayName: "Ada Nightshift", avatar: null, role: "producer" },
  { id: "profile_bo", handle: "boriley", displayName: "Bo Riley", avatar: null, role: "artist" },
  { id: "profile_cy", handle: "cylane", displayName: "Cy Lane", avatar: null, role: "artist" },
  { id: "profile_dex", handle: "dexkairo", displayName: "Dex Kairo", avatar: null, role: "producer" },
  { id: "profile_eli", handle: "elimarlowe", displayName: "Eli Marlowe", avatar: null, role: "producer" },
  { id: "profile_dee", handle: "deeokafor", displayName: "Dee Okafor", avatar: null, role: "artist" },
];

const author = (profile: Profile) => ({ id: profile.id, handle: profile.handle, displayName: profile.displayName, avatar: profile.avatar });
const [ada, bo, cy, dex, eli, dee] = FIXTURE_PROFILES;
const PRODUCERS = [ada, dex, eli];
const ARTISTS = [bo, cy, dee];

// [title, genre, mood, musicalKey, bpm, tags, caption]. Beats 13 and 22 (and demo 5) carry very long
// titles on purpose so the feed's 16 -> 14 sp step and two-line clamp are exercised (issue 33).
type BeatSeed = [string, string, string, string | null, number, string[], string | null];
const BEAT_SEEDS: BeatSeed[] = [
  ["Neon Alley", "Trap", "Dark", "F# minor", 142, ["808s", "dark", "night"], "Hungry vocalist wanted."],
  ["Paper Planes at 3AM", "Lo-fi", "Dreamy", "C major", 78, ["tape", "keys", "sleepy"], "Perfect for a soft topline."],
  ["Low Tide", "Ambient", "Chill", null, 70, ["pads", "ocean", "slow"], null],
  ["Velvet Static", "R&B", "Warm", "A minor", 88, ["smooth", "bass", "late"], "Slow jam energy."],
  ["Concrete Garden", "Drill", "Gritty", "D minor", 144, ["sliding 808", "hard", "uk"], "Bring your sharpest bars."],
  ["Glass Hours", "Ambient", "Melancholy", "E minor", 66, ["strings", "cinematic"], null],
  ["Night Bus Home", "Lo-fi", "Chill", "G major", 82, ["jazzy", "vinyl", "sax"], "Window-seat daydreams."],
  ["Solar Flare", "Afrobeat", "Euphoric", "B♭ major", 108, ["percussion", "sunny", "dance"], "Summer-ready groove."],
  ["Cold Coffee", "Boom Bap", "Gritty", null, 90, ["dusty", "drums", "samples"], "Old-school bounce."],
  ["Mirage Drive", "Phonk", "Dark", "C minor", 130, ["cowbell", "drift", "bass"], "Built for speed."],
  ["Slow Burn", "R&B", "Warm", "F major", 74, ["rhodes", "falsetto"], "Room for harmonies."],
  ["Orbit Lights", "House", "Euphoric", "A minor", 124, ["four on the floor", "synth"], "Festival opener."],
  ["Rooftop Rain on a Tuesday When Nobody Called Back and the Kettle Kept Singing", "Lo-fi", "Melancholy", null, 76, ["rain", "guitar", "mellow"], null],
  ["Chrome Heart", "Trap", "Hype", "G minor", 150, ["bounce", "808s", "hook"], "Stadium hook potential."],
  ["Sunday Static", "Boom Bap", "Chill", "D major", 86, ["piano", "easy"], "Lazy-day loops."],
  ["Paper Moon", "Ambient", "Dreamy", "E♭ major", 64, ["harp", "float"], null],
  ["Harbor Lights", "Afrobeat", "Warm", "G major", 102, ["log drum", "guitar"], "Golden-hour vibe."],
  ["Dust & Gold", "Boom Bap", "Gritty", "C minor", 92, ["vinyl", "bass", "dark"], "Raw and ready."],
  ["Midnight Metro", "House", "Dark", null, 126, ["rolling", "club"], "After-hours energy."],
  ["Cloud Nine Loop", "Lo-fi", "Dreamy", "A major", 80, ["chimes", "soft"], null],
  ["Ember Glow", "R&B", "Warm", "B minor", 84, ["moody", "pads"], "Slow and sultry."],
  ["Static Bloom (Extended Night Drive Version) feat. Every Synth in the Garage", "Phonk", "Hype", "F minor", 136, ["lead", "drive", "808s"], "Engine-room energy. Long caption on purpose: the feed shows one line and the post hub shows the whole thing, so this sentence keeps going past any phone width."],
  ["Afterglow", "Trap", "Melancholy", "E minor", 140, ["melodic", "guitar", "808s"], "Emotional topline wanted."],
  ["Last Train Out", "Drill", "Dark", "D♯ minor", 146, ["strings", "hard", "slide"], "Newest drop."],
];

/** Stored viewer-neutral; per-tester flags live in FIXTURE_VIEWER_STATE. */
export const FIXTURE_BEATS: Beat[] = BEAT_SEEDS.map(([title, genre, mood, musicalKey, bpm, tags, caption], index) => {
  const n = index + 1;
  const id = `beat_fx_${String(n).padStart(2, "0")}`;
  const content = contentForFixturePost(id, index, id);
  return {
    id,
    kind: "beat" as const,
    author: author(PRODUCERS[index % PRODUCERS.length]),
    title,
    caption: content.caption ?? caption,
    media: content.media,
    productId: content.productId,
    createdAt: new Date(Date.UTC(2026, 10, 1, 12, n)).toISOString(),
    audio: media(`fixtures/${id}.mp3`, 30 + ((n * 7) % 60)),
    cover: n % 2 === 0 ? media(`fixtures/${id}.jpg`, null, "image/jpeg") : null,
    counts: { likes: n === 8 ? 1240 : ((n * 37) % 400) + 12, saves: n === 8 ? 318 : (n * 11) % 90, demos: 0 },
    viewer: { liked: false, saved: false },
    bpm,
    musicalKey,
    genre,
    mood,
    tags,
  };
});

// [caption, beat number, minute]. Minutes spread the demos through the timeline so For You mixes
// beats and demos instead of clustering them. Demo 5 is the newest post in the fixture set.
const DEMO_SEEDS: [string, number, number][] = [
  ["Late-night topline over this one", 24, 22],
  ["First take, no autotune", 24, 19],
  ["Hook idea in the car", 24, 15],
  ["Whispered verse sketch", 24, 11],
  ["Couldn't stop looping this one so I wrote a whole second verse about the night bus at 3am", 23, 24],
  ["Harmony stack test", 23, 8],
  ["Freestyle in one breath", 3, 3],
  ["Sax-and-vocal duet", 7, 7],
  ["Boom-bap verse, 16 bars", 10, 10],
  ["Drift-night hook", 14, 14],
  ["Island melody pass", 17, 17],
  ["Hype chant, double-time", 20, 20],
];

export const FIXTURE_DEMOS: Demo[] = DEMO_SEEDS.map(([caption, beatNumber, minute], index) => {
  const n = index + 1;
  const id = `demo_fx_${String(n).padStart(2, "0")}`;
  const beatId = `beat_fx_${String(beatNumber).padStart(2, "0")}`;
  const content = contentForFixturePost(id, BEAT_SEEDS.length + index, beatId);
  return {
    id,
    kind: "demo" as const,
    beatId,
    author: author(ARTISTS[index % ARTISTS.length]),
    title: caption,
    caption: content.caption ?? null,
    media: content.media,
    productId: content.productId,
    createdAt: new Date(Date.UTC(2026, 10, 1, 12, minute, 30)).toISOString(),
    audio: media(`fixtures/demo_fx_${n}.mp3`, 14 + ((n * 5) % 40)),
    cover: null,
    counts: { likes: ((n * 29) % 180) + 6, saves: 0, demos: 0 },
    viewer: { liked: false, saved: false },
  };
});

/** The demo user (Kaiyo) as a post author. Not a sandbox tester: the public profile comes from the seeded profiles. */
export const KAIYO_AUTHOR = { id: "producer_kaiyo", handle: "kaiyo", displayName: "Kaiyo", avatar: null };

/** Kaiyo's posts of the owner's own beats and sessions (lane S). Kept apart from FIXTURE_BEATS so the Shop does not list them twice. */
export const FIXTURE_KAIYO_POSTS: Beat[] = KAIYO_POST_SEEDS.map((seed) => ({
  id: seed.id,
  kind: "beat" as const,
  author: { ...KAIYO_AUTHOR },
  title: seed.title,
  caption: seed.caption,
  createdAt: new Date(Date.UTC(2026, 10, 1, 12, seed.at[0], seed.at[1])).toISOString(),
  audio: media(`fixtures/${seed.id}.mp3`, 60),
  cover: null,
  counts: { likes: seed.likes, saves: seed.saves, demos: 0 },
  viewer: { liked: false, saved: false },
  media: seed.content.media,
  productId: seed.content.productId,
  bpm: seed.bpm,
  musicalKey: seed.musicalKey,
  genre: seed.genre,
  mood: seed.mood,
  tags: [],
}));

/** Seeded per-tester viewer flags: viewer profile id -> post id -> flags. Testers never see each other's. */
export const FIXTURE_VIEWER_STATE: Record<string, Record<string, { liked: boolean; saved: boolean }>> = {
  profile_ada: { beat_fx_24: { liked: true, saved: false } },
  profile_bo: { beat_fx_24: { liked: false, saved: true }, demo_fx_01: { liked: true, saved: false } },
  profile_cy: {},
  profile_dex: {},
  profile_eli: {},
  profile_dee: {},
};
