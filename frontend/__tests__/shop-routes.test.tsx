import { render } from "@testing-library/react-native";
import React from "react";

import { shopListingPath } from "@/src/feed/routes";
import { SHOP_ROUTES, shopTabRoutes, useShopRoutes, type ShopRoutes } from "@/src/components/shop/routes";

let seen: ShopRoutes;
function Probe() {
  seen = useShopRoutes();
  return null;
}

test("a listing opened from outside the Shop goes on top of the app, never into the Shop tab", () => {
  render(<Probe />);
  expect(seen.listing("a")).toEqual({ pathname: "/shop/listing/[id]", params: { id: "a" } });
  expect(SHOP_ROUTES.listing("a")).toEqual(seen.listing("a"));
  expect(shopListingPath("a")).toBe("/shop/listing/a");
});

test("inside the Shop tab the next screen stays in the tab, and both lead back to one front page", () => {
  render(shopTabRoutes(<Probe />));
  expect(seen.listing("a")).toEqual({ pathname: "/artist/shop/listing/[id]", params: { id: "a" } });
  expect(seen.home).toBe("/artist/shop");
  expect(SHOP_ROUTES.home).toBe("/artist/shop");
});
