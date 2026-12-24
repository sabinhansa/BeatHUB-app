import { Href, Redirect, useRouter } from "expo-router";
import React from "react";

import { DecisionsScreen } from "@/src/components/safety/DecisionsScreen";
import { LoadingState } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";

// Live mode only: the fixture demo has no moderators.
export default function Decisions() {
  const router = useRouter();
  const { ready, user } = useApp();
  const { safetyRecords } = useData();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user || !safetyRecords) return <Redirect href={ROUTES.welcome} />;
  return <DecisionsScreen onBack={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistProfile as Href))} />;
}
