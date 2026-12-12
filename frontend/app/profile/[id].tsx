import { Href, Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React from "react";

import { ProfileScreen } from "@/src/components/profile/ProfileScreen";
import { LoadingState } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

// Anyone's public Profile (lane U): the same Profile screen, read-only, with Follow and Message.
// Opened from creator names and avatars in the feed, details and the Shop. Your own id shows your
// Profile with a Back button.
export default function PublicProfile() {
  const router = useRouter();
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const { ready, user } = useApp();
  if (!ready) return <LoadingState label="Opening profile…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return (
    <ProfileScreen
      profileId={String(id)}
      initialTab={tab}
      onBack={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistFeed as Href))}
    />
  );
}
