import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { MediaRef, Post } from "@/src/contracts/m1";
import type { PlaybackClock } from "@/src/feed/clock";
import { createExpoAudioEngine } from "@/src/feed/expoAudioEngine";
import { createLivePreview, PreviewEngine, PreviewState } from "@/src/feed/livePreview";
import { registerPlaybackStopper } from "@/src/feed/playback";
import { loadPostFile, PostFileDeps } from "@/src/feed/postFiles";
import { useData } from "@/src/store/DataContext";

/** Reads for a post's private files, with a stable identity. */
export function usePostFileDeps(): PostFileDeps {
  const { getPost, mediaRequest } = useData();
  const latest = useRef({ getPost, mediaRequest });
  latest.current = { getPost, mediaRequest };
  return useMemo(() => ({
    getPost: (id: string) => latest.current.getPost(id),
    mediaRequest: (ref: MediaRef) => latest.current.mediaRequest(ref),
  }), []);
}

/**
 * Plays the audible post's preview on a live session. `enabled` is false on fixtures, where bundled
 * media plays instead. A post with a video is silent here, because the video carries its own sound.
 * `next` is fetched ahead so that a swipe starts at once. The engine is injectable for tests.
 */
export function useLivePreview(enabled: boolean, post: Post | null, { next = null, engine: injected }: { next?: Post | null; engine?: PreviewEngine } = {}) {
  const { markPostRemoved } = useData();
  const deps = usePostFileDeps();
  const removed = useRef(markPostRemoved);
  removed.current = markPostRemoved;
  const [state, setState] = useState<PreviewState>({ status: "idle" });

  const engine = useMemo(() => (enabled ? injected ?? createExpoAudioEngine() : null), [enabled, injected]);
  const preview = useMemo(() => {
    if (!engine) return null;
    return createLivePreview({
      engine,
      load: (item) => loadPostFile(item, "audio", deps),
      onRemoved: (id) => removed.current(id),
      onState: setState,
    });
  }, [deps, engine]);

  useEffect(() => (preview ? registerPlaybackStopper(() => { preview.stop(); engine?.release?.(); }) : undefined), [engine, preview]);
  useEffect(() => () => { preview?.stop(); engine?.release?.(); }, [engine, preview]);

  const audible = post?.video ? null : post;
  const postRef = useRef(audible);
  postRef.current = audible;
  const postId = audible?.id ?? null;
  useEffect(() => {
    if (!preview) return;
    if (postId && postRef.current) void preview.play(postRef.current);
    else preview.stop();
  }, [preview, postId]);

  // Fetching ahead waits until the current post plays, so the two never compete for bandwidth.
  const ahead = state.status === "playing" && next && !next.video ? next : null;
  const aheadRef = useRef(ahead);
  aheadRef.current = ahead;
  const aheadId = ahead?.id ?? null;
  useEffect(() => {
    if (aheadId && aheadRef.current) loadPostFile(aheadRef.current, "audio", deps).catch(() => undefined);
  }, [aheadId, deps]);

  const retry = useCallback(() => { void preview?.retry(); }, [preview]);
  const clock: PlaybackClock | null = engine?.clock ?? null;
  return { state, retry, clock };
}
