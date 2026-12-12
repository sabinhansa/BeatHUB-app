import { Redirect } from "expo-router";
import React from "react";
import { View } from "react-native";

import { WelcomeScreen } from "@/src/components/welcome/WelcomeScreen";
import { launchDestination } from "@/src/launch/launchDecision";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { color } from "@/src/theme";

// Entry route. A restored session opens Home; otherwise Welcome. On a cold
// start the launch overlay (app/_layout.tsx) covers this until the destination is ready.
export default function Index() {
  const { ready, user, role } = useApp();
  const { sandboxAuth, sandboxSession, profilePending } = useData();
  if (!ready) return <View style={{ flex: 1, backgroundColor: color.canvas }} />;
  if (sandboxAuth) {
    // Live mode: the stored sandbox session decides. Wait for it, then route by what it resolved to.
    if (sandboxSession === null) return <View style={{ flex: 1, backgroundColor: color.canvas }} />;
    if (sandboxSession.status === "signed_in") {
      // The session bridge signs the app in on the next render; until then keep the canvas.
      if (!user || !role) return <View style={{ flex: 1, backgroundColor: color.canvas }} />;
      return <Redirect href={launchDestination({ user, role }) as typeof ROUTES.artistFeed} />;
    }
    if (profilePending) return <Redirect href={ROUTES.createProfile} />;
    // A session that could not be restored goes back to sign-in with its mapped message.
    if (sandboxSession.status === "denied") return <Redirect href={ROUTES.signIn} />;
    return <WelcomeScreen />;
  }
  const destination = launchDestination({ user, role });
  if (destination !== ROUTES.welcome) return <Redirect href={destination as typeof ROUTES.artistFeed} />;
  return <WelcomeScreen />;
}
