import { useEffect, useMemo, useRef, useState } from "react";

import type { Post } from "@/src/contracts/m1";
import { createExpoAudioEngine } from "@/src/feed/expoAudioEngine";
import { createLivePreview, PreviewEngine, PreviewState } from "@/src/feed/livePreview";
import { registerPlaybackStopper } from "@/src/feed/playback";
import { useData } from "@/src/store/DataContext";

/**
 * Plays the audible post's signed preview on a live session. `enabled` is false on fixtures, where
 * the deterministic stand-in player is all the feed has. The engine is injectable for tests.
 */
export function useLivePreview(enabled: boolean, post: Post | null, engine?: PreviewEngine) {
  const { getPost, mediaRequest, markPostRemoved } = useData();
  const latest = useRef({ getPost, mediaRequest, markPostRemoved });
  latest.current = { getPost, mediaRequest, markPostRemoved };
  const [state, setState] = useState<PreviewState>({ status: "idle" });

  const preview = useMemo(() => {
    if (!enabled) return null;
    return createLivePreview({
      engine: engine ?? createExpoAudioEngine(),
      getPost: (id) => latest.current.getPost(id),
      mediaRequest: (ref) => latest.current.mediaRequest(ref),
      onRemoved: (id) => latest.current.markPostRemoved(id),
      onState: setState,
    });
  }, [enabled, engine]);

  useEffect(() => (preview ? registerPlaybackStopper(() => preview.stop()) : undefined), [preview]);
  useEffect(() => () => preview?.stop(), [preview]);

  const postRef = useRef(post);
  postRef.current = post;
  const postId = post?.id ?? null;
  useEffect(() => {
    if (!preview) return;
    const next = postRef.current;
    if (postId && next) void preview.play(next);
    else preview.stop();
  }, [preview, postId]);

  return { state, retry: () => { void preview?.retry(); } };
}
