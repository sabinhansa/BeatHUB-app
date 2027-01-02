import type { AudioPlayer, AudioSource } from "expo-audio";
import type { VideoPlayer } from "expo-video";
import { useCallback, useEffect, useRef } from "react";

import type { VideoEdit } from "@/src/contracts/m1";
import { registerPlaybackStopper } from "@/src/feed/playback";
import { readyPlayer, releasePlayer } from "@/src/media/players";
import { beatPosition, inStep } from "@/src/video/edit";

/** The ear notices a beat that is further off than this. */
const SLACK_SEC = 0.12;
/** A correction needs a moment to land before the next one. */
const SETTLE_MS = 1200;
/** The cut ends between two time updates, so it starts over a little early. */
const END_SLACK_SEC = 0.04;

export interface MixBeat {
  source: AudioSource;
  durationSec: number;
}

/** Follows a video player and plays the edit on this device the way the server will bake it in: cut, looped and with the beat. */
export function useVideoMix({ player, edit, beat, playing }: { player: VideoPlayer; edit: VideoEdit; beat: MixBeat | null; playing: boolean }): { restart: () => void } {
  const latest = useRef({ edit, beat, playing });
  latest.current = { edit, beat, playing };
  const backing = useRef<AudioPlayer | null>(null);
  const corrected = useRef(0);

  const alignBeat = useCallback((videoSec: number) => {
    const { edit: now, beat: sound } = latest.current;
    if (!backing.current || !sound) return;
    corrected.current = Date.now();
    void Promise.resolve(backing.current.seekTo(beatPosition(now, videoSec, sound.durationSec))).catch(() => undefined);
  }, []);

  const restart = useCallback(() => {
    try { player.currentTime = latest.current.edit.startSec; } catch { return; /* released */ }
    alignBeat(latest.current.edit.startSec);
  }, [alignBeat, player]);

  const { startSec, lengthSec, beatStartSec, voiceVolume, beatVolume } = edit;
  const audible = beatVolume > 0;

  // The beat gets its own player, once it is loaded.
  useEffect(() => {
    if (!beat || !audible) return undefined;
    let alive = true;
    readyPlayer(beat.source).then((ready) => {
      if (!alive) return releasePlayer(ready);
      ready.loop = true;
      ready.volume = latest.current.edit.beatVolume;
      backing.current = ready;
      if (!latest.current.playing) return;
      alignBeat(player.currentTime ?? 0);
      ready.play();
    }, () => undefined);
    return () => {
      alive = false;
      releasePlayer(backing.current);
      backing.current = null;
    };
  }, [alignBeat, audible, beat, player]);

  useEffect(() => { try { player.volume = voiceVolume; } catch { /* released */ } }, [player, voiceVolume]);
  useEffect(() => { if (backing.current) backing.current.volume = beatVolume; }, [beatVolume]);
  useEffect(() => { restart(); }, [beatStartSec, lengthSec, restart, startSec]);

  useEffect(() => {
    try {
      if (playing) {
        const { edit: now } = latest.current;
        if (player.currentTime < now.startSec || player.currentTime >= now.startSec + now.lengthSec) restart();
        else alignBeat(player.currentTime);
        player.play();
        backing.current?.play();
      } else {
        player.pause();
        backing.current?.pause();
      }
    } catch { /* released */ }
  }, [alignBeat, player, playing, restart]);

  useEffect(() => {
    const again = () => {
      if (!latest.current.playing) return;
      restart();
      try { player.play(); } catch { /* released */ }
    };
    const time = player.addListener("timeUpdate", ({ currentTime }) => {
      const { edit: now, beat: sound, playing: on } = latest.current;
      if (!on) return;
      if (currentTime >= now.startSec + now.lengthSec - END_SLACK_SEC) return again();
      if (!backing.current || !sound || Date.now() - corrected.current < SETTLE_MS) return;
      if (!inStep(backing.current.currentTime, beatPosition(now, currentTime, sound.durationSec), sound.durationSec, SLACK_SEC)) alignBeat(currentTime);
    });
    const end = player.addListener("playToEnd", again);
    return () => { time.remove(); end.remove(); };
  }, [alignBeat, player, restart]);

  useEffect(() => registerPlaybackStopper(() => {
    try { player.pause(); } catch { /* released */ }
    backing.current?.pause();
  }), [player]);

  return { restart };
}
