import { AudioPlayer, AudioSource, setAudioModeAsync } from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";

import { registerPlaybackStopper } from "@/src/feed/playback";
import { PLAYBACK_MODE, readyPlayer, releasePlayer } from "@/src/media/players";

/** The server mixes the beat 4 dB below the voice. */
const BEAT_VOLUME = 0.63;

export interface TakeSource {
  /** Finds the recording. Null means it is no longer on this device. */
  voice: () => Promise<string | null>;
  /** The beat to play under it, unless the microphone already picked it up. */
  beat: AudioSource | null;
  leadMs: number;
  durationSec: number;
}

export type TakeIssue = "missing" | "failed";

/** Plays a take on this device the way the server will mix it: voice and beat together, lined up by `leadMs`. */
export function useTakePlayer({ voice, beat, leadMs, durationSec }: TakeSource) {
  const voiceAt = Math.max(0, leadMs) / 1000;
  const beatAt = Math.max(0, -leadMs) / 1000;
  const total = Math.max(1, durationSec - voiceAt);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [issue, setIssue] = useState<TakeIssue | null>(null);
  const players = useRef<AudioPlayer[]>([]);
  const turn = useRef(0);

  const release = useCallback(() => {
    turn.current += 1;
    players.current.forEach(releasePlayer);
    players.current = [];
  }, []);
  const stop = useCallback(() => {
    release();
    setPlaying(false);
  }, [release]);

  const play = useCallback(async (from: number) => {
    release();
    const mine = turn.current;
    setIssue(null);
    setPlaying(true);
    const fail = (reason: TakeIssue) => {
      if (mine !== turn.current) return;
      setIssue(reason);
      stop();
    };
    try {
      const uri = await voice();
      if (!uri) return fail("missing");
      await setAudioModeAsync(PLAYBACK_MODE).catch(() => undefined);
      const [singer, backing] = await Promise.all([readyPlayer({ uri }, 100), beat === null ? null : readyPlayer(beat)]);
      if (mine !== turn.current) {
        releasePlayer(singer);
        releasePlayer(backing);
        return;
      }
      players.current = backing ? [singer, backing] : [singer];
      if (backing) backing.volume = BEAT_VOLUME;
      await Promise.all([singer.seekTo(voiceAt + from), backing?.seekTo(beatAt + from)]);
      if (mine !== turn.current) return;
      singer.addListener("playbackStatusUpdate", (status) => {
        if (mine !== turn.current) return;
        const at = Math.max(0, status.currentTime - voiceAt);
        if (status.didJustFinish || at >= total) {
          setElapsed(0);
          stop();
        } else setElapsed(at);
      });
      singer.play();
      backing?.play();
    } catch {
      fail("failed");
    }
  }, [beat, beatAt, release, stop, total, voice, voiceAt]);

  // New timing or another beat: the next Play starts over with it.
  useEffect(() => { stop(); setElapsed(0); }, [beat, leadMs, stop]);
  useEffect(() => registerPlaybackStopper(stop), [stop]);
  useEffect(() => release, [release]);

  const toggle = useCallback(() => { if (playing) stop(); else void play(elapsed); }, [elapsed, play, playing, stop]);
  return { playing, elapsed, total, progress: Math.min(1, elapsed / total), issue, toggle, stop, playFrom: play };
}
