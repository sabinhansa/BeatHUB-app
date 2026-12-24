// Starts and stops a player without a click, and never touches a player that was not started.

import { useEffect, useMemo } from "react";
import { AppState } from "react-native";

import { registerPlaybackStopper } from "@/src/feed/playback";
import { sound } from "@/src/motion/tokens";

/** The part of an expo-audio or expo-video player this needs. */
export interface FadePlayer {
  volume: number;
  play: () => void;
  pause: () => void;
}

export interface SoundFade {
  /** Starts, rising from silence. During a fade-out it turns around from where it is. */
  play: () => void;
  /** Fades out, then pauses. Pauses at once when the app is leaving the foreground. */
  pause: () => void;
  /** Pauses at once: sign-out, another player taking over, the player going away. */
  cut: () => void;
}

const STEP_MS = 16;

export function createSoundFade(player: FadePlayer): SoundFade {
  let timer: ReturnType<typeof setInterval> | null = null;
  let started = false;
  let level = 0;

  const setLevel = (next: number) => {
    level = next;
    player.volume = next;
  };
  const clear = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  const ramp = (to: number, ms: number, done?: () => void) => {
    clear();
    const from = level;
    const began = Date.now();
    timer = setInterval(() => {
      const progress = Math.min(1, (Date.now() - began) / ms);
      try {
        setLevel(from + (to - from) * progress);
      } catch {
        return clear(); // released
      }
      if (progress < 1) return;
      clear();
      done?.();
    }, STEP_MS);
  };
  const cut = () => {
    clear();
    if (!started) return;
    started = false;
    level = 0;
    try { player.pause(); } catch { /* released */ }
  };

  return {
    play() {
      try {
        if (!started) setLevel(0);
        started = true;
        player.play();
        ramp(1, sound.fadeIn);
      } catch { /* released */ }
    },
    pause() {
      if (!started) return;
      // Timers may not run once the app is in the background, so the fade could never finish.
      if (AppState.currentState === "background" || AppState.currentState === "inactive") return cut();
      ramp(0, sound.fadeOut, cut);
    },
    cut,
  };
}

/** Plays `player` while `playing`, with fades, and silences it with everything else on sign-out. */
export function useSoundFade(player: FadePlayer, playing: boolean): SoundFade {
  const fade = useMemo(() => createSoundFade(player), [player]);
  useEffect(() => {
    if (playing) fade.play();
    else fade.pause();
  }, [fade, playing]);
  useEffect(() => registerPlaybackStopper(fade.cut), [fade]);
  useEffect(() => fade.cut, [fade]);
  return fade;
}
