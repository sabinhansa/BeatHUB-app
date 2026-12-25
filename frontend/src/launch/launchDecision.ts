// Launch decision logic (issue 32). Pure, so it is unit tested without rendering.
//
// Cold start: the first root mount of this JS process. The Play B mark spins once and swipes into
// place, or, with Reduce Motion, the static mark fades. Warm resume: the app returns from the
// background (the root stays mounted) or the root remounts after the launch already played in
// this process; no animation. The destination is decided independently by session state.

import { homeFor } from "@/src/navigation/routes";
import type { Role } from "@/src/types";

export type LaunchMotion = "spin" | "fade" | "none";

export interface LaunchInput {
  coldStart: boolean;
  reduceMotion: boolean;
}

export function launchMotion({ coldStart, reduceMotion }: LaunchInput): LaunchMotion {
  if (!coldStart) return "none";
  return reduceMotion ? "fade" : "spin";
}

export interface SessionSnapshot {
  user: { id: string } | null;
  role: Role | null;
}

/**
 * A restored session opens Home; anything else opens Welcome. Everybody shares one profile type and
 * one shell, so the stored role no longer changes the destination.
 */
export function launchDestination({ user }: SessionSnapshot): string {
  return homeFor(Boolean(user));
}

export function decideLaunch(input: LaunchInput & SessionSnapshot): { motion: LaunchMotion; destination: string } {
  return { motion: launchMotion(input), destination: launchDestination(input) };
}

export interface HandoffInput {
  sessionReady: boolean;
  userId: string | null;
  dataReady: boolean;
  /** User id DataContext's snapshot belongs to. */
  loadedUserId: string | null;
  dataError: string | null;
}

/**
 * The overlay hands off once the destination can render: the session is hydrated and local data
 * is loaded for that same user, or loading failed (the destination then shows its recoverable
 * error state). Data that is ready for the signed-out snapshot does not count for a restored user.
 */
export function launchHandoffReady({ sessionReady, userId, dataReady, loadedUserId, dataError }: HandoffInput): boolean {
  if (!sessionReady) return false;
  if (dataError) return true;
  return dataReady && loadedUserId === userId;
}

// One launch per JS process. Marked only once the animation finishes, so a double-invoked
// initializer (React StrictMode) still sees a cold start.
let launchPlayed = false;

export function isColdStart(): boolean {
  return !launchPlayed;
}

const waiting = new Set<() => void>();

export function markLaunchPlayed(): void {
  launchPlayed = true;
  const runs = [...waiting];
  waiting.clear();
  runs.forEach((run) => run());
}

/** Calls `run` when the launch animation has finished, or now if it already has. Returns a way to cancel. */
export function onLaunchPlayed(run: () => void): () => void {
  if (launchPlayed) run();
  else waiting.add(run);
  return () => { waiting.delete(run); };
}

/** Test helper: simulate a fresh process. */
export function resetLaunchStateForTests(): void {
  launchPlayed = false;
}
