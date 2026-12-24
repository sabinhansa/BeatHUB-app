import { Href, Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React from "react";

import { BeatDetailScreen } from "@/src/components/beat/BeatDetailScreen";
import { LoadingState } from "@/src/components/ui";
import { shopListingPath } from "@/src/feed/routes";
import { demoRoute, profileRoute, recordRoute, roleHome, ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

// Post details (hub > Open details) are Beat detail: a demo post shows its source beat.
export default function PostDetails() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, user, role } = useApp();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return (
    <BeatDetailScreen
      id={String(id)}
      onOpenProfile={(profileId) => router.push(profileRoute(profileId) as Href)}
      onBack={() => (router.canGoBack() ? router.back() : router.replace(roleHome(role)))}
      onRecord={(beatId) => router.push(recordRoute(beatId) as Href)}
      onOpenDemo={(demoId) => router.push(demoRoute(demoId) as Href)}
      onLicense={(beatId) => router.push(shopListingPath(beatId) as Href)}
    />
  );
}

