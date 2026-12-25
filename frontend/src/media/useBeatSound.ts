import type { AudioSource } from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { loadPostFile } from "@/src/feed/postFiles";
import { hasOwnFiles, postAsset } from "@/src/feed/postMedia";
import { usePostFileDeps } from "@/src/feed/useLivePreview";
import type { BeatInfo } from "@/src/hooks/useBeatInfo";
import { cachedMedia } from "@/src/media/mediaCache";
import { useData } from "@/src/store/DataContext";

export type BeatSound =
  /** The prototype catalogue has beats without audio. People can still record on those. */
  | { status: "none" }
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; source: AudioSource; durationSec: number };

/**
 * The beat as a file on this device, ready to play under a recording. It is fetched whole first: a
 * beat that buffers half way through would ruin the take.
 */
export function useBeatSound(beat: Pick<BeatInfo, "post" | "durationSec"> | undefined): { sound: BeatSound; retry: () => void } {
  const { sandboxAuth } = useData();
  const deps = usePostFileDeps();
  const post = beat?.post;
  const asset = post && postAsset(post);
  const remote = post && hasOwnFiles(post, sandboxAuth !== null) ? post : undefined;
  const latest = useRef(remote);
  latest.current = remote;
  const path = remote?.audio.path;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ path: string; uri: string | null } | null>(null);

  useEffect(() => {
    if (!path || !latest.current) return;
    let alive = true;
    setLoaded(null);
    loadPostFile(latest.current, "audio", deps).then(
      (uri) => { if (alive) setLoaded({ path, uri }); },
      () => { if (alive) setLoaded({ path, uri: null }); },
    );
    return () => { alive = false; };
  }, [attempt, deps, path]);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  // The players restart when their source changes, so it keeps its identity between renders.
  const uri = path ? (loaded?.path === path ? loaded.uri : cachedMedia(path)) : undefined;
  const durationSec = asset?.durationSec ?? beat?.durationSec ?? 0;
  const sound = useMemo<BeatSound>(() => {
    if (asset) return { status: "ready", source: asset.source, durationSec };
    if (!path) return { status: "none" };
    if (uri) return { status: "ready", source: { uri }, durationSec };
    return { status: uri === null ? "failed" : "loading" };
  }, [asset, durationSec, path, uri]);
  return { sound, retry };
}
