import { useCallback, useEffect, useRef, useState } from "react";

import type { Post } from "@/src/contracts/m1";
import type { Discovery, Person } from "@/src/contracts/social";
import { useData } from "@/src/store/DataContext";

export const SEARCH_DELAY_MS = 300;
export const SEARCH_PAGE_SIZE = 20;

export type SearchStatus = "loading" | "ready" | "error";

/**
 * Post and people results for what is typed, once typing pauses. A newer search, or clearing the
 * field, drops the answer of an older one. An empty query reads nothing.
 */
export function useSearch(text: string) {
  const { searchPosts, searchPeople } = useData();
  const query = text.trim();
  const [posts, setPosts] = useState<Post[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [status, setStatus] = useState<SearchStatus>("loading");
  const [cursor, setCursor] = useState<string | null>(null);
  const token = useRef(0);
  const loadingMore = useRef(false);

  const search = useCallback(() => {
    token.current += 1;
    const mine = token.current;
    loadingMore.current = false;
    setStatus("loading");
    Promise.all([searchPosts(query, { limit: SEARCH_PAGE_SIZE }), searchPeople(query)]).then(
      ([page, found]) => {
        if (mine !== token.current) return;
        setPosts(page.items);
        setCursor(page.nextCursor);
        setPeople(found);
        setStatus("ready");
      },
      () => { if (mine === token.current) setStatus("error"); },
    );
  }, [query, searchPeople, searchPosts]);

  useEffect(() => {
    token.current += 1; // whatever is still on its way answers an older query
    setPosts([]);
    setPeople([]);
    setCursor(null);
    setStatus("loading");
    if (!query) return;
    const timer = setTimeout(search, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query, search]);
  useEffect(() => () => { token.current += 1; }, []);

  const loadMore = useCallback(() => {
    if (!cursor || loadingMore.current || status !== "ready") return;
    const mine = token.current;
    loadingMore.current = true;
    searchPosts(query, { cursor, limit: SEARCH_PAGE_SIZE }).then(
      (page) => {
        if (mine !== token.current) return;
        loadingMore.current = false;
        setCursor(page.nextCursor);
        setPosts((current) => {
          const seen = new Set(current.map((post) => post.id));
          return [...current, ...page.items.filter((post) => !seen.has(post.id))];
        });
      },
      () => { if (mine === token.current) loadingMore.current = false; }, // reaching the end again retries
    );
  }, [cursor, query, searchPosts, status]);

  return { posts, people, status, loadMore, retry: search };
}

/** What to browse before anything is typed. */
export function useDiscovery() {
  const { discover } = useData();
  const [discovery, setDiscovery] = useState<Discovery | null>(null);
  const [failed, setFailed] = useState(false);
  const token = useRef(0);
  const load = useCallback(() => {
    token.current += 1;
    const mine = token.current;
    setFailed(false);
    discover().then(
      (found) => { if (mine === token.current) setDiscovery(found); },
      () => { if (mine === token.current) setFailed(true); },
    );
  }, [discover]);
  useEffect(() => {
    load();
    return () => { token.current += 1; };
  }, [load]);
  return { discovery, failed, retry: load };
}
