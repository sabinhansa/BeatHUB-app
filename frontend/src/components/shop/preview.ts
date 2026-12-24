// Shop preview playback: one expo-audio player for the whole Shop, so only one preview ever plays.
// A clip is a key (listing id plus mode), a bundled audio asset and a [start, end] range in seconds:
//   - "window" plays only the producer's preview window (rows, tiles, the listing header, the editor);
//   - "full" plays the whole track with free seeking (the listing and license page players).
// The UI clock is the source of truth (per-frame progress on the UI thread, exact window stops); the
// native player follows it and is nudged back if it drifts. Screens call useStopPreviewOnBlur().
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { SharedValue, useFrameCallback, useSharedValue } from "react-native-reanimated";

import { clampSeek, formatClock, previewWindowFor } from "@/src/data/shopPricing";
import { SHARED_SESSION } from "@/src/media/audioSession";
import type { MediaAsset } from "@/src/media/catalog";
import type { Listing } from "@/src/types/shop";

export type PreviewMode = "window" | "full";

export interface Clip {
  key: string;
  audio: MediaAsset;
  start: number;
  end: number;
  mode: PreviewMode;
}

interface PlayerState {
  clip: Clip | null;
  playing: boolean;
  /** Track position (seconds) when the current run started, or the paused position. */
  offset: number;
  startedAt: number;
}

let state: PlayerState = { clip: null, playing: false, offset: 0, startedAt: 0 };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function emit(next: PlayerState) {
  state = next;
  listeners.forEach((l) => l());
}

/** Current track position in seconds. */
export function positionOf(s: PlayerState = state): number {
  if (!s.clip) return 0;
  if (!s.playing) return s.offset;
  return Math.min(s.clip.end, s.offset + (Date.now() - s.startedAt) / 1000);
}

/** The position of clip `key` right now, or `idle` if another clip (or none) is active. */
export function clipPositionNow(key: string, idle = 0): number {
  return state.clip?.key === key ? positionOf() : idle;
}

// Native player (expo-audio). Required lazily so screens that never play stay light and tests stay pure.

type AudioModule = typeof import("expo-audio");
type Player = ReturnType<AudioModule["createAudioPlayer"]>;
let audioModule: AudioModule | null = null;
let player: Player | null = null;
let loadedId: string | null = null;
let lastNudge = 0;

type PreviewSource = { uri: string };
let resolver: ((listingId: string) => Promise<PreviewSource | null>) | null = null;
let resolvedAt = 0;
/** Server links last 60 seconds. An older one is replaced before the player asks for more of the file. */
const LINK_MS = 45_000;

/** Tells the player how to get a playable link for a listing on the server. Set by DataProvider. */
export function setPreviewResolver(next: typeof resolver) {
  resolver = next;
}

function ensurePlayer(audio: MediaAsset, source: MediaAsset["source"] = audio.source, reload = false): Player | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    audioModule ??= require("expo-audio") as AudioModule;
    if (!player) {
      void audioModule.setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
      player = audioModule.createAudioPlayer(source, { updateInterval: 250, ...SHARED_SESSION });
      player.addListener("playbackStatusUpdate", (status) => {
        // Follow the clock: if the native position drifts (slow load, late seek), nudge it back.
        if (!state.playing || !status.isLoaded || !status.playing) return;
        const want = positionOf();
        const now = Date.now();
        if (Math.abs(status.currentTime - want) > 0.6 && now - lastNudge > 1000) {
          lastNudge = now;
          void player?.seekTo(want).catch(() => undefined);
        }
      });
    } else if (reload || loadedId !== audio.id) {
      player.replace(source);
    }
    loadedId = audio.id;
    return player;
  } catch {
    return null;
  }
}

/** Gets a link first, then starts sound and clock together. Dropped if anything else happened meanwhile. */
async function playRemote(clip: Clip, id: string, at: number) {
  const started = state;
  nativePause();
  const source = await Promise.resolve(resolver?.(id) ?? null).catch(() => null);
  if (state !== started) return;
  if (!source) {
    emit({ clip: null, playing: false, offset: 0, startedAt: 0 });
    schedule();
    return;
  }
  const p = ensurePlayer(clip.audio, source, true);
  resolvedAt = Date.now();
  emit({ ...state, offset: at, startedAt: Date.now() });
  schedule();
  if (p) startPlayer(p, at);
}

function nativePlay(clip: Clip, at: number) {
  const { remoteId } = clip.audio;
  if (remoteId && (loadedId !== clip.audio.id || Date.now() - resolvedAt > LINK_MS)) {
    void playRemote(clip, remoteId, at);
    return;
  }
  const p = ensurePlayer(clip.audio);
  if (p) startPlayer(p, at);
}

function startPlayer(p: Player, at: number) {
  try {
    p.loop = false;
    void p.seekTo(at).catch(() => undefined);
    p.play();
  } catch { /* the clock keeps running; the UI stays honest about progress */ }
}

function nativePause() {
  try { player?.pause(); } catch { /* already gone */ }
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!state.playing || !state.clip) return;
  const remaining = (state.clip.end - positionOf()) * 1000;
  timer = setTimeout(finish, Math.max(0, remaining));
}

/** The clip reached its end: windows go back to idle, the full player rewinds to the start. */
function finish() {
  nativePause();
  const clip = state.clip;
  if (!clip) return;
  emit(clip.mode === "window" ? { clip: null, playing: false, offset: 0, startedAt: 0 } : { ...state, playing: false, offset: clip.start });
  schedule();
}

function run(clip: Clip, at: number) {
  emit({ clip, playing: true, offset: at, startedAt: Date.now() });
  nativePlay(clip, at);
  schedule();
}

/** Plays, pauses or resumes `clip`. Starting a clip stops whatever else was playing. */
export function toggleClip(clip: Clip) {
  if (state.clip?.key === clip.key) {
    if (state.playing) {
      emit({ ...state, playing: false, offset: positionOf() });
      nativePause();
      schedule();
      return;
    }
    const at = state.offset >= clip.end - 0.05 || state.offset < clip.start ? clip.start : state.offset;
    run({ ...clip }, at);
    return;
  }
  run(clip, clip.start);
}

/** Pauses the clip (if it is the active one) and returns whether it was playing. */
export function pauseClip(key: string): boolean {
  if (state.clip?.key !== key || !state.playing) return false;
  emit({ ...state, playing: false, offset: positionOf() });
  nativePause();
  schedule();
  return true;
}

/**
 * Seeks `clip` to `sec` (clamped to [start, end - 0.1]). Activates the clip paused if it was not the
 * current one. `resume` plays from there.
 */
export function seekClip(clip: Clip, sec: number, resume: boolean) {
  const at = Math.max(clip.start, clampSeek(sec, clip.end));
  if (resume) {
    run(clip, at);
    return;
  }
  if (state.clip?.key === clip.key && state.playing) {
    run(state.clip, at);
    return;
  }
  if (state.clip && state.clip.key !== clip.key) nativePause();
  emit({ clip, playing: false, offset: at, startedAt: 0 });
  schedule();
}

/** Stops any preview. */
export function stopPreview() {
  if (state.clip === null) return;
  nativePause();
  emit({ clip: null, playing: false, offset: 0, startedAt: 0 });
  schedule();
}

/** Test hook: forget the native player between tests. */
export function resetPreviewForTests() {
  stopPreview();
  player = null;
  audioModule = null;
  loadedId = null;
}

// Clips for listings.

export const windowKey = (id: string) => `${id}:window`;
export const fullKey = (id: string) => `${id}:full`;

/** The listing's preview window as a clip, or null for listings without audio. */
export function windowClip(listing: Listing): Clip | null {
  const w = previewWindowFor(listing);
  return w ? { key: windowKey(listing.id), audio: w.audio, start: w.startSec, end: w.endSec, mode: "window" } : null;
}

/** The listing's whole track as a clip, or null for listings without audio. */
export function fullClip(listing: Listing): Clip | null {
  const w = previewWindowFor(listing);
  return w ? { key: fullKey(listing.id), audio: w.audio, start: 0, end: w.durationSec, mode: "full" } : null;
}

/** Plays or pauses a listing's preview window. */
export function togglePreview(listing: Listing) {
  const clip = windowClip(listing);
  if (clip) toggleClip(clip);
}

// Hooks.

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => state;

export function useShopAudio() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Whether the clip `key` is active and whether it is playing. */
export function useClip(key: string) {
  const s = useShopAudio();
  const active = s.clip?.key === key;
  return { active, playing: active && s.playing };
}

/** Back-compat: whether the listing's preview window is the active one. */
export function usePreview(id: string) {
  return useClip(windowKey(id));
}

interface LiveRun {
  playing: boolean;
  /** Track position (seconds) at `startedAt`, or the held position while paused. */
  offset: number;
  startedAt: number;
  start: number;
  end: number;
}

/**
 * Mirrors the store clock on the UI thread and recomputes it every frame from wall time, so a line
 * or knob moves in real time while playing and lands exactly where the clock is on pause and seek.
 * Driven by a frame callback rather than one long `withTiming` to the clip end: that tween jumps
 * straight to the end when the system reduces motion and drifts from the clock after seeks.
 */
function useLiveClip(key: string, idle: number, ratio: boolean): SharedValue<number> {
  const s = useShopAudio();
  const value = useSharedValue(ratio ? 0 : idle);
  const live = useSharedValue<LiveRun>({ playing: false, offset: idle, startedAt: 0, start: 0, end: 0 });
  const frames = useFrameCallback(() => {
    "worklet";
    const r = live.value;
    if (!r.playing) return;
    const sec = Math.min(r.end, r.offset + (Date.now() - r.startedAt) / 1000);
    value.value = ratio ? (sec - r.start) / Math.max(0.001, r.end - r.start) : sec;
  }, false);
  const active = s.clip?.key === key;
  useEffect(() => {
    const clip = active ? s.clip : null;
    const playing = !!clip && s.playing;
    const sec = clip ? positionOf(s) : idle;
    live.value = { playing, offset: clip ? s.offset : idle, startedAt: s.startedAt, start: clip?.start ?? 0, end: clip?.end ?? 0 };
    value.value = !ratio ? sec : clip ? (sec - clip.start) / Math.max(0.001, clip.end - clip.start) : 0;
    frames.setActive(playing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, idle, ratio, s]);
  useEffect(() => () => frames.setActive(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  return value;
}

/**
 * The clip's position in seconds as a shared value, updated every frame on the UI thread while
 * playing. Reads `idle` (default 0) while another clip is active.
 */
export function useClipPosition(key: string, idle = 0) {
  return useLiveClip(key, idle, false);
}

/** 0..1 progress through the clip `key` as a shared value (for rings and lines). */
export function useClipProgress(key: string) {
  return useLiveClip(key, 0, true);
}

/** Back-compat: progress through a listing's preview window. */
export function usePreviewProgress(id: string) {
  return useClipProgress(windowKey(id));
}

/** The clip's position in seconds as React state, refreshed four times a second while playing (time labels). */
export function useClipClock(key: string, idle = 0): number {
  const s = useShopAudio();
  const active = s.clip?.key === key;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active || !s.playing) return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [active, s.playing]);
  return active ? positionOf(s) : idle;
}

/** Stops the Shop preview when the screen loses focus (another tab or screen on top) or unmounts. */
export function useStopPreviewOnBlur() {
  useFocusEffect(useCallback(() => () => stopPreview(), []));
}

export const formatTime = formatClock;
