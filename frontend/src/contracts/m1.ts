// M1 shared contract (sandbox identity, profiles and posts), pinned by the Technical Lead.
// Do not change without the Technical Lead. Maps one to one to the Postgres tables the backend writes.

export type ProductRole = "producer" | "artist"; // switchable profile role, never an authorization level
export type Lane = "for_you" | "beats" | "demos";
export type ErrorCode = "not_invited" | "code_expired" | "revoked" | "forbidden" | "not_found" | "rate_limited" | "wrong_account" | "network";
export interface RepoError {
  code: ErrorCode;
  retryable: boolean; // network is the only retryable code
}

export interface MediaRef {
  path: string;
  url: string | null; // short-lived signed URL, null when unavailable
  contentType: string;
  bytes: number;
  durationSec: number | null;
}

export interface VideoRef extends MediaRef {
  width: number;
  height: number;
}

export interface Profile {
  id: string;
  handle: string; // unique, lowercase, 3-24 of [a-z0-9_]
  displayName: string;
  avatar: MediaRef | null;
  role: ProductRole;
}

export type Session =
  | { status: "signed_out" }
  | { status: "signed_in"; profile: Profile }
  | { status: "denied"; error: RepoError }; // not invited, revoked or suspended

/**
 * What a post shows (demo lane S, additive). `assetId` names bundled demo media (`src/media/catalog.ts`);
 * posts without `media` show generated artwork and play `audio`.
 */
export interface PostMedia {
  kind: "video" | "audio";
  assetId: string;
}

/**
 * How an uploaded video is finished. The server bakes it in. Seconds are positions in the picked file,
 * except `beatStartSec`, which is one in the beat. Volumes go from 0 to 1.
 */
export interface VideoEdit {
  startSec: number;
  lengthSec: number;
  /** The picture people see before the video plays. */
  coverSec: number;
  /** The beat mixed under the video. A shorter beat starts over. */
  beatId: string | null;
  beatStartSec: number;
  voiceVolume: number;
  beatVolume: number;
}

export type OverlayInk = "white" | "black" | "blue" | "yellow" | "pink" | "green";

/** Text on a video. `x` and `y` place its middle, from 0 to 1 of the picture's box. */
export interface VideoOverlay {
  text: string;
  x: number;
  y: number;
  ink: OverlayInk;
  /** Drawn on a filled box in `ink`. */
  filled: boolean;
}

export interface PostBase {
  id: string;
  author: Pick<Profile, "id" | "handle" | "displayName" | "avatar">;
  title: string;
  caption: string | null;
  createdAt: string; // ISO 8601 UTC
  audio: MediaRef;
  cover: MediaRef | null;
  /** `comments`, `shares` and `plays` are additive; adapters that do not send them leave them out. */
  counts: { likes: number; saves: number; demos: number; comments?: number; shares?: number; plays?: number };
  viewer: { liked: boolean; saved: boolean };
  /** Optional media (video, or audio over artwork). Additive; adapters that do not send it leave it out. */
  media?: PostMedia;
  /** Uploaded video, with its own sound. `width` and `height` are the picture as shown, after rotation. */
  video?: VideoRef | null;
  /** The video's first picture. */
  poster?: MediaRef | null;
  /** Text drawn over the video. */
  overlays?: VideoOverlay[];
  /** Only on posts kept on this device: nothing converted their file, so the player applies the edit. */
  edit?: VideoEdit;
  /** Optional Shop listing attached to the post (one product). */
  productId?: string | null;
}
export interface Beat extends PostBase {
  kind: "beat";
  bpm: number;
  musicalKey: string | null;
  genre: string;
  mood: string;
  tags: string[]; // audio.durationSec <= 90
}
export interface Demo extends PostBase {
  kind: "demo";
  /** The beat it was recorded on, or the one tagged on a video. Only a video can go without. */
  beatId: string | null; // audio.durationSec <= 60
  /** Only a take kept on this device: `audio` is the voice alone, played over the beat. The server mixes the two. */
  voiceOver?: { leadMs: number; withBeat: boolean };
}
export type Post = Beat | Demo;

export interface Page<T> {
  items: T[];
  nextCursor: string | null; // opaque, ordered createdAt desc then id desc
}
export interface PageOptions {
  cursor?: string | null;
  limit?: number; // 1-50, default 20
}
