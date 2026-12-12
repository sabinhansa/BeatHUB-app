import { Stack } from "expo-router";
import React from "react";

import { color } from "@/src/theme";

/** Shop stack (lane D): home, listing, post, checkout, confirmation, purchases and storefronts. */
export default function ShopLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.canvas }, animation: "slide_from_right" }} />;
}
