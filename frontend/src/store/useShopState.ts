// Shop slice of DataContext (lane D). DataProvider spreads this into `useData()`, so screens reach
// the catalog, cart and purchases only through the data boundary.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { SHOP_LISTINGS, SHOP_PRODUCERS } from "@/src/data/shopFixtures";
import { shopIdentity, ShopRepository, shopRepository } from "@/src/repositories/shopRepository";
import type { SessionUser } from "@/src/types";
import type { CartItem, Listing, ListingDraft, Order, PaymentMethod, Purchase, ShopProducer } from "@/src/types/shop";

export interface ShopState {
  shopReady: boolean;
  listings: Listing[];
  cart: CartItem[];
  /** The signed-in user's library, newest first. Profile > Purchases reads this. */
  purchases: Purchase[];
  getListing: (id: string) => Listing | undefined;
  getShopProducer: (id: string) => ShopProducer | undefined;
  listingsByProducer: (producerId: string) => Listing[];
  /** `agreedCents`: a price agreed in Messages (accepted offer) instead of the list price. */
  addToCart: (listing: Listing, optionId: string, agreedCents?: number) => Promise<void>;
  removeFromCart: (lineId: string) => Promise<void>;
  checkout: (items: CartItem[], method: PaymentMethod) => Promise<Order>;
  getOrder: (orderId: string) => Order | undefined;
  claimFree: (listing: Listing) => Promise<Purchase>;
  /** Optimistic: the listing is in the Shop before storage confirms it. */
  publishListing: (draft: ListingDraft) => Promise<Listing>;
}

export function useShopState(user: SessionUser | null, repository: ShopRepository = shopRepository): ShopState {
  const userId = user?.id ?? null;
  const [listings, setListings] = useState<Listing[]>(SHOP_LISTINGS);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [shopReady, setReady] = useState(false);
  const cartRef = useRef(cart);
  cartRef.current = cart;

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

  const getListing = useCallback((id: string) => listings.find((l) => l.id === id), [listings]);
  const listingsByProducer = useCallback((producerId: string) => listings.filter((l) => l.producerId === producerId), [listings]);
  const getShopProducer = useCallback((id: string) => {
    const known = SHOP_PRODUCERS.find((p) => p.id === id);
    if (known) return known;
    const listing = listings.find((l) => l.producerId === id);
    if (listing) return shopIdentity({ id, name: listing.producerName, handle: listing.producerHandle });
    if (user && user.id === id) return shopIdentity(user);
    return undefined;
  }, [listings, user]);

  const addToCart = useCallback(async (listing: Listing, optionId: string, agreedCents?: number) => {
    if (!userId) throw new Error("Enter the demo to shop.");
    setCart(await repository.addToCart(userId, listing, optionId, undefined, agreedCents));
  }, [repository, userId]);

  const removeFromCart = useCallback(async (lineId: string) => {
    if (!userId) return;
    setCart((current) => current.filter((i) => i.id !== lineId));
    setCart(await repository.removeFromCart(userId, lineId));
  }, [repository, userId]);

  const checkout = useCallback(async (items: CartItem[], method: PaymentMethod) => {
    if (!userId) throw new Error("Enter the demo to shop.");
    const order = await repository.checkout(userId, items, method);
    setPurchases((current) => [...order.purchases, ...current]);
    const bought = new Set(items.map((i) => i.id));
    setCart((current) => current.filter((i) => !bought.has(i.id)));
    return order;
  }, [repository, userId]);

  const getOrder = useCallback((orderId: string): Order | undefined => {
    const lines = purchases.filter((p) => p.orderId === orderId);
    if (lines.length === 0) return undefined;
    const subtotalCents = lines.reduce((s, p) => s + p.listCents, 0);
    const totalCents = lines.reduce((s, p) => s + p.paidCents, 0);
    return { id: orderId, purchases: lines, subtotalCents, discountCents: subtotalCents - totalCents, totalCents, paymentMethod: lines[0].paymentMethod, createdAt: lines[0].purchasedAt };
  }, [purchases]);

  const claimFree = useCallback(async (listing: Listing) => {
    if (!userId) throw new Error("Enter the demo to download.");
    const purchase = await repository.claimFree(userId, listing);
    setPurchases((current) => [purchase, ...current]);
    return purchase;
  }, [repository, userId]);

  const publishListing = useCallback(async (draft: ListingDraft) => {
    if (!user) throw new Error("Enter the demo to post.");
    const listing = repository.buildListing(user, draft);
    setListings((current) => [listing, ...current]);
    try {
      await repository.publishListing(listing);
    } catch (cause) {
      setListings((current) => current.filter((l) => l.id !== listing.id));
      throw cause;
    }
    return listing;
  }, [repository, user]);

  return useMemo(() => ({
    shopReady, listings, cart, purchases, getListing, getShopProducer, listingsByProducer,
    addToCart, removeFromCart, checkout, getOrder, claimFree, publishListing,
  }), [addToCart, cart, checkout, claimFree, getListing, getOrder, getShopProducer, listings, listingsByProducer, publishListing, purchases, removeFromCart, shopReady]);
}
