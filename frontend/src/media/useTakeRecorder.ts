import { AudioPlayer, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";

import { stopAllPlayback } from "@/src/feed/playback";
import { endRecordingMode, readyPlayer, releasePlayer } from "@/src/media/players";
import type { BeatSound } from "@/src/media/useBeatSound";

/** A voice needs one channel. The meter needs levels. */
const RECORDING = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, isMeteringEnabled: true };
const POLL_MS = 100;
const METER_FLOOR_DB = -50;
const SHORTEST_SEC = 1;
/** Position readings used to work out when the beat started, relative to the recording. */
const LEAD_READINGS = 15;

export interface RecordedTake {
  uri: string;
  extension: string;
  durationSec: number;
  leadMs: number;
}

export type RecorderIssue =
  /** Permission can be asked for again. */
  | "denied"
  /** Only the system settings can turn the microphone on now. */
  | "blocked"
  | "failed"
  | "short";

export type RecorderStage = "idle" | "starting" | "recording" | "stopping" | "review";

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function extensionOf(uri: string): Promise<string> {
  if (Platform.OS !== "web") return uri.split(".").pop() ?? "m4a";
  const { type } = await (await fetch(uri)).blob();
  return type.includes("mp4") ? "m4a" : "webm";
}

/**
 * Records the microphone while the beat plays. The two start as close together as the phone allows;
 * the remaining gap is measured from both positions and kept as `leadMs`, so the mix lines up.
 */
export function useTakeRecorder(sound: BeatSound, limitSec: number) {
  const recorder = useAudioRecorder(RECORDING);
  const [stage, setStage] = useState<RecorderStage>("idle");
  const [issue, setIssue] = useState<RecorderIssue | null>(null);
  const [seconds, setSeconds] = useState(0);
  /** 0 to 1, newest last. Null when this device reports no level. */
  const [level, setLevel] = useState<number | null>(null);
  const [take, setTake] = useState<RecordedTake | null>(null);

  const beat = useRef<AudioPlayer | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const run = useRef({ id: 0, active: false, ms: 0, leads: [] as number[] });

  const quiet = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    releasePlayer(beat.current);
    beat.current = null;
  }, []);

  const stop = useCallback(async () => {
    const current = run.current;
    if (!current.active) return;
    current.active = false;
    quiet();
    setStage("stopping");
    try {
      current.ms = Math.max(current.ms, recorder.getStatus().durationMillis);
      await recorder.stop();
      await endRecordingMode();
      const { uri } = recorder;
      const durationSec = current.ms / 1000;
      if (!uri) throw new Error("No recording was written");
      if (durationSec < SHORTEST_SEC) {
        setIssue("short");
        setStage("idle");
        return;
      }
      const leadMs = current.leads.length ? Math.round(median(current.leads)) : 0;
      setTake({ uri, extension: await extensionOf(uri), durationSec, leadMs });
      setStage("review");
    } catch {
      setIssue("failed");
      setStage("idle");
    }
  }, [quiet, recorder]);

  const start = useCallback(async () => {
    const current = { id: run.current.id + 1, active: false, ms: 0, leads: [] as number[] };
    run.current = current;
    const stale = () => run.current !== current;
    setIssue(null);
    setSeconds(0);
    setTake(null);
    setStage("starting");
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (stale()) return;
      if (!permission.granted) {
        setIssue(permission.canAskAgain ? "denied" : "blocked");
        setStage("idle");
        return;
      }
      stopAllPlayback();
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      const player = sound.status === "ready" ? await readyPlayer(sound.source, POLL_MS) : null;
      if (stale()) return releasePlayer(player);
      beat.current = player;
      await recorder.prepareToRecordAsync();
      if (stale()) return;
      recorder.record();
      player?.play();
      current.active = true;
      setStage("recording");
      timer.current = setInterval(() => {
        const status = recorder.getStatus();
        // A phone call or another app can take the microphone away. What was recorded is kept.
        if (!status.isRecording && current.ms > 0) return void stop();
        current.ms = Math.max(current.ms, status.durationMillis);
        setSeconds(Math.floor(current.ms / 1000));
        setLevel(status.metering === undefined ? null : Math.min(1, Math.max(0, 1 - status.metering / METER_FLOOR_DB)));
        const at = player?.playing ? player.currentTime : 0;
        if (at > 0 && current.leads.length < LEAD_READINGS) current.leads.push(status.durationMillis - at * 1000);
        if (current.ms >= limitSec * 1000) void stop();
      }, POLL_MS);
    } catch {
      if (stale()) return;
      quiet();
      void endRecordingMode();
      setIssue("failed");
      setStage("idle");
    }
  }, [limitSec, quiet, recorder, sound, stop]);

  const reset = useCallback(() => {
    setTake(null);
    setSeconds(0);
    setIssue(null);
    setStage("idle");
  }, []);

  // Leaving the app ends the take, and leaving the screen drops it.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => { if (next === "background") void stop(); });
    return () => sub.remove();
  }, [stop]);
  useEffect(() => () => {
    const recording = run.current.active;
    run.current = { id: run.current.id + 1, active: false, ms: 0, leads: [] };
    quiet();
    if (recording) try { void recorder.stop().catch(() => undefined); } catch { /* released with the screen */ }
    void endRecordingMode();
  }, [quiet, recorder]);

  return { stage, issue, seconds, level, take, start, stop, reset };
}
