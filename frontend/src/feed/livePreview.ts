// Live preview playback (issue 42). This controller turns a post into audible sound: it fetches the
// post's private preview to this device, which renews a refused link once, and plays the file. A newer
// post always wins over a slow earlier one. It never logs a URL or a token.

import type { Post } from "@/src/contracts/m1";
import type { PlaybackClock } from "@/src/feed/clock";
import { MediaFetchError } from "@/src/media/mediaCache";
import { toRepoError } from "@/src/repositories/sandboxRepository";

export type PreviewState =
  | { status: "idle" }
  | { status: "loading"; postId: string }
  | { status: "playing"; postId: string }
  /** `unavailable` can be retried; `removed` means the server no longer returns the post. */
  | { status: "failed"; postId: string; reason: "unavailable" | "removed" | "offline" };

/** The sound-making part. The real one wraps expo-audio; tests inject a recording fake. */
export interface PreviewEngine {
  /** Plays a file. The file that was stopped last continues where it was. */
  start(uri: string): Promise<void>;
  stop(): void;
  /** Frees the player. */
  release?(): void;
  /** Position of the file that is loaded, for the progress line. */
  clock?: PlaybackClock;
}

export interface LivePreviewDeps {
  engine: PreviewEngine;
  /** Fetches the post's preview to this device (`loadPostFile`). */
  load: (post: Post) => Promise<string>;
  onState?: (state: PreviewState) => void;
  /** The server stopped returning this post (taken down, blocked or muted). */
  onRemoved?: (postId: string) => void;
}

export interface LivePreview {
  play(post: Post): Promise<void>;
  stop(): void;
  retry(): Promise<void>;
  state(): PreviewState;
}

function reasonOf(cause: unknown): "unavailable" | "removed" | "offline" {
  if (cause instanceof MediaFetchError) return cause.reason === "unreachable" ? "offline" : "unavailable";
  const { code, retryable } = toRepoError(cause);
  if (code === "not_found") return "removed";
  return retryable ? "offline" : "unavailable";
}

export function createLivePreview(deps: LivePreviewDeps): LivePreview {
  let current: PreviewState = { status: "idle" };
  let last: Post | null = null;
  let token = 0;

  const set = (next: PreviewState) => {
    current = next;
    deps.onState?.(next);
  };

  async function run(post: Post, mine: number): Promise<void> {
    const alive = () => mine === token;
    set({ status: "loading", postId: post.id });
    let uri: string;
    try {
      uri = await deps.load(post);
    } catch (cause) {
      if (!alive()) return;
      const reason = reasonOf(cause);
      if (reason === "removed") deps.onRemoved?.(post.id);
      set({ status: "failed", postId: post.id, reason });
      return;
    }
    if (!alive()) return;
    try {
      await deps.engine.start(uri);
    } catch {
      if (alive()) set({ status: "failed", postId: post.id, reason: "unavailable" });
      return;
    }
    if (alive()) set({ status: "playing", postId: post.id });
  }

  return {
    async play(post) {
      if ((current.status === "playing" || current.status === "loading") && current.postId === post.id) return;
      token += 1;
      deps.engine.stop();
      last = post;
      await run(post, token);
    },
    stop() {
      token += 1;
      deps.engine.stop();
      last = null;
      if (current.status !== "idle") set({ status: "idle" });
    },
    async retry() {
      if (!last) return;
      token += 1;
      deps.engine.stop();
      await run(last, token);
    },
    state: () => current,
  };
}
