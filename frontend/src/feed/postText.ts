// Text the feed and post hub derive from a post (issue 33). Pure, so tests pin the exact copy.
import type { Beat, Post } from "@/src/contracts/m1";
import { formatDuration } from "@/src/feed/format";

/** One-line creator text under the title. Demos name their source beat. */
export function creatorLine(post: Post, parentBeat: Beat | null): string {
  if (post.kind === "beat") return post.author.displayName;
  return parentBeat ? `${post.author.displayName} · on ${parentBeat.title}` : post.author.displayName;
}

/** The beat a post is about: itself, or the one a demo or video carries. Null on a video without a beat. */
export const beatIdOf = (post: Post): string | null => (post.kind === "demo" ? post.beatId : post.id);

/** Metadata for the hub: BPM, key, genre, mood and length for beats; length and source for demos. */
export function metadataLine(post: Post, parentBeat: Beat | null): string {
  if (post.kind === "beat") {
    return [`${post.bpm} BPM`, post.musicalKey, post.genre, post.mood, formatDuration(post.audio.durationSec)]
      .filter((part): part is string => !!part)
      .join(" · ");
  }
  const what = post.video ? "Video" : "Demo";
  const source = parentBeat ? `${what} ${post.video ? "with" : "on"} ${parentBeat.title} by ${parentBeat.author.displayName}` : what;
  return `${source} · ${formatDuration(post.audio.durationSec)}`;
}

export function tagLine(post: Post): string | null {
  if (post.kind !== "beat" || post.tags.length === 0) return null;
  return post.tags.map((tag) => `#${tag.replace(/\s+/g, "")}`).join(" ");
}

/** Attribution text handed to the system share sheet. Plain text only: the app has no public links. */
export function shareMessage(post: Post, parentBeat: Beat | null): string {
  const by = `${post.author.displayName} (@${post.author.handle})`;
  if (post.kind === "beat") return `"${post.title}" by ${by}, a beat on BeatHUB.`;
  const source = parentBeat ? ` on "${parentBeat.title}" by ${parentBeat.author.displayName} (@${parentBeat.author.handle})` : "";
  return `"${post.title}" by ${by}, a ${post.video ? "video" : "demo"}${source} on BeatHUB.`;
}

/**
 * Comment count shown on the rail. The M1 contract has no comments yet, so this is a stable,
 * plausible number derived from the post (likes plus a per-id offset). Replace with
 * `post.counts.comments` once the contract adds it.
 */
export function commentCount(post: Post): number {
  let seed = 0;
  for (let index = 0; index < post.id.length; index += 1) seed = (seed * 31 + post.id.charCodeAt(index)) % 997;
  return Math.round(post.counts.likes * 0.07) + (seed % 23);
}

/** Initial for the small creator disc in the feed. */
export function initialOf(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? "?";
}
