// Shop slice of DataContext (lane D). DataProvider spreads this into `useData()`, so screens reach
// the catalog, cart and purchases only through the data boundary.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { SHOP_LISTINGS, SHOP_PRODUCERS } from "@/src/data/shopFixtures";
import { shopIdentity, ShopRepository, shopRepository } from "@/src/repositories/shopRepository";
import { appReturnUrl } from "@/src/services/paymentPage";
import { LiveCommerce, LiveCommerceSource, fileKindFor, toLine, toPurchase, useLiveCommerce } from "@/src/store/useLiveCommerce";
import { LiveShopSource, useLiveShop } from "@/src/store/useLiveShop";
import type { OrderRecord } from "@/src/contracts/commerce";
import type { SessionUser } from "@/src/types";
import type { AgreedPrice, CartItem, Listing, ListingDraft, Order, PaymentMethod, Purchase, ShopProducer } from "@/src/types/shop";
import { uuid } from "@/src/utils/uuid";

export interface ShopState {
  shopReady: boolean;
  /** The server's catalog could not be read (live sessions only). `refreshShop` tries again. */
  shopFailed: boolean;
  /** Reads the server's catalog again. With `force` false it does nothing while the last read is recent. */
  refreshShop: (force?: boolean) => Promise<void>;
  /** Reads one listing from the server when it is not loaded yet. Resolves to null when it does not exist. */
  loadListing: (id: string) => Promise<Listing | null>;
  /** Reads everything one person sells. */
  loadSellerListings: (producerId: string) => Promise<void>;
  listings: Listing[];
  cart: CartItem[];
  /** The signed-in user's library, newest first. Profile > Purchases reads this. */
  purchases: Purchase[];
  getListing: (id: string) => Listing | undefined;
  getShopProducer: (id: string) => ShopProducer | undefined;
  listingsByProducer: (producerId: string) => Listing[];
  /** `agreed`: a price agreed in Messages (accepted offer) instead of the list price. */
  addToCart: (listing: Listing, optionId: string, agreed?: AgreedPrice) => Promise<void>;
  removeFromCart: (lineId: string) => Promise<void>;
  checkout: (items: CartItem[], method: PaymentMethod) => Promise<Order>;
  /** Real payments (live sessions only). Null on fixtures, where `checkout` simulates one. */
  commerce: LiveCommerce | null;
  /** Places a live order. Follow `url` to pay, then call `confirmOrder`. */
  startCheckout: (items: CartItem[], order: { licensee: string; expectedCents: number; clientKey: string }) => Promise<{ orderId: string; url: string | null }>;
  /** Checks a live order. Once it is paid, its items leave the cart and join the purchases. */
  confirmOrder: (orderId: string, leave?: boolean) => Promise<OrderRecord>;
  getOrder: (orderId: string) => Order | undefined;
  claimFree: (listing: Listing) => Promise<Purchase>;
  /** Fixtures show the listing before storage confirms it. A live session waits for the server. */
  publishListing: (draft: ListingDraft) => Promise<Listing>;
}

const NONE: Purchase[] = [];

export function useShopState(user: SessionUser | null, source: (LiveShopSource & { commerce?: LiveCommerceSource | null }) | null = null, repository: ShopRepository = shopRepository): ShopState {
  const live = useLiveShop(source);
  const commerce = useLiveCommerce(source?.commerce ?? null);
  const { checkout: checkoutLive, confirm: confirmLive, attachFile } = commerce ?? {};
  // One id per draft: publishing the same draft again after a lost reply updates it, never copies it.
  const draftIds = useRef(new WeakMap<ListingDraft, string>());
  const userId = user?.id ?? null;
  const [localListings, setListings] = useState<Listing[]>(SHOP_LISTINGS);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [localPurchases, setPurchases] = useState<Purchase[]>([]);
  const [localReady, setReady] = useState(false);
  const listings = live ? live.listings : localListings;
  const shopReady = live ? live.ready && localReady : localReady;
  // A live session's purchases come from the server only, never from this device.
  const purchases = live ? commerce?.purchases ?? NONE : localPurchases;

  useEffect(() => {
    let active = true;
    setReady(false);
    if (!userId) {
      setCart([]);
      setPurchases([]);
      void repository.listListings().then((l) => { if (active) { setListings(l); setReady(true); } });
      return () => { active = false; };
    }
    repository.load(userId).then(
      (snapshot) => {
        if (!active) return;
        setListings(snapshot.listings);
        setCart(snapshot.cart);
        setPurchases(snapshot.purchases);
        setReady(true);
      },
      (cause) => {
        console.warn("[shop] Failed to load", cause);
        if (active) setReady(true);
      },
    );
    return () => { active = false; };
  }, [repository, userId]);

  const find = live?.find;
  const getListing = useCallback((id: string) => (find ? find(id) : listings.find((l) => l.id === id)), [find, listings]);
  // Stable while the catalog changes: screens list these in effect dependencies.
  const { refresh, loadListing: loadLive, loadSeller } = live ?? {};
  const refreshShop = useCallback(async (force?: boolean) => { await refresh?.(force); }, [refresh]);
  const loadListing = useCallback(async (id: string) => (loadLive ? loadLive(id) : localListings.find((l) => l.id === id) ?? null), [loadLive, localListings]);
  const loadSellerListings = useCallback(async (id: string) => { await loadSeller?.(id); }, [loadSeller]);
  const listingsByProducer = useCallback((producerId: string) => listings.filter((l) => l.producerId === producerId), [listings]);
  const getShopProducer = useCallback((id: string) => {
    const known = live ? undefined : SHOP_PRODUCERS.find((p) => p.id === id);
    if (known) return known;
    const listing = listings.find((l) => l.producerId === id);
    if (listing) return shopIdentity({ id, name: listing.producerName, handle: listing.producerHandle });
    if (user && user.id === id) return shopIdentity(user);
    return undefined;
  }, [listings, live, user]);

  const addToCart = useCallback(async (listing: Listing, optionId: string, agreed?: AgreedPrice) => {
    if (!userId) throw new Error("Enter the demo to shop.");
    setCart(await repository.addToCart(userId, listing, optionId, undefined, agreed));
  }, [repository, userId]);

  const removeFromCart = useCallback(async (lineId: string) => {
    if (!userId) return;
    setCart((current) => current.filter((i) => i.id !== lineId));
    setCart(await repository.removeFromCart(userId, lineId));
  }, [repository, userId]);

  const checkout = useCallback(async (items: CartItem[], method: PaymentMethod) => {
    if (!userId) throw new Error("Enter the demo to shop.");
    if (live) throw new Error("A live session pays through startCheckout.");
    const order = await repository.checkout(userId, items, method);
    setPurchases((current) => [...order.purchases, ...current]);
    const bought = new Set(items.map((i) => i.id));
    setCart((current) => current.filter((i) => !bought.has(i.id)));
    return order;
  }, [live, repository, userId]);

  const startCheckout = useCallback(async (items: CartItem[], order: { licensee: string; expectedCents: number; clientKey: string }) => {
    if (!checkoutLive) throw new Error("Payments are not available yet.");
    return checkoutLive({ ...order, items: items.map(toLine), returnTo: appReturnUrl() });
  }, [checkoutLive]);

  const confirmOrder = useCallback(async (orderId: string, leave?: boolean) => {
    if (!confirmLive || !userId) throw new Error("Payments are not available yet.");
    const order = await confirmLive(orderId, leave);
    if (order.status === "paid") {
      let left: CartItem[] | null = null;
      for (const item of order.items) left = await repository.removeFromCart(userId, `${item.listingId}:${item.optionId}`);
      if (left) setCart(left);
    }
    return order;
  }, [confirmLive, repository, userId]);

  const getOrder = useCallback((orderId: string): Order | undefined => {
    const lines = purchases.filter((p) => p.orderId === orderId);
    if (lines.length === 0) return undefined;
    const subtotalCents = lines.reduce((s, p) => s + p.listCents, 0);
    const totalCents = lines.reduce((s, p) => s + p.paidCents, 0);
    return { id: orderId, purchases: lines, subtotalCents, discountCents: subtotalCents - totalCents, totalCents, paymentMethod: lines[0].paymentMethod, createdAt: lines[0].purchasedAt };
  }, [purchases]);

  const claimFree = useCallback(async (listing: Listing) => {
    if (!userId) throw new Error("Enter the demo to download.");
    if (live) {
      if (!checkoutLive || !confirmLive) throw new Error("Downloads are not available yet.");
      const { orderId } = await checkoutLive({
        items: [{ listingId: listing.id, optionId: listing.type === "beat" ? "free" : "standard" }],
        clientKey: uuid(), licensee: user?.name ?? "", expectedCents: 0, returnTo: appReturnUrl(),
      });
      return toPurchase((await confirmLive(orderId)).items[0]);
    }
    const purchase = await repository.claimFree(userId, listing);
    setPurchases((current) => [purchase, ...current]);
    return purchase;
  }, [checkoutLive, confirmLive, live, repository, user?.name, userId]);

  const publishListing = useCallback(async (draft: ListingDraft) => {
    if (!user) throw new Error("Enter the demo to post.");
    const listing = repository.buildListing(user, draft);
    if (live) {
      const id = draftIds.current.get(draft) ?? uuid();
      draftIds.current.set(draft, id);
      const saved = await live.publish(listing, id);
      const upload = draft.upload?.master;
      const kind = upload && fileKindFor(listing, upload.contentType);
      // The listing is up already. Its page shows any file that is still missing and takes it there.
      if (attachFile && kind) await attachFile(id, kind, { path: upload.path, name: draft.fileName ?? listing.title }).catch(() => undefined);
      return saved;
    }
    setListings((current) => [listing, ...current]);
    try {
      await repository.publishListing(listing);
    } catch (cause) {
      setListings((current) => current.filter((l) => l.id !== listing.id));
      throw cause;
    }
    return listing;
  }, [attachFile, live, repository, user]);

  return useMemo(() => ({
    shopReady, shopFailed: live?.failed ?? false, refreshShop, loadListing, loadSellerListings, listings, cart, purchases, getListing, getShopProducer, listingsByProducer,
    addToCart, removeFromCart, checkout, commerce, startCheckout, confirmOrder, getOrder, claimFree, publishListing,
  }), [addToCart, cart, checkout, claimFree, commerce, confirmOrder, getListing, getOrder, getShopProducer, listings, listingsByProducer, live?.failed, loadListing, loadSellerListings, publishListing, refreshShop, purchases, removeFromCart, shopReady, startCheckout]);
}
