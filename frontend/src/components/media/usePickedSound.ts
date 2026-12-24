import { useCallback, useRef, useState } from "react";

import { stopPreview } from "@/src/components/shop/preview";
import { fileSize, LocalFile, pickSound } from "@/src/media/files";
import type { MediaAsset } from "@/src/media/catalog";
import { readyPlayer, releasePlayer } from "@/src/media/players";

/** What the server accepts for a full file (docs/media-pipeline.md). Checked here so nobody waits for a refusal. */
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_SECONDS = 15 * 60;

export interface PickedSound {
  file: LocalFile;
  /** Playable from this device, so the preview can be chosen by ear. Null for a ZIP. */
  track: MediaAsset | null;
}

async function readSound(file: LocalFile): Promise<PickedSound> {
  if (file.mimeType === "application/zip") return { file, track: null };
  const player = await readyPlayer({ uri: file.uri });
  const durationSec = player.duration;
  releasePlayer(player);
  if (!(durationSec > 0)) throw new Error("Unreadable sound");
  return { file, track: { id: file.uri, kind: "audio", source: { uri: file.uri }, durationSec, original: file.name } };
}

/** Picks a beat or a kit from Files, and reads how long it is. */
export function usePickedSound(onPicked?: (sound: PickedSound) => void) {
  const [sound, setSound] = useState<PickedSound | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picked = useRef(onPicked);
  picked.current = onPicked;

  const pick = useCallback(async (options?: { zip?: boolean }) => {
    stopPreview();
    setError(null);
    try {
      const file = await pickSound(options);
      if (!file) return;
      if (file.bytes !== null && file.bytes > MAX_BYTES) return setError(`That file is ${fileSize(file.bytes)}. The limit is 50 MB.`);
      setReading(true);
      const next = await readSound(file);
      if (next.track && next.track.durationSec > MAX_SECONDS) return setError("That file is longer than 15 minutes.");
      setSound(next);
      picked.current?.(next);
    } catch {
      setError("We couldn't read that file. Pick a WAV, MP3 or M4A.");
    } finally {
      setReading(false);
    }
  }, []);
  const clear = useCallback(() => { setSound(null); setError(null); }, []);
  return { sound, reading, error, pick, clear };
}

export const soundDetail = ({ file }: PickedSound) => (file.bytes === null ? "Ready" : `${fileSize(file.bytes)}  ·  Ready`);
