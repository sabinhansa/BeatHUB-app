import { useMemo, useRef } from "react";

import type { MediaRef, Post } from "@/src/contracts/m1";
import type { LocalFile } from "@/src/media/files";
import { mimeOf } from "@/src/media/files";
import { takeUri } from "@/src/media/takes";
import { MediaUploadError, NewBeatPost, NewDemoPost, SandboxMedia, UploadedFiles, UploadKind, UploadOptions } from "@/src/repositories/mediaUploads";
import type { Demo } from "@/src/types";
import { uuid } from "@/src/utils/uuid";

export type UploadProgress = (fraction: number) => void;

export interface MediaActions {
  /**
   * Uploads a file once. Asking again with the same file and options continues or reuses the first
   * upload, so Try again after a failed post does not send 50 MB twice.
   */
  upload: <Kind extends UploadKind>(kind: Kind, file: LocalFile, options: UploadOptions<Kind>, onProgress?: UploadProgress) => Promise<UploadedFiles<Kind>>;
  postBeat: (input: NewBeatPost) => Promise<Post>;
  postDemo: (input: NewDemoPost) => Promise<Post>;
  /** Called once a posted beat is in the Shop, so its post shows the listing. */
  linkListing: (postId: string, listingId: string) => Promise<void>;
  /** Uploads a kept take, posts it over its beat and marks the draft as posted. */
  postTake: (demo: Demo, onProgress?: UploadProgress) => Promise<Post>;
}

/** The recording behind a draft is no longer on this device. */
export class TakeMissingError extends Error {
  constructor() {
    super("take file is missing");
    this.name = "TakeMissingError";
  }
}

/** The server keeps a finished upload for 30 minutes before an unused file is removed. */
const REUSE_MS = 20 * 60_000;

interface Started {
  id: string;
  files?: UploadedFiles<UploadKind>;
  finishedAt?: number;
}

interface Deps {
  media: SandboxMedia | undefined;
  userId: string | undefined;
  /** Who posts, for posts kept on this device. */
  author?: Post["author"];
  saveDemo: (demo: Demo) => Promise<void>;
  /** Runs a call for the current session only and ends the session when access was refused. */
  inSession: (run: () => Promise<Post>) => Promise<Post>;
}

export function useMediaState({ media, userId, author, saveDemo, inSession }: Deps): MediaActions | null {
  const started = useRef<{ userId?: string; uploads: Map<string, Started> }>({ uploads: new Map() });
  if (started.current.userId !== userId) started.current = { userId, uploads: new Map() };

  const authorRef = useRef(author);
  authorRef.current = author;

  return useMemo<MediaActions | null>(() => {
    if (!media || !userId) return null;

    const upload: MediaActions["upload"] = async (kind, file, options, onProgress) => {
      const { uploads } = started.current;
      const key = JSON.stringify([kind, file.uri, options]);
      let entry = uploads.get(key);
      if (!entry || (entry.finishedAt !== undefined && Date.now() - entry.finishedAt > REUSE_MS)) {
        entry = { id: uuid() };
        uploads.set(key, entry);
      }
      if (entry.files) return entry.files as UploadedFiles<typeof kind>;
      const send = (id: string) => media.upload({ id, kind, file, options, onProgress });
      let files: UploadedFiles<typeof kind>;
      try {
        files = await send(entry.id);
      } catch (cause) {
        if (!(cause instanceof MediaUploadError) || cause.code !== "upload_expired") throw cause;
        entry.id = uuid();
        files = await send(entry.id);
      }
      entry.files = files;
      entry.finishedAt = Date.now();
      return files;
    };

    const postDemo: MediaActions["postDemo"] = (input) => inSession(() => media.postDemo(input, authorRef.current));

    return {
      upload,
      postBeat: (input) => inSession(() => media.postBeat(input, authorRef.current)),
      postDemo,
      linkListing: async (postId, listingId) => {
        if (media.linkListing) await inSession(() => media.linkListing!(postId, listingId));
      },
      postTake: async (demo, onProgress) => {
        const { take } = demo;
        const uri = take && (await takeUri(userId, take.file));
        if (!take || !uri) throw new TakeMissingError();
        // Kept with the draft, so posting again after the app was closed cannot post twice.
        const postId = demo.postId ?? uuid();
        if (!demo.postId) await saveDemo({ ...demo, postId });
        const file: LocalFile = { uri, name: `take.${take.extension}`, mimeType: mimeOf(`take.${take.extension}`), bytes: null, durationSec: Math.max(0, take.durationSec - Math.max(0, take.leadMs) / 1000) };
        const files = await upload("take", file, { beatId: demo.beatId, leadMs: take.leadMs, withBeat: take.withBeat }, onProgress);
        const audio: MediaRef = files.audio;
        // The screen says so next to Post: a take is the person's own recording over a BeatHUB beat.
        const post = await postDemo({ id: postId, title: demo.beatTitle, caption: demo.notes.trim() || null, beatId: demo.beatId, audio, rights: { samples: "none", details: null } });
        await saveDemo({ ...demo, postId, status: "posted" });
        return post;
      },
    };
  }, [inSession, media, saveDemo, userId]);
}
