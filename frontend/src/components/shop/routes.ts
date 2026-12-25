// Shop routes (lane D). Screens navigate with these helpers, never string literals.
// The Shop tab has its own stack, under /artist/shop. The same screens also exist under /shop, on top of
// the whole app, for a listing or a purchase opened from a post, a chat or a profile. Going back then
// returns there, and the Shop tab stays as it was left. Old /producer/shop links redirect to the tab
// (see LEGACY_PREFIXES in src/navigation/routes.ts).
import type { Href } from "expo-router";
import { createContext, createElement, useContext } from "react";

export type ShopBase = "/artist/shop" | "/shop";

export function shopRoutes(base: ShopBase) {
  return {
    /** The Shop's front page is only in the tab. Reach it with `router.dismissTo`, which closes what is on top. */
    home: "/artist/shop" as Href,
    post: `${base}/new` as Href,
    checkout: `${base}/checkout` as Href,
    purchases: `${base}/purchases` as Href,
    checkoutWith: (params: { listingId: string; optionId: string }) => ({ pathname: `${base}/checkout`, params }) as unknown as Href,
    listing: (id: string) => ({ pathname: `${base}/listing/[id]`, params: { id } }) as unknown as Href,
    store: (producerId: string) => ({ pathname: `${base}/store/[producerId]`, params: { producerId } }) as unknown as Href,
    order: (orderId: string, payment?: "opened") => ({ pathname: `${base}/order/[orderId]`, params: payment ? { orderId, payment } : { orderId } }) as unknown as Href,
    purchase: (id: string) => ({ pathname: `${base}/purchases/[id]`, params: { id } }) as unknown as Href,
  };
}

export type ShopRoutes = ReturnType<typeof shopRoutes>;

const inTab = shopRoutes("/artist/shop");

/** For opening the Shop's screens from outside it. */
export const SHOP_ROUTES = shopRoutes("/shop");

const Routes = createContext<ShopRoutes>(SHOP_ROUTES);

/** Wraps the Shop tab, so its screens open the next one inside the tab. */
export function shopTabRoutes(children: React.ReactNode) {
  return createElement(Routes.Provider, { value: inTab }, children);
}

/** Inside the Shop tab, the tab's own routes. Everywhere else, the ones on top of the app. */
export const useShopRoutes = () => useContext(Routes);
