// The rules of a video post, without any player or screen: what can be cut, where the beat is at any
// moment, and what the caption offers.
import type { Beat, VideoEdit, VideoOverlay } from "@/src/contracts/m1";
import type { LocalFile } from "@/src/media/files";

export const MAX_CLIP_SECONDS = 60;
export const MIN_CLIP_SECONDS = 1;
export const MAX_OVERLAYS = 3;
export const MAX_OVERLAY_TEXT = 80;
export const MAX_CAPTION = 500;

/** Everything a person has decided about the video so far. This is also what a saved draft holds. */
export interface VideoProject {
  file: LocalFile;
  /** Length of the whole file. */
  durationSec: number;
  edit: VideoEdit;
  overlays: VideoOverlay[];
  caption: string;
  productId: string | null;
}

const tenth = (value: number) => Math.round(value * 10) / 10;
const between = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high));

/** Keeps a cut inside the file and inside the limits, and the cover inside the cut. */
export function fitEdit(edit: VideoEdit, durationSec: number): VideoEdit {
  const longest = Math.min(MAX_CLIP_SECONDS, durationSec);
  const lengthSec = between(edit.lengthSec, Math.min(MIN_CLIP_SECONDS, longest), longest);
  const startSec = between(edit.startSec, 0, durationSec - lengthSec);
  return { ...edit, startSec: tenth(startSec), lengthSec: Math.floor(lengthSec * 10) / 10, coverSec: tenth(between(edit.coverSec, startSec, startSec + lengthSec)) };
}

export function newProject(file: LocalFile, durationSec: number, beat: { id: string; startSec: number } | null, keepsOwnSound = true): VideoProject {
  return {
    file,
    durationSec,
    edit: fitEdit({
      startSec: 0,
      lengthSec: durationSec,
      coverSec: 0,
      beatId: beat?.id ?? null,
      beatStartSec: beat?.startSec ?? 0,
      voiceVolume: keepsOwnSound ? 1 : 0,
      beatVolume: beat ? 1 : 0,
    }, durationSec),
    overlays: [],
    caption: "",
    productId: null,
  };
}

/** Tags a beat and plays it under the video, or takes the beat off. Without one the video needs its own sound back. */
export function tagBeat(edit: VideoEdit, beatId: string | null): VideoEdit {
  return { ...edit, beatId, beatStartSec: 0, beatVolume: beatId ? 1 : 0, voiceVolume: beatId ? edit.voiceVolume : 1 };
}

/** Where a beat stood when filming began, from where it stood when filming stopped `lengthSec` later. */
export function beatStartFrom(stoppedAtSec: number, lengthSec: number, beatSec: number): number {
  if (!(beatSec > 0)) return 0;
  return Math.round((((stoppedAtSec - lengthSec) % beatSec) + beatSec) % beatSec * 100) / 100;
}

/** Where the beat is when the video is at `videoSec`. It starts over when it runs out. */
export function beatPosition(edit: Pick<VideoEdit, "startSec" | "beatStartSec">, videoSec: number, beatSec: number): number {
  if (!(beatSec > 0)) return 0;
  return (edit.beatStartSec + Math.max(0, videoSec - edit.startSec)) % beatSec;
}

/** Whether two positions in a looping beat are close, also across the seam. */
export function inStep(a: number, b: number, beatSec: number, slackSec: number): boolean {
  const gap = Math.abs(a - b);
  return Math.min(gap, beatSec - gap) <= slackSec;
}

/** Only what the server needs to know: a video without a beat has nothing to say about one. */
export function uploadOptions(edit: VideoEdit): Partial<VideoEdit> & { beatId?: string } {
  const { beatId, beatStartSec, beatVolume, ...rest } = edit;
  return beatId ? { ...rest, beatId, beatStartSec, beatVolume } : rest;
}

const LONGEST_TITLE = 60;

/** A post needs a title. A tagged video is named after its beat, a promo after the start of its caption. */
export function titleOf(caption: string, beatTitle: string | undefined): string {
  if (beatTitle) return beatTitle;
  const line = caption.trim().split("\n")[0].replace(/\s*#[^\s#]+/g, "").trim();
  if (!line) return "Video";
  return line.length <= LONGEST_TITLE ? line : `${line.slice(0, LONGEST_TITLE - 1).trimEnd()}…`;
}

const hashtag = (text: string) => text.toLowerCase().replace(/&/g, "n").replace(/[^\p{L}\p{N}]+/gu, "");

/** Hashtags worth adding: the beat's own words, then the ones producers use everywhere. */
export function suggestTags(beat: Pick<Beat, "genre" | "mood" | "bpm" | "tags"> | undefined, caption: string): string[] {
  const words = beat ? [beat.genre, ...beat.mood.split(/[,/]/), ...beat.tags, `${Math.round(beat.bpm)}bpm`, "typebeat"] : [];
  const used = new Set((caption.toLowerCase().match(/#[^\s#]+/g) ?? []).map((tag) => tag.slice(1)));
  const all = [...words, "producer", "beats", "newmusic"].map(hashtag).filter((tag) => tag.length > 1);
  return [...new Set(all)].filter((tag) => !used.has(tag)).slice(0, 8);
}

export function addTag(caption: string, tag: string): string {
  const next = `${caption}${caption && !/\s$/.test(caption) ? " " : ""}#${tag} `;
  return next.length > MAX_CAPTION ? caption : next;
}

/** Keeps a text inside the picture, clear of the lane labels above and of the caption and buttons below. `width` is the text's own share of the picture. */
export function placeOverlay(x: number, y: number, width = 0): { x: number; y: number } {
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return { x: round(between(x, Math.min(0.5, width / 2 + 0.02), Math.max(0.5, 0.98 - width / 2))), y: round(between(y, 0.14, 0.66)) };
}
