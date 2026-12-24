// The real preview engine: expo-audio plays the signed URL with the session's bearer header. Loaded
// lazily so fixture mode and tests never touch the native audio.

import type { MediaRequest } from "@/src/repositories/sandboxRepository";
import type { PreviewEngine } from "@/src/feed/livePreview";

type AudioModule = typeof import("expo-audio");
type Player = ReturnType<AudioModule["createAudioPlayer"]>;

export function createExpoAudioEngine(): PreviewEngine {
  let player: Player | null = null;
  let audio: AudioModule | null = null;

  const release = () => {
    const old = player;
    player = null;
    if (!old) return;
    try { old.pause(); } catch { /* already gone */ }
    try { old.remove(); } catch { /* already gone */ }
  };

  return {
    async start({ uri, headers }: MediaRequest, onSound) {
      release();
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      audio ??= require("expo-audio") as AudioModule;
      await audio.setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
      const next = audio.createAudioPlayer({ uri, headers });
      next.loop = true;
      player = next;
      let sounding = false;
      next.addListener("playbackStatusUpdate", ({ playing, isBuffering, currentTime }) => {
        const now = playing && !isBuffering && currentTime > 0;
        if (now === sounding || player !== next) return;
        sounding = now;
        onSound(now);
      });
      next.play();
    },
    stop: release,
  };
}
