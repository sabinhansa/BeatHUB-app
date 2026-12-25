import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { Beat, ErrorCode, Lane, Post } from "@/src/contracts/m1";
import type { FeedName } from "@/src/contracts/social";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { useData } from "@/src/store/DataContext";

export const FEED_PAGE_SIZE = 8;
const NONE: Post[] = [];

export type FeedStatus = "loading" | "ready" | "error";

export interface FeedLaneState {
  /** Raw adapter posts. Apply `withViewerState` from `useData()` at render time. */
  posts: Post[];
  status: FeedStatus;
  errorCode: ErrorCode | null;
  loadingMore: boolean;
  hasMore: boolean;
  /** Beats that demos in this lane answer, by id. */
  parentBeats: Record<string, Beat>;
  loadMore: () => void;
  retry: () => void;
  /** Reads the first page again and keeps the current posts on screen until it arrives. */
  refresh: () => void;
  refreshing: boolean;
}

// Reads one lane through the `DataContext` boundary, a page at a time. Nothing here knows which
// adapter is behind it, so #22 and #23 can reuse it with the live adapter unchanged. While `enabled`
// is false nothing is read; turning it on reads the lane from the top.
export function useFeedLane(lane: Lane | FeedName, { pageSize = FEED_PAGE_SIZE, enabled = true } = {}): FeedLaneState {
  const { listPosts, listFeed, getPost, newPosts } = useData();
  const read = useCallback(
    (options: { cursor?: string; limit: number }) => (lane === "drops" || lane === "following" ? listFeed(lane, options) : listPosts(lane, options)),
    [lane, listFeed, listPosts]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [status, setStatus] = useState<FeedStatus>("loading");
  const [errorCode, setErrorCode] = useState<ErrorCode | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [parentBeats, setParentBeats] = useState<Record<string, Beat>>({});
  const token = useRef(0);
  const inFlight = useRef(false);
  const parentsRequested = useRef(new Set<string>());

  const resolveParents = useCallback((items: Post[]) => {
    for (const item of items) {
      const beatId = item.kind === "demo" ? item.beatId : null;
      if (!beatId || parentsRequested.current.has(beatId)) continue;
      parentsRequested.current.add(beatId);
      const mine = token.current;
      getPost(beatId).then(
        (beat) => {
          if (mine === token.current && beat.kind === "beat") setParentBeats((current) => ({ ...current, [beat.id]: beat }));
        },
        () => parentsRequested.current.delete(beatId),
      );
    }
  }, [getPost]);

  const loadFirst = useCallback(() => {
    token.current += 1;
    const mine = token.current;
    inFlight.current = true;
    parentsRequested.current = new Set();
    setStatus("loading");
    setErrorCode(null);
    setPosts([]);
    setCursor(null);
    setParentBeats({});
    setLoadingMore(false);
    setRefreshing(false);
    read({ limit: pageSize }).then(
      (page) => {
        if (mine !== token.current) return;
        inFlight.current = false;
        setPosts(page.items);
        setCursor(page.nextCursor);
        setStatus("ready");
        resolveParents(page.items);
      },
      (cause) => {
        if (mine !== token.current) return;
        inFlight.current = false;
        setErrorCode(toRepoError(cause).code);
        setStatus("error");
      },
    );
  }, [pageSize, read, resolveParents]);

  const refresh = useCallback(() => {
    if (status !== "ready") return loadFirst();
    token.current += 1;
    const mine = token.current;
    inFlight.current = true;
    setLoadingMore(false);
    setRefreshing(true);
    read({ limit: pageSize }).then(
      (page) => {
        if (mine !== token.current) return;
        inFlight.current = false;
        setRefreshing(false);
        setPosts(page.items);
        setCursor(page.nextCursor);
        resolveParents(page.items);
      },
      () => {
        if (mine !== token.current) return;
        // Offline or a hiccup: the posts already here are still good.
        inFlight.current = false;
        setRefreshing(false);
      },
    );
  }, [loadFirst, pageSize, read, resolveParents, status]);

  // Before paint, so a lane that is read again never shows its old posts for a frame.
  useLayoutEffect(() => {
    if (enabled) loadFirst();
    return () => { token.current += 1; };
  }, [enabled, loadFirst]);

  const loadMore = useCallback(() => {
    if (!cursor || inFlight.current || status !== "ready") return;
    const mine = token.current;
    inFlight.current = true;
    setLoadingMore(true);
    read({ cursor, limit: pageSize }).then(
      (page) => {
        if (mine !== token.current) return;
        inFlight.current = false;
        setLoadingMore(false);
        setPosts((current) => {
          const seen = new Set(current.map((item) => item.id));
          return [...current, ...page.items.filter((item) => !seen.has(item.id))];
        });
        setCursor(page.nextCursor);
        resolveParents(page.items);
      },
      () => {
        if (mine !== token.current) return;
        // Keep what is on screen; the next end-reached event retries.
        inFlight.current = false;
        setLoadingMore(false);
      },
    );
  }, [cursor, pageSize, read, resolveParents, status]);

  // Your own new post is there the moment you come back to Drops, whatever the ranking would say.
  const fresh = lane === "drops" && status === "ready" ? newPosts : NONE;
  useEffect(() => resolveParents(fresh), [fresh, resolveParents]);
  const shown = useMemo(() => {
    if (fresh.length === 0) return posts;
    const ids = new Set(fresh.map((post) => post.id));
    return [...fresh, ...posts.filter((post) => !ids.has(post.id))];
  }, [fresh, posts]);

  return { posts: shown, status, errorCode, loadingMore, hasMore: cursor !== null, parentBeats, loadMore, retry: loadFirst, refresh, refreshing };
}
