import { useCallback, useEffect, useRef, useState } from "react";

/** How often the stand-in player advances. Progress lines glide between ticks (GlideFill). */
export const PLAYBACK_TICK_MS = 250;
const TICK_MS = PLAYBACK_TICK_MS;

/**
 * Stand-in player for screens that show "play the take" before real audio exists (same idea as
 * `feedPlayer`). Progress advances while playing, stops at the end and when the screen unmounts.
 */
export function useSimulatedPlayback(durationSec: number) {
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const total = Math.max(1, durationSec);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!playing) return;
    timer.current = setInterval(() => {
      setElapsed((value) => {
        const next = value + TICK_MS / 1000;
        if (next >= total) {
          setPlaying(false);
          return 0;
        }
        return next;
      });
    }, TICK_MS);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [playing, total]);

  const toggle = useCallback(() => setPlaying((value) => !value), []);
  const stop = useCallback(() => { setPlaying(false); setElapsed(0); }, []);
  return { playing, elapsed, total, progress: Math.min(1, elapsed / total), toggle, stop };
}

/** "m:ss" for a number of seconds. */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Seconds from a "m:ss" label, 30 when it cannot be read. */
export function labelSeconds(label: string): number {
  const match = /^(\d+):(\d{2})$/.exec(label);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 30;
}
