import { ArtistResponse, BetaSubmission, DemoDraft, ProfileDetails } from "@/src/types";

// Mock "Artist responses" (demos recorded over beats) shown on Beat Detail
// and the Producer "Responses" tab.
export const MOCK_RESPONSES: ArtistResponse[] = [
  {
    id: "resp_01",
    beatId: "beat_01",
    artistName: "Nova Cain",
    handle: "@novacain",
    caption: "First take, no edits. This pocket is crazy 🔥",
    duration: 24,
    likes: 312,
  },
  {
    id: "resp_02",
    beatId: "beat_01",
    artistName: "Reyes",
    handle: "@reyes",
    caption: "Hook idea, might be the one.",
    duration: 18,
    likes: 188,
  },
  {
    id: "resp_03",
    beatId: "beat_01",
    artistName: "Tia M",
    handle: "@tiam",
    caption: "Melodic verse over those 808s.",
    duration: 31,
    likes: 145,
  },
  {
    id: "resp_04",
    beatId: "beat_02",
    artistName: "Glitchard",
    handle: "@glitchard",
    caption: "Went full rage on this one.",
    duration: 22,
    likes: 420,
  },
  {
    id: "resp_05",
    beatId: "beat_08",
    artistName: "Saint Vega",
    handle: "@saintvega",
    caption: "Cinematic intro flow.",
    duration: 27,
    likes: 263,
  },
  {
    id: "resp_06",
    beatId: "beat_02",
    artistName: "Mara",
    handle: "@mara",
    caption: "Layered some harmonies on the drop.",
    duration: 20,
    likes: 156,
  },
];

// Pre-seeded demos for the demo persona (Kaiyo makes beats and records over other people's too).
// Posted ones show in Profile > Posts; drafts sit in the Drafts row.
export const SEED_DRAFTS: DemoDraft[] = [
  {
    id: "draft_seed_1",
    beatId: "beat_02",
    beatTitle: "Dark Rage Loop",
    producerName: "Veyra",
    notes: "Verse 1 idea: angrier delivery on the second half.",
    durationLabel: "0:22",
    status: "posted",
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    id: "draft_seed_2",
    beatId: "beat_05",
    beatTitle: "Lost Signal",
    producerName: "Veyra",
    notes: "Humming a melody, no lyrics yet.",
    durationLabel: "0:34",
    status: "draft",
    createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
  },
  {
    id: "draft_seed_3",
    beatId: "beat_04",
    beatTitle: "Neon Summer",
    producerName: "Lumen",
    notes: "Hook idea, doubled on the last line.",
    durationLabel: "0:28",
    status: "posted",
    createdAt: new Date(Date.now() - 86400000 * 1).toISOString(),
  },
  {
    id: "draft_seed_4",
    beatId: "beat_06",
    beatTitle: "G-Funk Cruise",
    producerName: "Mojo",
    notes: "Late night verse, one take.",
    durationLabel: "0:41",
    status: "posted",
    createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
  },
];

// Admin / Beta review queue.
export const MOCK_SUBMISSIONS: BetaSubmission[] = [
  { id: "sub_01", title: "Phantom Limb", producer: "@kaiyo", genre: "Trap", bpm: 140, key: "E minor", status: "pending" },
  { id: "sub_02", title: "Glass Towers", producer: "@lumen", genre: "Pop", bpm: 118, key: "G major", status: "pending" },
  { id: "sub_03", title: "Riot Theory", producer: "@veyra", genre: "Rage", bpm: 158, key: "A minor", status: "pending" },
  { id: "sub_04", title: "Soft Static", producer: "@mojo", genre: "R&B", bpm: 96, key: "B♭ major", status: "approved" },
  { id: "sub_05", title: "Backstreet", producer: "@kaiyo", genre: "Drill", bpm: 146, key: "F minor", status: "approved" },
  { id: "sub_06", title: "Overexposed", producer: "@lumen", genre: "Hyperpop", bpm: 132, key: "C major", status: "rejected" },
];

export const BETA_STATS = {
  waitlist: 4821,
  submissions: 38,
  approvedBeats: 214,
  artistTesters: 1290,
};

export const PRODUCER_PROFILE = {
  name: "Kaiyo",
  handle: "@kaiyo",
  bio: "Atlanta-based producer. Dark trap, drill & ambient textures.",
  genres: ["Trap", "Drill", "Ambient"],
};

/**
 * Seeded Profile details for the demo account (`<userId>:<storage key>`). Everybody has the same
 * kind of profile; DataContext reads the `producer` key for everyone (see UNIFIED_PROFILE_KEY), and
 * the `artist` entry is kept only for older stored sessions. Anyone else starts from EMPTY_PROFILE.
 * Links are plausible examples for the demo, not real accounts.
 */
export const SEED_PROFILES: Record<string, ProfileDetails> = {
  "producer_kaiyo:producer": {
    displayName: "Kaiyo",
    handle: "@kaiyo",
    bio: "Atlanta producer and writer. Dark trap, drill and ambient beats, and demos over other people's. Customs by request.",
    followers: 12400,
    following: 318,
    plays: 1280000,
    links: {
      spotify: "https://open.spotify.com/artist/4kaiyoBeatHubDemo01",
      soundcloud: "https://soundcloud.com/kaiyo-beats",
      youtube: "https://www.youtube.com/@kaiyobeats",
    },
  },
  "producer_kaiyo:artist": {
    displayName: "Nova Cain",
    handle: "@novacain",
    bio: "Singer and songwriter from Houston. Late night R&B over cold drums.",
    followers: 8230,
    following: 412,
    plays: 356000,
    links: {
      spotify: "https://open.spotify.com/artist/7novaCainBeatHubDemo",
      appleMusic: "https://music.apple.com/us/artist/nova-cain/1600000001",
      youtube: "https://www.youtube.com/@novacain",
    },
  },
};

export const EMPTY_PROFILE: ProfileDetails = { bio: "", followers: 0, following: 0, plays: 0, links: {} };
