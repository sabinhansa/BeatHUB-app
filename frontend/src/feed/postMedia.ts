// What a post plays (lane S): its bundled media asset, and the length the progress line uses.
import type { Post } from "@/src/contracts/m1";
import { MediaAsset, mediaById } from "@/src/media/catalog";
import { isOnDevice } from "@/src/media/deviceFiles";

/** The asset a post shows, when it has bundled media. */
export function postAsset(post: Post): MediaAsset | undefined {
  return post.media ? mediaById(post.media.assetId) : undefined;
}

/** Playback length: the bundled media's, else the post's audio reference, else 30 s. */
export function postDuration(post: Post): number {
  return postAsset(post)?.durationSec ?? post.audio.durationSec ?? 30;
}

/** A post whose files are on this device: made in the offline demo, so it plays without a server. */
export const isDevicePost = (post: Post): boolean => !post.media && isOnDevice(post.audio.url);

/** Whether a post plays its own files, rather than bundled media or a simulated clock. */
export const hasOwnFiles = (post: Post, live: boolean): boolean => !post.media && (live || isDevicePost(post));

/** The shared preview player stays silent for these: their own picture or take carries the sound. */
export const soundsItself = (post: Post): boolean => !!post.video || (post.kind === "demo" && !!post.voiceOver);
