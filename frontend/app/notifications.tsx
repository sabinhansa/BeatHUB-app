import { Redirect } from "expo-router";
import React from "react";

import { NotificationsScreen } from "@/src/components/notifications/NotificationsScreen";
import { LoadingState } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

// Pushed over the tabs from the bell in Messages.
export default function Notifications() {
  const { ready, user } = useApp();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return <NotificationsScreen />;
}
