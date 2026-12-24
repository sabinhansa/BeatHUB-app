// Measures how long each feed post was really heard and hands the result to the server in batches
// (docs/feed.md). Pure apart from the injected clock and timer, so tests drive it directly.
import type { FeedEvent } from "@/src/contracts/social";

export interface Listen {
  postId: string;
  playedMs: number;
}

export interface ListenTracker {
  /** The post on screen, or null when the feed is hidden. */
  show: (postId: string | null) => void;
  /** The post's player moved on to a new position, about four times a second while it plays. */
  tick: (postId: string) => void;
}

/** A longer silence between two ticks is a pause or a stall, not listening. */
const MAX_TICK_GAP_MS = 1000;

/**
 * Adds up how long the post on screen really played and reports it once, when the viewer moves on.
 * It counts only between two moves of the player, so a post that fails, stalls or is paused adds
 * nothing. Pausing and resuming is still one listen.
 */
export function createListenTracker(onListen: (listen: Listen) => void, now: () => number = Date.now): ListenTracker {
  let current: string | null = null;
  let lastTick: number | null = null;
  let heard = 0;
  return {
    show(postId) {
      if (postId === current) return;
      if (current && heard > 0) onListen({ postId: current, playedMs: Math.round(heard) });
      current = postId;
      lastTick = null;
      heard = 0;
    },
    tick(postId) {
      if (postId !== current) return;
      const at = now();
      if (lastTick !== null && at - lastTick <= MAX_TICK_GAP_MS) heard += at - lastTick;
      lastTick = at;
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
