// Uploading media and posting it. The ingest service (docs/media-pipeline.md) checks and converts
// each file and answers with the finished objects; a post then refers to them by path.
import type { Beat, Demo, MediaRef, Post, VideoEdit, VideoOverlay } from "@/src/contracts/m1";
import type { LocalFile } from "@/src/media/files";
import type { Transport, TransportReply } from "@/src/media/transport";
import type { RightsDeclaration } from "@/src/contracts/safety";
import { ContentRejectedError, REJECTED_TEXT, SandboxRepositoryError } from "@/src/repositories/sandboxRepository";

export type UploadErrorCode =
  | "unsupported_media"
  | "too_large"
  | "too_long"
  | "invalid_media"
  | "no_sound"
  | "beat_unavailable"
  | "upload_expired"
  | "rate_limited"
  | "forbidden"
  | "unavailable"
  | "offline"
  /** This build has no upload address, so nothing can be sent. */
  | "not_ready"
  | "cancelled";

export class MediaUploadError extends Error {
  constructor(readonly code: UploadErrorCode) {
    super(`media upload failed: ${code}`);
    this.name = "MediaUploadError";
  }
}

interface Uploads {
  /** A producer's full file. It stays private; only the preview cut from it can be played. */
  master: { options: { previewStartSec: number; previewLengthSec: number }; files: { master: MediaRef; preview?: MediaRef } };
  /** A recorded voice. The server lines it up with the beat and mixes them. */
  take: { options: { beatId: string; leadMs: number; withBeat: boolean }; files: { audio: MediaRef } };
  /** Cut, mixed and given its cover by the server. Without options the file is used as it is. */
  video: { options: Partial<VideoEdit> & { beatId?: string }; files: { video: MediaRef; poster: MediaRef; audio: MediaRef } };
  avatar: { options: Record<string, never>; files: { avatar: MediaRef } };
  cover: { options: Record<string, never>; files: { cover: MediaRef } };
}
export type UploadKind = keyof Uploads;
export type UploadOptions<Kind extends UploadKind> = Uploads[Kind]["options"];
export type UploadedFiles<Kind extends UploadKind> = Uploads[Kind]["files"];

const ROLES: { [Kind in UploadKind]: readonly (keyof UploadedFiles<Kind>)[] } = {
  master: ["master"],
  take: ["audio"],
  video: ["video", "poster", "audio"],
  avatar: ["avatar"],
  cover: ["cover"],
};

export interface UploadRequest<Kind extends UploadKind> {
  /** Sending the same id again returns the first result instead of uploading twice. */
  id: string;
  kind: Kind;
  file: LocalFile;
  options: UploadOptions<Kind>;
  /** 0 to 1 while the file is on its way. Conversion continues after 1. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

interface NewPost {
  /** Made on the device, so a retry after a lost answer does not post twice. */
  id: string;
  title: string;
  caption: string | null;
  audio: MediaRef;
  cover?: MediaRef | null;
  video?: { video: MediaRef; poster: MediaRef } | null;
  /** Stored before the post, so nothing is public without it. */
  rights: RightsDeclaration;
}
export interface NewBeatPost extends NewPost, Pick<Beat, "bpm" | "musicalKey" | "genre" | "mood" | "tags"> {}
export interface NewDemoPost extends NewPost, Pick<Demo, "beatId"> {
  /** The Shop listing it promotes. */
  productId?: string | null;
  overlays?: VideoOverlay[];
  /** What the upload was asked to do. Only a post that stays on this device needs it. */
  edit?: VideoEdit;
}

export interface SandboxMedia {
  upload<Kind extends UploadKind>(request: UploadRequest<Kind>): Promise<UploadedFiles<Kind>>;
  /** `author` is for posts kept on this device. A server knows who is signed in. */
  postBeat(input: NewBeatPost, author?: Post["author"]): Promise<Post>;
  postDemo(input: NewDemoPost, author?: Post["author"]): Promise<Post>;
  /** Shows a listing on its post. Only for posts kept on this device: a server links the two by itself. */
  linkListing?(postId: string, listingId: string): Promise<Post>;
}

const CODES: readonly UploadErrorCode[] = [
  "unsupported_media", "too_large", "too_long", "invalid_media", "no_sound", "beat_unavailable", "upload_expired", "rate_limited", "forbidden", "unavailable",
];

const parse = ({ body }: TransportReply): Record<string, unknown> => {
  try {
    const value: unknown = JSON.parse(body);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** A conversion that is still running answers `rate_limited` with a short wait. A used-up budget asks for longer. */
const LONGEST_WAIT_SEC = 10;
const MAX_FAILURES = 3;
/** Longer than the server's own limit for one conversion (600 seconds). */
const GIVE_UP_AFTER_MS = 11 * 60_000;

const pause = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

export interface UploadDeps {
  /** Origin of the ingest service. */
  ingestUrl: string;
  send: Transport;
  /** The current access token. Read again for every attempt, because a long upload can outlive one. */
  accessToken: () => Promise<string | null>;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
}

export function createUploader({ ingestUrl, send, accessToken, wait = pause, now = Date.now }: UploadDeps): SandboxMedia["upload"] {
  const base = ingestUrl.replace(/\/+$/, "");
  return async <Kind extends UploadKind>({ id, kind, file, options, onProgress, signal }: UploadRequest<Kind>) => {
    const query = new URLSearchParams({ kind, filename: file.name, options: JSON.stringify(options) });
    const url = `${base}/media/${id}?${query.toString()}`;
    const started = now();
    let failures = 0;
    for (;;) {
      if (signal?.aborted) throw new MediaUploadError("cancelled");
      const token = await accessToken();
      if (!token) throw new MediaUploadError("forbidden");
      let reply: TransportReply | null = null;
      try {
        reply = await send({ url, headers: { Authorization: `Bearer ${token}`, "Content-Type": file.mimeType }, file, onProgress, signal });
      } catch {
        if (signal?.aborted) throw new MediaUploadError("cancelled");
      }
      const answer = reply ? parse(reply) : {};
      const files = answer.files as UploadedFiles<Kind> | undefined;
      if (files && ROLES[kind].every((role) => files[role])) return files;

      const code: UploadErrorCode = !reply ? "offline" : CODES.find((item) => item === answer.code) ?? (answer.code === "revoked" || answer.code === "not_invited" ? "forbidden" : "unavailable");
      const retryAfter = typeof answer.retry_after === "number" ? answer.retry_after : null;
      const converting = code === "rate_limited" && retryAfter !== null && retryAfter <= LONGEST_WAIT_SEC;
      const transient = code === "offline" || code === "unavailable";
      if (!converting && !transient) throw new MediaUploadError(code);
      if (transient) failures += 1;
      if (failures >= MAX_FAILURES || now() - started > GIVE_UP_AFTER_MS) throw new MediaUploadError(converting ? "unavailable" : code);
      await wait((retryAfter ?? failures) * 1000);
    }
  };
}

/** One sentence a person can act on. */
export function uploadMessage(cause: unknown): string {
  if (cause instanceof ContentRejectedError) return REJECTED_TEXT;
  const code = cause instanceof MediaUploadError ? cause.code : cause instanceof SandboxRepositoryError && cause.code === "network" ? "offline" : null;
  switch (code) {
    case "unsupported_media": return "That file type isn't supported. Pick another file.";
    case "too_large": return "That file is too big. Pick a smaller one.";
    case "too_long": return "That file is too long. Pick a shorter one.";
    case "invalid_media": return "We couldn't read that file. Pick another one.";
    case "no_sound": return "We couldn't hear anything in that file. Pick another one.";
    case "beat_unavailable": return "This beat is no longer available.";
    case "rate_limited": return "You've uploaded a lot in a short time. Try again later.";
    case "forbidden": return "You can't upload with this account right now.";
    case "not_ready": return "Posting isn't switched on in this version yet. Nothing was uploaded.";
    case "offline": return "No connection. Check your internet and try again.";
    default: return "Something went wrong. Try again.";
  }
}

/** Codes where the same file can never work, so the screen should ask for another one. */
export function needsAnotherFile(cause: unknown): boolean {
  return cause instanceof MediaUploadError && ["unsupported_media", "too_large", "too_long", "invalid_media", "no_sound"].includes(cause.code);
}
