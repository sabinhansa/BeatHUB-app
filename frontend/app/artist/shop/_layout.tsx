import { Stack } from "expo-router";
import React from "react";

import { EntranceProvider } from "@/src/motion";
import { shopTabRoutes } from "@/src/components/shop/routes";
import { DEEPER, TASK } from "@/src/navigation/transitions";
import { color } from "@/src/theme";

/** Shop stack (lane D): home, listing, post, checkout, confirmation, purchases and storefronts. */
export default function ShopLayout() {
  return shopTabRoutes(
    <Stack
      // Listings arrive complete, by sliding in.
      screenLayout={({ children }) => <EntranceProvider value={false}>{children}</EntranceProvider>}
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.canvas }, ...DEEPER }}
    >
      {/* First, because the first screen named here is the one the tab opens on. */}
      <Stack.Screen name="index" />
      <Stack.Screen name="new" options={TASK} />
    </Stack>,
  );
}
