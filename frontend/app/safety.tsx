import { Href, Redirect, useRouter } from "expo-router";
import React from "react";

import { SafetyScreen } from "@/src/components/safety/SafetyScreen";
import { LoadingState } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

export default function Safety() {
  const router = useRouter();
  const { ready, user } = useApp();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return <SafetyScreen onBack={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistProfile as Href))} />;
}
