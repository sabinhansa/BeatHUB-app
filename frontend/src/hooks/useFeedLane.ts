import { useCallback, useEffect, useRef, useState } from "react";

import type { Beat, ErrorCode, Lane, Post } from "@/src/contracts/m1";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { useData } from "@/src/store/DataContext";

export const FEED_PAGE_SIZE = 8;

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
}

// Reads one lane through the `DataContext` boundary, a page at a time. Nothing here knows which
// adapter is behind it, so #22 and #23 can reuse it with the live adapter unchanged.
export function useFeedLane(lane: Lane, pageSize = FEED_PAGE_SIZE): FeedLaneState {
  const { listPosts, getPost } = useData();
  const [posts, setPosts] = useState<Post[]>([]);
  const [status, setStatus] = useState<FeedStatus>("loading");
  const [errorCode, setErrorCode] = useState<ErrorCode | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [parentBeats, setParentBeats] = useState<Record<string, Beat>>({});
  const token = useRef(0);
  const inFlight = useRef(false);
  const parentsRequested = useRef(new Set<string>());

  const resolveParents = useCallback((items: Post[]) => {
    for (const item of items) {
      if (item.kind !== "demo" || parentsRequested.current.has(item.beatId)) continue;
      parentsRequested.current.add(item.beatId);
      const mine = token.current;
      getPost(item.beatId).then(
        (beat) => {
          if (mine === token.current && beat.kind === "beat") setParentBeats((current) => ({ ...current, [beat.id]: beat }));
        },
        () => parentsRequested.current.delete(item.beatId),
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
    listPosts(lane, { limit: pageSize }).then(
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
  }, [lane, listPosts, pageSize, resolveParents]);

  useEffect(() => {
    loadFirst();
    return () => { token.current += 1; };
  }, [loadFirst]);

  const loadMore = useCallback(() => {
    if (!cursor || inFlight.current || status !== "ready") return;
    const mine = token.current;
    inFlight.current = true;
    setLoadingMore(true);
    listPosts(lane, { cursor, limit: pageSize }).then(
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
  }, [cursor, lane, listPosts, pageSize, resolveParents, status]);

  return { posts, status, errorCode, loadingMore, hasMore: cursor !== null, parentBeats, loadMore, retry: loadFirst };
}
