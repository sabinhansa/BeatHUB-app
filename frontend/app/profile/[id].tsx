import { Href, Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";

import { ProfileScreen } from "@/src/components/profile/ProfileScreen";
import { LoadingState } from "@/src/components/ui";
import { EntranceProvider } from "@/src/motion";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

/** By then the navigator has opened the page. */
const ARRIVED_MS = 300;

// Anyone's public Profile (lane U): the same Profile screen, read-only, with Follow and Message.
// Opened from creator names and avatars in the feed, details and the Shop. Your own id shows your
// Profile with a Back button.
export default function PublicProfile() {
  const router = useRouter();
  const { id, tab, arrived } = useLocalSearchParams<{ id: string; tab?: string; arrived?: string }>();
  // A swipe on the feed already brought this profile on screen, so it opens as it was: no transition
  // and no entrances. Leaving it slides back like any other page.
  const [still] = useState(!!arrived);
  useEffect(() => {
    if (!arrived) return undefined;
    const timer = setTimeout(() => router.setParams({ arrived: undefined }), ARRIVED_MS);
    return () => clearTimeout(timer);
  }, [arrived, router]);
  const { ready, user } = useApp();
  if (!ready) return <LoadingState label="Opening profile…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return (
    <EntranceProvider value={!still}>
      <ProfileScreen
        profileId={String(id)}
        initialTab={tab}
        onBack={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistFeed as Href))}
      />
    </EntranceProvider>
  );
}
