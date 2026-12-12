import { Href, Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React from "react";

import { DemoDetailScreen } from "@/src/components/demo/DemoDetailScreen";
import { LoadingState } from "@/src/components/ui";
import { shopListingPath } from "@/src/feed/routes";
import { beatRoute, profileRoute, recordRoute, roleHome, ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

// Demo detail: play the take, open its beat, License it or record on it; your own demos edit notes.
export default function DemoDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, user, role } = useApp();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return (
    <DemoDetailScreen
      id={String(id)}
      onOpenProfile={(profileId) => router.push(profileRoute(profileId) as Href)}
      onBack={() => (router.canGoBack() ? router.back() : router.replace(roleHome(role)))}
      onOpenBeat={(beatId) => router.push(beatRoute(beatId) as Href)}
      onLicense={(beatId) => router.push(shopListingPath(beatId) as Href)}
      onRecord={(beatId) => router.push(recordRoute(beatId) as Href)}
    />
  );
}
