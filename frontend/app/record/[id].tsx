import { Href, Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React from "react";

import { RecordScreen } from "@/src/components/record/RecordScreen";
import { LoadingState } from "@/src/components/ui";
import { demoRoute, newVideoRoute, roleHome, ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

// Record on this beat (issue 34). Keeping the take opens it as a draft in Demo detail.
export default function Record() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, user, role } = useApp();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return (
    <RecordScreen
      id={String(id)}
      onBack={() => (router.canGoBack() ? router.back() : router.replace(roleHome(role)))}
      onKept={(demoId) => router.replace(demoRoute(demoId) as Href)}
      onVideo={(beatId) => router.replace(newVideoRoute(beatId) as Href)}
    />
  );
}
