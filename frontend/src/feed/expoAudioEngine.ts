// The real preview engine: expo-audio plays a file that is already on this device. Loaded lazily so
// fixture mode and tests never touch the native audio.

import { createEmitter } from "@/src/feed/clock";
import type { PreviewEngine } from "@/src/feed/livePreview";

type AudioModule = typeof import("expo-audio");
type Player = ReturnType<AudioModule["createAudioPlayer"]>;

const TICK_MS = 250;

export function createExpoAudioEngine(): PreviewEngine {
  let player: Player | null = null;
  let source: string | null = null;
  let audio: AudioModule | null = null;
  let playing = false;
  let turn = 0;
  const emitter = createEmitter();

  const quiet = () => { try { player?.pause(); } catch { /* already gone */ } };
  const release = () => {
    turn += 1;
    playing = false;
    quiet();
    try { player?.remove(); } catch { /* already gone */ }
    player = null;
    source = null;
  };

  return {
    async start(uri) {
      turn += 1;
      const mine = turn;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      audio ??= require("expo-audio") as AudioModule;
      await audio.setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
      if (mine !== turn) return; // stopped or replaced while the audio session was being set up
      if (!player || source !== uri) {
        release();
        player = audio.createAudioPlayer({ uri }, { updateInterval: TICK_MS });
        player.loop = true;
        player.addListener("playbackStatusUpdate", (status) => emitter.emit(status.currentTime));
        source = uri;
      }
      playing = true;
      player.play();
    },
    stop() {
      turn += 1;
      playing = false;
      quiet();
    },
    release,
    clock: {
      getDuration: () => player?.duration || 0,
      getTime: () => player?.currentTime ?? 0,
      subscribe: emitter.subscribe,
      hold: quiet,
      seek: (timeSec) => {
        emitter.emit(timeSec);
        const seeking = player;
        void seeking?.seekTo(timeSec).then(() => { if (playing && player === seeking) seeking.play(); }, () => undefined);
      },
    },
  };
}
