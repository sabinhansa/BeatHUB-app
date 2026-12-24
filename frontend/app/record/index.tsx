import { Href, Redirect, useRouter } from "expo-router";
import React from "react";

import { PickBeatScreen } from "@/src/components/record/PickBeatScreen";
import { LoadingState } from "@/src/components/ui";
import { recordRoute, roleHome, ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

// Create > Record a demo starts here: pick the beat, then record over it.
export default function PickBeat() {
  const router = useRouter();
  const { ready, user, role } = useApp();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return (
    <PickBeatScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace(roleHome(role)))}
      onPick={(beatId) => router.replace(recordRoute(beatId) as Href)}
    />
  );
}
