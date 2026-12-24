import React from "react";
import { Image, StyleSheet } from "react-native";

import { FeedArtwork } from "@/src/components/feed/FeedArtwork";
import { usePostFile } from "@/src/components/feed/usePostFile";
import type { Beat } from "@/src/contracts/m1";

function Uploaded({ post }: { post: Beat }) {
  const uri = usePostFile(post, "cover");
  return uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" testID={`beat-cover-${post.id}`} /> : null;
}

/** A beat's small picture: its uploaded cover over the generated artwork. Fill a sized, clipped box with it. */
export function BeatCover({ id, post }: { id: string; post?: Beat | null }) {
  return (
    <>
      <FeedArtwork id={id} />
      {post?.cover ? <Uploaded post={post} /> : null}
    </>
  );
}
