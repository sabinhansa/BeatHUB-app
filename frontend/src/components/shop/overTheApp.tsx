import { Redirect } from "expo-router";
import React from "react";

import { RepositoryError } from "@/src/components/RepositoryError";
import { LoadingState } from "@/src/components/ui";
import { EntranceProvider } from "@/src/motion";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";

/**
 * A Shop screen opened from somewhere else: a post, a chat, a profile. It sits on top of the whole app
 * (app/shop), so going back returns to where it was opened and the Shop tab stays as it was left.
 * The Shop tab's own copy is guarded by the tab layout. This one guards itself.
 */
export function overTheApp(Screen: React.ComponentType) {
  return function OverTheApp() {
    const { ready, user } = useApp();
    const { ready: dataReady, error, refresh } = useData();
    if (!ready) return <LoadingState label="Opening BeatHUB…" />;
    if (!user) return <Redirect href={ROUTES.welcome} />;
    if (error) return <RepositoryError message={error} onRetry={refresh} />;
    if (!dataReady) return <LoadingState label="Loading your library…" />;
    return <EntranceProvider value={false}><Screen /></EntranceProvider>;
  };
}
