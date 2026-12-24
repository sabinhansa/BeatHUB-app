import { Redirect } from "expo-router";
import React from "react";

import { PayoutsScreen } from "@/src/components/account/PayoutsScreen";
import { LoadingState } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";

// Live mode only: the fixture demo sells nothing. Stripe returns here after payout setup.
export default function Payouts() {
  const { ready, user } = useApp();
  const { commerce } = useData();
  if (!ready) return <LoadingState label="Opening…" />;
  if (!user || !commerce) return <Redirect href={ROUTES.welcome} />;
  return <PayoutsScreen />;
}
