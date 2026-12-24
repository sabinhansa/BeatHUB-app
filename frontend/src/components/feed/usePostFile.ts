import { useEffect, useRef, useState } from "react";

import type { Post } from "@/src/contracts/m1";
import { loadPostFile, PostFileRole } from "@/src/feed/postFiles";
import { usePostFileDeps } from "@/src/feed/useLivePreview";
import { cachedMedia } from "@/src/media/mediaCache";

/**
 * A picture that belongs to a live post, once it is on this device. Null until then, and when it
 * can't be fetched: the generated artwork underneath is a complete fallback, so nothing is reported.
 */
export function usePostFile(post: Post, role: Extract<PostFileRole, "cover" | "poster">): string | null {
  const deps = usePostFileDeps();
  const path = post[role]?.path ?? null;
  const latest = useRef(post);
  latest.current = post;
  const [loaded, setLoaded] = useState<{ path: string; uri: string } | null>(null);
  useEffect(() => {
    if (!path || cachedMedia(path)) return;
    let alive = true;
    loadPostFile(latest.current, role, deps).then(
      (uri) => { if (alive) setLoaded({ path, uri }); },
      () => undefined,
    );
    return () => { alive = false; };
  }, [deps, path, role]);
  if (!path) return null;
  return cachedMedia(path) ?? (loaded?.path === path ? loaded.uri : null);
}
