import { useLocalSearchParams } from "expo-router";
import React from "react";

import { ProfileScreen } from "@/src/components/profile/ProfileScreen";

// Your Profile tab: the one Profile screen everybody has. `?tab=saved` (or posts, shop, purchases) opens that tab.
export default function MyProfile() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return <ProfileScreen initialTab={tab} />;
}
