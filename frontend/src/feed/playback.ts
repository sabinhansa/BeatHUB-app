// Feed preview playback (issue 33). One player for the whole feed, so at most one post is ever
// audible: starting a post stops whatever played before it. The app has no audio module yet
// (no expo-audio dependency and no bundled clips), so this player is a deterministic local stand-in
// that records what would play. A real player plugs in behind the same three calls.

export interface PreviewPlayer {
  /** Starts this post's preview, stopping any other first. Repeated calls for the same post are no-ops. */
  play: (postId: string) => void;
  /** Stops whatever is playing. */
  stop: () => void;
  /** The post currently audible, or null. */
  current: () => string | null;
}

export type PlaybackEvent = { type: "play" | "stop"; postId: string };

export function createPreviewPlayer(onEvent?: (event: PlaybackEvent) => void): PreviewPlayer {
  let playing: string | null = null;
  return {
    play(postId) {
      if (playing === postId) return;
      if (playing) onEvent?.({ type: "stop", postId: playing });
      playing = postId;
      onEvent?.({ type: "play", postId });
    },
    stop() {
      if (!playing) return;
      onEvent?.({ type: "stop", postId: playing });
      playing = null;
    },
    current: () => playing,
  };
}

/** The feed's shared player. Tests read `current()` to check that only the active post plays. */
export const feedPlayer = createPreviewPlayer();

/**
 * Which post should be audible: the active post, unless the viewer paused it or the feed is not
 * focused (another tab or screen is on top). Holding a post or opening its hub changes neither.
 */
export function audiblePost(activeId: string | null, pausedId: string | null, focused: boolean): string | null {
  if (!focused || !activeId) return null;
  return pausedId === activeId ? null : activeId;
}

// Everything that can make sound registers a stopper here, so sign-out and account switches silence
// the feed no matter which engine is behind it.
const stoppers = new Set<() => void>();

export function registerPlaybackStopper(stop: () => void): () => void {
  stoppers.add(stop);
  return () => { stoppers.delete(stop); };
}

/** Stops the feed player and every registered engine. Called on sign-out, denial and account switch. */
export function stopAllPlayback(): void {
  feedPlayer.stop();
  for (const stop of stoppers) stop();
}
