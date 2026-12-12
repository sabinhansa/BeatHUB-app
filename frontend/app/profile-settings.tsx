import { Redirect } from "expo-router";
import React from "react";

import { ProfileManagementScreen } from "@/src/components/profile/ProfileManagementScreen";
import { LoadingState } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";

// Profile settings: photo, name, handle, bio, music links and how profiles work. Pushed over the
// tabs from Profile > Edit profile or the Settings sheet.
export default function ProfileSettings() {
  const { ready, user } = useApp();
  if (!ready) return <LoadingState label="Opening settings…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  return <ProfileManagementScreen />;
}
