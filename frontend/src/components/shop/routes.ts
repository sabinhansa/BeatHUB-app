// Shop routes (lane D). Screens navigate with these helpers, never string literals.
// There is one Shop stack, under /artist/shop (a tab in the one app shell). Old /producer/shop links
// redirect there (see LEGACY_PREFIXES in src/navigation/routes.ts).
import type { Href } from "expo-router";
import { useMemo } from "react";


export type ShopBase = "/artist/shop" | "/producer/shop";

export function shopRoutes(base: ShopBase) {
  return {
    home: base as Href,
    post: `${base}/new` as Href,
    checkout: `${base}/checkout` as Href,
    purchases: `${base}/purchases` as Href,
    checkoutWith: (params: { listingId: string; optionId: string }) => ({ pathname: `${base}/checkout`, params }) as unknown as Href,
    listing: (id: string) => ({ pathname: `${base}/listing/[id]`, params: { id } }) as unknown as Href,
    store: (producerId: string) => ({ pathname: `${base}/store/[producerId]`, params: { producerId } }) as unknown as Href,
    order: (orderId: string, payment?: "opened") => ({ pathname: `${base}/order/[orderId]`, params: payment ? { orderId, payment } : { orderId } }) as unknown as Href,
    purchase: (id: string, from?: "profile") => ({ pathname: `${base}/purchases/[id]`, params: from ? { id, from } : { id } }) as unknown as Href,
  };
}

export type ShopRoutes = ReturnType<typeof shopRoutes>;

/** Shop routes for the one Shop stack. A hook so screens can keep calling it the same way. */
export function useShopRoutes(): ShopRoutes {
  return useMemo(() => shopRoutes("/artist/shop"), []);
}

const artist = shopRoutes("/artist/shop");

export const SHOP_ROUTES = {
  home: artist.home,
  post: artist.post,
  checkout: artist.checkout,
  purchases: artist.purchases,
};

export const listingRoute = artist.listing;
export const storeRoute = artist.store;
export const orderRoute = artist.order;
export const purchaseRoute = (id: string) => artist.purchase(id);
