// Small helpers around expo-audio players that are started by hand rather than by a hook.
import { AudioPlayer, AudioSource, createAudioPlayer, setAudioModeAsync } from "expo-audio";

import { SHARED_SESSION } from "@/src/media/audioSession";

export const PLAYBACK_MODE = { playsInSilentMode: true, allowsRecording: false } as const;

const LOAD_TIMEOUT_MS = 6000;
const POLL_MS = 30;

/** A player whose file is decoded and ready to start without a delay. Rejects when it can't be read. */
export async function readyPlayer(source: AudioSource, updateInterval = 250): Promise<AudioPlayer> {
  const player = createAudioPlayer(source, { updateInterval, ...SHARED_SESSION });
  const deadline = Date.now() + LOAD_TIMEOUT_MS;
  while (!player.isLoaded) {
    if (Date.now() > deadline) {
      releasePlayer(player);
      throw new Error("Audio did not load");
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return player;
}

export function releasePlayer(player: AudioPlayer | null | undefined): void {
  if (!player) return;
  try { player.pause(); } catch { /* already gone */ }
  try { player.remove(); } catch { /* already gone */ }
}

/** Back to normal playback. While recording is allowed, iPhones play through the quiet earpiece. */
export const endRecordingMode = () => setAudioModeAsync(PLAYBACK_MODE).catch(() => undefined);
