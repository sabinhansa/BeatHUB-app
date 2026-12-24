// Live preview playback (issue 42). A feed post carries a 60-second signed media ticket. This
// controller turns a post into audible sound: it asks the session for the bearer header, probes the
// ticket with one ranged request, and when the ticket was refused (expired, or 401/403/404) it fetches
// the post again for a fresh ticket and resumes exactly once. It never logs a URL or a token.

import type { Post } from "@/src/contracts/m1";
import type { MediaRequest } from "@/src/repositories/sandboxRepository";
import { toRepoError } from "@/src/repositories/sandboxRepository";

export type PreviewState =
  | { status: "idle" }
  | { status: "loading"; postId: string }
  /** Playback was asked for. `sounding` is true once the device really plays it, and false while it stalls. */
  | { status: "playing"; postId: string; sounding?: boolean }
  /** `unavailable` can be retried; `removed` means the server no longer returns the post. */
  | { status: "failed"; postId: string; reason: "unavailable" | "removed" | "offline" };

/** The sound-making part. The real one wraps expo-audio; tests inject a recording fake. */
export interface PreviewEngine {
  /** `onSound` reports when sound starts and stops coming out. */
  start(request: MediaRequest, onSound: (sounding: boolean) => void): Promise<void>;
  stop(): void;
}

/** Result of asking the server whether a ticket still works. `refused` means fetch a new ticket. */
export type TicketProbe = "ok" | "refused" | "unreachable";
export type ProbeTicket = (request: MediaRequest) => Promise<TicketProbe>;

export interface LivePreviewDeps {
  engine: PreviewEngine;
  /** Re-reads the post, which renews its ticket. */
  getPost: (id: string) => Promise<Post>;
  mediaRequest: (ref: Post["audio"]) => Promise<MediaRequest | null>;
  probe?: ProbeTicket;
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

/** One ranged request. 2xx and 206 mean the ticket works; a 4xx other than 408 and 429 means it was refused. */
export const probeTicket: ProbeTicket = async ({ uri, headers }) => {
  try {
    const response = await fetch(uri, { method: "GET", headers: { ...headers, Range: "bytes=0-0" } });
    if (response.ok) return "ok";
    // Storage answers a bad, expired or revoked ticket with a 4xx (400 on the local stack, 401, 403 or 404 elsewhere).
    // Throttling and timeouts are not a refusal: a fresh ticket would not help.
    if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) return "refused";
    return "unreachable";
  } catch {
    return "unreachable";
  }
};

export function createLivePreview(deps: LivePreviewDeps): LivePreview {
  const probe = deps.probe ?? probeTicket;
  let current: PreviewState = { status: "idle" };
  let last: Post | null = null;
  let token = 0;

  const set = (next: PreviewState) => {
    current = next;
    deps.onState?.(next);
  };

  const ticketFor = async (post: Post): Promise<MediaRequest | null> => (post.audio.url ? deps.mediaRequest(post.audio) : null);

  async function run(post: Post, mine: number): Promise<void> {
    const alive = () => mine === token;
    set({ status: "loading", postId: post.id });

    let request = await ticketFor(post);
    let verdict: TicketProbe = request ? await probe(request) : "refused";
    if (!alive()) return;

    if (verdict === "refused") {
      // Expired or refused: one renewal, then play. A second refusal is a real failure.
      let fresh: Post;
      try {
        fresh = await deps.getPost(post.id);
      } catch (cause) {
        if (!alive()) return;
        const { code, retryable } = toRepoError(cause);
        if (code === "not_found") {
          deps.onRemoved?.(post.id);
          set({ status: "failed", postId: post.id, reason: "removed" });
        } else {
          set({ status: "failed", postId: post.id, reason: retryable ? "offline" : "unavailable" });
        }
        return;
      }
      if (!alive()) return;
      request = await ticketFor(fresh);
      verdict = request ? await probe(request) : "refused";
      if (!alive()) return;
    }

    if (!request || verdict === "refused") return set({ status: "failed", postId: post.id, reason: "unavailable" });
    if (verdict === "unreachable") return set({ status: "failed", postId: post.id, reason: "offline" });

    let sounding: boolean | undefined;
    const playing = () => set({ status: "playing", postId: post.id, sounding });
    try {
      await deps.engine.start(request, (now) => {
        sounding = now;
        if (alive() && current.status === "playing") playing();
      });
    } catch {
      if (alive()) set({ status: "failed", postId: post.id, reason: "unavailable" });
      return;
    }
    if (alive()) playing();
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
