import { Stack } from "expo-router";
import React from "react";

import { DEEPER, TASK } from "@/src/navigation/transitions";
import { color } from "@/src/theme";

/** Shop stack (lane D): home, listing, post, checkout, confirmation, purchases and storefronts. */
export default function ShopLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.canvas }, ...DEEPER }}>
      {/* First, because the first screen named here is the one the tab opens on. */}
      <Stack.Screen name="index" />
      <Stack.Screen name="new" options={TASK} />
    </Stack>
  );
}
