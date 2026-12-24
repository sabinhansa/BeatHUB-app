import { Href, Redirect, useRouter } from "expo-router";
import React from "react";

import { SearchScreen } from "@/src/components/search/SearchScreen";
import { LoadingState } from "@/src/components/ui";
import { postRoute, profileRoute, roleHome, ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

// Opened from the magnifier on the feed: search posts and people, or browse what is trending.
export default function Search() {
  const router = useRouter();
  const { ready, user, role } = useApp();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return (
    <SearchScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace(roleHome(role)))}
      onOpenPost={(id) => router.push(postRoute(id) as Href)}
      onOpenProfile={(id) => router.push(profileRoute(id) as Href)}
    />
  );
}
