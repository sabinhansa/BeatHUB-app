// Measures how long each feed post was really heard and hands the result to the server in batches
// (docs/feed.md). Pure apart from the injected clock and timer, so tests drive it directly.
import type { FeedEvent } from "@/src/contracts/social";

export interface Listen {
  postId: string;
  playedMs: number;
}

export interface ListenTracker {
  /** The post on screen (null when the feed is hidden) and whether it can be heard right now. */
  update: (postId: string | null, audible: boolean) => void;
}

/**
 * Adds up the audible time of the post on screen and reports it once, when the viewer moves on.
 * Pausing and resuming is still one listen. A post that never made a sound is not reported.
 */
export function createListenTracker(onListen: (listen: Listen) => void, now: () => number = Date.now): ListenTracker {
  let current: string | null = null;
  let since: number | null = null;
  let heard = 0;
  return {
    update(postId, audible) {
      if (since !== null) heard += now() - since;
      since = null;
      if (postId !== current) {
        if (current && heard > 0) onListen({ postId: current, playedMs: Math.round(heard) });
        current = postId;
        heard = 0;
      }
      if (current && audible) since = now();
    },
  };
}

export interface EventQueue {
  push: (event: FeedEvent) => void;
  /** Sends what is waiting now, for example when the app goes to the background. */
  flush: () => void;
  /** Drops what is waiting. Used when the session ends, so nothing is sent as somebody else. */
  clear: () => void;
}

export const EVENT_BATCH = 10;
export const EVENT_DELAY_MS = 15_000;
/** Newest events kept while offline. The server takes 50 at a time. */
const EVENT_LIMIT = 50;

/** Collects events and sends them in the background. A failed batch waits for the next send. */
export function createEventQueue(send: (events: FeedEvent[]) => Promise<void>): EventQueue {
  let waiting: FeedEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let sending = false;
  let generation = 0;

  const stopTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const flush = () => {
    stopTimer();
    if (sending || waiting.length === 0) return;
    const batch = waiting;
    const mine = generation;
    waiting = [];
    sending = true;
    send(batch).then(
      () => { sending = false; if (waiting.length >= EVENT_BATCH) flush(); else if (waiting.length) arm(); },
      () => {
        sending = false;
        if (mine === generation) waiting = [...batch, ...waiting].slice(-EVENT_LIMIT);
      },
    );
  };
  const arm = () => { timer ??= setTimeout(flush, EVENT_DELAY_MS); };

  return {
    push(event) {
      waiting = [...waiting, event].slice(-EVENT_LIMIT);
      if (waiting.length >= EVENT_BATCH) flush();
      else arm();
    },
    flush,
    clear() {
      stopTimer();
      generation += 1;
      waiting = [];
    },
  };
}
