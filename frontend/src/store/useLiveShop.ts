// The server's Shop catalog (live sessions only). useShopState reads listings from here instead of
// the fixtures when the adapter has a `shop` slice.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ListingRecord } from "@/src/contracts/catalog";
import type { Page } from "@/src/contracts/m1";
import { toListing, toListingInput } from "@/src/repositories/listingMapping";
import { ListingQuery, SandboxShop, toRepoError } from "@/src/repositories/sandboxRepository";
import type { Listing } from "@/src/types/shop";

const PAGE = 50;
/** The Shop filters and searches on the device, so it holds the newest listings only. */
const MAX_PAGES = 4;
/** Coming back to the Shop within this time does not read the catalog again. */
const FRESH_MS = 30_000;

export interface LiveShopSource {
  shop: SandboxShop;
  /** The signed-in profile, or null while nobody is. */
  profileId: string | null;
  /** Runs a read or an idempotent write with retries, session checks and denial handling. */
  run: <Value>(task: () => Promise<Value>) => Promise<Value>;
}

export interface LiveShop {
  ready: boolean;
  failed: boolean;
  /** Published listings. */
  listings: Listing[];
  /** Any loaded listing, including sold ones and the seller's own drafts. */
  find: (id: string) => Listing | undefined;
  refresh: (force?: boolean) => Promise<void>;
  loadListing: (id: string) => Promise<Listing | null>;
  loadSeller: (id: string) => Promise<void>;
  publish: (listing: Listing, id: string) => Promise<Listing>;
}

type Catalog = Record<string, Listing>;

const add = (catalog: Catalog, items: Listing[]): Catalog => ({ ...catalog, ...Object.fromEntries(items.map((item) => [item.id, item])) });

export function useLiveShop(source: LiveShopSource | null): LiveShop | null {
  const shop = source?.shop ?? null;
  const profileId = source?.profileId ?? null;
  const run = source?.run;
  const [catalog, setCatalog] = useState<Catalog>({});
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const loadedAt = useRef(0);
  // Bumped on every account change: a reply that belongs to the previous account is dropped.
  const generation = useRef(0);

  const readAll = useCallback(async (query: ListingQuery): Promise<{ items: Listing[]; complete: boolean }> => {
    const items: Listing[] = [];
    let cursor: string | null = null;
    for (let pages = 0; pages < MAX_PAGES; pages += 1) {
      const page: Page<ListingRecord> = await run!(() => shop!.listListings({ ...query, cursor, limit: PAGE }));
      items.push(...page.items.map(toListing));
      cursor = page.nextCursor;
      if (!cursor) return { items, complete: true };
    }
    return { items, complete: false };
  }, [run, shop]);

  const refresh = useCallback(async (force = true) => {
    if (!shop || !profileId) return;
    if (!force && Date.now() - loadedAt.current < FRESH_MS) return;
    const started = generation.current;
    loadedAt.current = Date.now();
    try {
      const { items, complete } = await readAll({});
      if (started !== generation.current) return;
      // A complete read is the whole catalog, so listings missing from it are gone.
      setCatalog((current) => add(complete ? Object.fromEntries(Object.entries(current).filter(([, item]) => item.status !== "published")) : current, items));
      setFailed(false);
    } catch (cause) {
      if (started !== generation.current) return;
      console.warn("[shop] The catalog could not be loaded", toRepoError(cause).code);
      loadedAt.current = 0;
      setFailed(true);
    }
    setReady(true);
  }, [profileId, readAll, shop]);

  useEffect(() => {
    generation.current += 1;
    loadedAt.current = 0;
    setCatalog({});
    setReady(false);
    setFailed(false);
    void refresh();
  }, [refresh]);

  const loadListing = useCallback(async (id: string): Promise<Listing | null> => {
    const started = generation.current;
    try {
      const listing = toListing(await run!(() => shop!.getListing(id)));
      if (started === generation.current) setCatalog((current) => add(current, [listing]));
      return listing;
    } catch (cause) {
      if (toRepoError(cause).code !== "not_found") throw cause;
      if (started === generation.current) setCatalog(({ [id]: _gone, ...rest }) => rest);
      return null;
    }
  }, [run, shop]);

  const loadSeller = useCallback(async (id: string) => {
    const started = generation.current;
    const { items } = await readAll({ sellerId: id });
    if (started === generation.current) setCatalog((current) => add(current, items));
  }, [readAll]);

  const publish = useCallback(async (listing: Listing, id: string) => {
    const started = generation.current;
    const saved = toListing(await run!(() => shop!.saveListing(toListingInput(listing, id), true)));
    if (started === generation.current) setCatalog((current) => add(current, [saved]));
    return saved;
  }, [run, shop]);

  const listings = useMemo(
    () => Object.values(catalog).filter((item) => item.status === "published").sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    [catalog],
  );
  const find = useCallback((id: string) => catalog[id], [catalog]);

  return useMemo(
    () => (shop ? { ready, failed, listings, find, refresh, loadListing, loadSeller, publish } : null),
    [failed, find, listings, loadListing, loadSeller, publish, ready, refresh, shop],
  );
}
