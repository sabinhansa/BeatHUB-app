// Shared domain types. These mirror the eventual Supabase schema so the
// mock services can be swapped for real queries with minimal changes.

export type Role = "artist" | "producer";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  handle: string;
}

export interface Session {
  user: SessionUser;
  role: Role | null;
}

export type LicenseType = "Basic Lease" | "Premium Lease" | "Exclusive";

export type BeatStatus = "published" | "pending" | "draft";

export interface Beat {
  id: string;
  producerId: string;
  title: string;
  producerName: string;
  producerHandle: string;
  bpm: number;
  key: string;
  genre: string;
  mood: string;
  tags: string[];
  gradient: [string, string];
  previewDuration: number; // seconds
  price: number; // USD
  licenseType: LicenseType;
  saves: number;
  demos: number;
  description: string;
  status: BeatStatus;
  previewClicks: number;
  coverUrl?: string;
  previewUrl?: string;
}

export interface ArtistResponse {
  id: string;
  beatId: string;
  artistName: string;
  handle: string;
  caption: string;
  duration: number; // seconds
  likes: number;
}

export type DraftStatus = "draft" | "posted";

export interface Demo {
  id: string;
  beatId: string;
  beatTitle: string;
  producerName: string;
  notes: string;
  durationLabel: string;
  status: DraftStatus;
  createdAt: string; // ISO
  /** The recording. Older drafts and seeded demos have none. */
  take?: Take;
  /** The feed post made from this draft, chosen before the first attempt so that a retry can't post twice. */
  postId?: string;
}

export interface Take {
  /** Name inside this person's takes folder (src/media/takes.ts). */
  file: string;
  /** Without the dot. */
  extension: string;
  durationSec: number;
  /** How far into the recording the beat starts, in milliseconds. Negative when the voice starts late. */
  leadMs: number;
  /** True when the beat has to be mixed in. False when the microphone already picked it up. */
  withBeat: boolean;
}

export type DemoDraft = Demo;

export type FeedLane = "foryou" | "beats" | "demos";

export type FeedItem =
  | { type: "beat"; beat: Beat }
  | { type: "demo"; response: ArtistResponse; beat: Beat };

export interface BeatDraftInput {
  title: string;
  genre: string;
  mood: string;
  bpm: string;
  key: string;
  tags: string;
  description: string;
  price: string;
  licenseType: LicenseType;
  coverAdded: boolean;
  audioAdded: boolean;
  rightsConfirmed: boolean;
  /** Bundled placeholder picks (`bundled://cover/<n>`, `bundled://preview/<id>`). Optional. */
  coverUrl?: string;
  previewUrl?: string;
}

export interface Submission {
  id: string;
  beatId?: string;
  title: string;
  producer: string;
  genre: string;
  bpm: number;
  key: string;
  status: "pending" | "approved" | "rejected";
}


export type BetaSubmission = Submission;

export interface FeedbackEntry {
  tried: string;
  confusing: string;
  wouldFindBeats: boolean | null;
  wouldRecord: boolean | null;
  missingFeature: string;
  rating: number;
}

// Analytics event names prepared for later wiring to Supabase / PostHog.
export type AnalyticsEvent =
  | "beat_play"
  | "beat_skip"
  | "beat_save"
  | "beat_unsave"
  | "beat_detail_open"
  | "record_started"
  | "record_saved"
  | "download_preview_clicked"
  | "license_clicked"
  | "beat_submission_created";

// Profile details (demo lane C): what the Profile header shows beyond the session identity.
// Fixture-backed through MockRepository and read through `useData().viewerProfile`.

/** Music platform profile URLs, stored normalised to https. Every field is optional. */
export interface ProfileLinks {
  spotify?: string;
  appleMusic?: string;
  soundcloud?: string;
  youtube?: string;
}

export type MusicPlatform = keyof ProfileLinks;

export interface ProfileDetails {
  /** Overrides the session name on the Profile header (seeded demo personas). */
  displayName?: string;
  /** Overrides the session handle on the Profile header (seeded demo personas). */
  handle?: string;
  bio: string;
  followers: number;
  following: number;
  plays: number;
  links?: ProfileLinks;
  /** The profile photo: a local image on fixtures, the uploaded photo on a live session. Absent shows the generated avatar. */
  avatarUri?: string;
}

/** What Profile settings saves. `avatarUri: null` removes the photo. */
export interface ProfileEdit {
  displayName: string;
  handle: string;
  bio: string;
  avatarUri: string | null;
}

export * from "./shop";
