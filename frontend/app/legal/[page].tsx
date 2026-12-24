import { Href, useLocalSearchParams, useRouter } from "expo-router";
import React from "react";

import { RouteRecovery } from "@/src/components/navigation/RouteRecovery";
import { LegalScreen } from "@/src/components/safety/LegalScreen";
import { LEGAL_PAGES, LegalPageName } from "@/src/legal/content";
import { homeFor } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

// Open to everyone: people read the terms before they have an account.
export default function Legal() {
  const router = useRouter();
  const { user } = useApp();
  const { page } = useLocalSearchParams<{ page: string }>();
  if (!Object.hasOwn(LEGAL_PAGES, page)) return <RouteRecovery title="Page not found" message="It may have moved." testID="legal-not-found" />;
  return <LegalScreen page={page as LegalPageName} onBack={() => (router.canGoBack() ? router.back() : router.replace(homeFor(Boolean(user)) as Href))} />;
}
