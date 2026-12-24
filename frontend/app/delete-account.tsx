import { Redirect } from "expo-router";
import React from "react";

import { DeleteAccountScreen } from "@/src/components/account/DeleteAccountScreen";
import { LoadingState } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";

// Live mode only: the fixture demo has no account to manage.
export default function DeleteAccount() {
  const { ready, user } = useApp();
  const { sandboxAuth } = useData();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user || !sandboxAuth) return <Redirect href={ROUTES.welcome} />;
  return <DeleteAccountScreen />;
}
