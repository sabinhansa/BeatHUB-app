// Cards for beats and demos that are posts on the server. Posts have no flat artwork of their own,
// so the cover is picked from the id and stays the same everywhere.
import type { Post } from "@/src/contracts/m1";
import { artworkFor } from "@/src/data/shopFixtures";
import type { MessageAttachment } from "@/src/types/messages";
import type { ListingArtwork } from "@/src/types/shop";
import { hashOf } from "@/src/utils/hash";

export interface SharedPost {
  id: string;
  kind: "beat" | "demo";
  title: string;
  byline?: string;
  /** Null on a video without a beat. */
  beatId?: string | null;
}

export const postArtwork = (post: Pick<SharedPost, "id" | "beatId">): ListingArtwork => artworkFor(hashOf(post.beatId ?? post.id));

/** The card shown until the server's own arrives with the stored message. */
export function postAttachment(post: SharedPost | Post): MessageAttachment {
  const byline = "author" in post ? post.author.displayName : post.byline ?? "";
  const artwork = postArtwork(post);
  return post.kind === "beat"
    ? { kind: "beat", beatId: post.id, title: post.title, byline, artwork }
    : { kind: "demo", demoId: post.id, title: post.title, beatTitle: "a beat", byline, artwork };
}
