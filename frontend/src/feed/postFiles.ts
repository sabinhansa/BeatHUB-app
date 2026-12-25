// A live post's private files. Links in a post are short lived, so a refused one is renewed exactly
// once by reading the post again. A second refusal is a real failure, never a loop.
import type { MediaRef, Post } from "@/src/contracts/m1";
import { isOnDevice } from "@/src/media/deviceFiles";
import { loadMedia, MediaFetchError } from "@/src/media/mediaCache";
import type { MediaRequest } from "@/src/repositories/sandboxRepository";

export type PostFileRole = "audio" | "cover" | "poster" | "video";

export interface PostFileDeps {
  /** Re-reads the post, which renews its links. */
  getPost: (id: string) => Promise<Post>;
  mediaRequest: (ref: MediaRef) => Promise<MediaRequest | null>;
}

const EXPIRY_MARGIN_SEC = 30;

/** Whether a signed link is about to expire, or has. Links without an expiry never do. */
export function linkExpired(url: string, now = Date.now()): boolean {
  const expiry = /[?&]bh_exp=(\d+)/.exec(url);
  return expiry !== null && Number(expiry[1]) * 1000 - now < EXPIRY_MARGIN_SEC * 1000;
}

async function withRenewal<Value>(post: Post, role: PostFileRole, deps: PostFileDeps, read: (ref: MediaRef) => Promise<Value>): Promise<Value> {
  const ref = post[role];
  if (!ref) throw new MediaFetchError("refused");
  try {
    return await read(ref);
  } catch (cause) {
    if (!(cause instanceof MediaFetchError) || cause.reason !== "refused") throw cause;
  }
  const fresh = (await deps.getPost(post.id))[role];
  if (!fresh) throw new MediaFetchError("refused");
  return read(fresh);
}

/** Fetches a post's file to this device. Rejects with a `MediaFetchError`, or the read error of the renewal. */
export function loadPostFile(post: Post, role: PostFileRole, deps: PostFileDeps): Promise<string> {
  return withRenewal(post, role, deps, async (ref) => {
    if (isOnDevice(ref.url)) return ref.url;
    const request = await deps.mediaRequest(ref);
    if (!request) throw new MediaFetchError("refused");
    return loadMedia(ref.path, request);
  });
}

/** A link that a video player can stream from. The server checks it on every range the player asks for. */
export function streamPostFile(post: Post, role: PostFileRole, deps: PostFileDeps): Promise<MediaRequest> {
  return withRenewal(post, role, deps, async (ref) => {
    if (isOnDevice(ref.url)) return { uri: ref.url, headers: {} };
    const request = ref.url && !linkExpired(ref.url) ? await deps.mediaRequest(ref) : null;
    if (!request) throw new MediaFetchError("refused");
    return request;
  });
}
