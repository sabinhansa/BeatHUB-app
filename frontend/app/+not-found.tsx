import { Href, Redirect, useGlobalSearchParams, usePathname } from "expo-router";
import React from "react";

import { RouteRecovery } from "@/src/components/navigation/RouteRecovery";
import { LoadingState } from "@/src/components/ui";
import { resolveLegacyRoute } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

// Route recovery. Retired paths (Login, Role Select, Onboarding, Dashboard, Submit and the old
// unprefixed tab paths) redirect to their replacement with deep-link params kept. Anything else
// gets a clear explanation and "Return home".
export default function NotFound() {
  const pathname = usePathname();
  const params = useGlobalSearchParams<Record<string, string | string[]>>();
  const { ready, user, role } = useApp();
  if (!ready) return <LoadingState label="Finding that page…" />;
  const target = resolveLegacyRoute(pathname, params, user ? role : null);
  if (target) return <Redirect href={target as Href} />;
  return <RouteRecovery path={pathname} />;
}
