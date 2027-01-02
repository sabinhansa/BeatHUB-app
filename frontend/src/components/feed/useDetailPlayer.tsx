import React, { useCallback, useEffect, useState } from "react";

import { PostMedia } from "@/src/components/feed/PostMedia";
import { VideoOverlays } from "@/src/components/video/OverlayText";
import type { Post } from "@/src/contracts/m1";
import type { PlaybackClock } from "@/src/feed/clock";
import { hasOwnFiles } from "@/src/feed/postMedia";
import { useLivePreview } from "@/src/feed/useLivePreview";
import { useSimulatedPlayback } from "@/src/hooks/useSimulatedPlayback";
import { useData } from "@/src/store/DataContext";

export interface DetailPlayer {
  playing: boolean;
  elapsed: number;
  total: number;
  /** 0 to 1. */
  progress: number;
  toggle: () => void;
  stop: () => void;
  /** Shown under the player when the sound could not be loaded. */
  issue?: string;
  /** What the player shows. Undefined means the generated artwork. */
  media?: React.ReactNode;
}

const PREVIEW_ISSUE = { offline: "Can't load the sound. Check your connection.", unavailable: "This sound isn't available right now.", removed: "This post was removed." };

/** The player on a post's own page. A live post plays its uploaded sound or video; fixtures play bundled media. */
export function useDetailPlayer(post: Post | undefined, durationSec: number, artId: string): DetailPlayer {
  const { sandboxAuth } = useData();
  const live = post !== undefined && hasOwnFiles(post, sandboxAuth !== null);
  const simulated = useSimulatedPlayback(durationSec);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [clock, setClock] = useState<PlaybackClock | null>(null);
  const preview = useLivePreview(live, live && playing ? post : null);
  useEffect(() => clock?.subscribe(setElapsed), [clock]);

  // Play stays pressed only while something can be heard.
  const failed = preview.state.status === "failed" ? preview.state.reason : null;
  const [issue, setIssue] = useState<string>();
  useEffect(() => {
    if (!failed) return;
    setIssue(PREVIEW_ISSUE[failed]);
    setPlaying(false);
  }, [failed]);
  const toggle = useCallback(() => { setIssue(undefined); setPlaying((value) => !value); }, []);
  const stop = useCallback(() => setPlaying(false), []);

  if (!live) {
    return { ...simulated, media: post?.media ? <PostMedia post={post} playing={simulated.playing} artId={artId} /> : undefined };
  }
  const total = Math.max(1, clock?.getDuration() ?? durationSec);
  return {
    playing, elapsed, total, progress: Math.min(1, elapsed / total), toggle, stop, issue,
    media: (
      <>
        <PostMedia post={post} playing={playing} artId={artId} onClock={setClock} liveClock={preview.clock} />
        {post.video && post.overlays?.length ? <VideoOverlays overlays={post.overlays} testID="detail-overlays" /> : null}
      </>
    ),
  };
}
