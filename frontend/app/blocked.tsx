import { Href, Redirect, useRouter } from "expo-router";
import React from "react";

import { BlockedPeopleScreen } from "@/src/components/safety/BlockedPeopleScreen";
import { LoadingState } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

export default function BlockedPeople() {
  const router = useRouter();
  const { ready, user } = useApp();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return <BlockedPeopleScreen onBack={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistProfile as Href))} />;
}
