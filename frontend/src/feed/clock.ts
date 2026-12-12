// The playback clock a feed post exposes to its progress line (lane S). Each media kind (video,
// beat audio, simulated) implements it, so the scrubber never knows which player is behind it.

export interface PlaybackClock {
  /** Seconds. Falls back to the catalog duration until the player has loaded. */
  getDuration: () => number;
  getTime: () => number;
  /** Time updates from the player (about four a second while playing). Returns an unsubscribe. */
  subscribe: (listener: (timeSec: number) => void) => () => void;
  /** The knob is held: pause output so the player stops moving under the finger. */
  hold: () => void;
  /** The knob was released: seek once to `timeSec`, then resume if the post should be playing. */
  seek: (timeSec: number) => void;
}

/** A tiny listener set shared by the clock implementations. */
export function createEmitter() {
  const listeners = new Set<(timeSec: number) => void>();
  return {
    emit: (timeSec: number) => { for (const listener of listeners) listener(timeSec); },
    subscribe: (listener: (timeSec: number) => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
