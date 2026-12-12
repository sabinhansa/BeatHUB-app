// What a post plays (lane S): its bundled media asset, and the length the progress line uses.
import type { Post } from "@/src/contracts/m1";
import { MediaAsset, mediaById } from "@/src/media/catalog";

/** The asset a post shows, when it has bundled media. */
export function postAsset(post: Post): MediaAsset | undefined {
  return post.media ? mediaById(post.media.assetId) : undefined;
}

/** Playback length: the bundled media's, else the post's audio reference, else 30 s. */
export function postDuration(post: Post): number {
  return postAsset(post)?.durationSec ?? post.audio.durationSec ?? 30;
}
