import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { getFocusedRouteNameFromRoute } from "@react-navigation/native";
import { Redirect, Tabs } from "expo-router";
import React, { memo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { CreateButton } from "@/src/components/navigation/CreateButton";
import { PageCoverProvider } from "@/src/components/navigation/PageCover";
import { ARTIST_CENTER_AFTER, ARTIST_TABS, NightVoltTabBar } from "@/src/components/navigation/TabBar";
import { ProfileScreen } from "@/src/components/profile/ProfileScreen";
import { RepositoryError } from "@/src/components/RepositoryError";
import { LoadingState } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { tabSlide } from "@/src/navigation/transitions";
import { useDeepLinkRestore } from "@/src/navigation/useDeepLinkRestore";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { color } from "@/src/theme";

const ARTIST_ROOTS = ["/artist", ROUTES.artistFeed] as const;

// The one app shell. Everybody has the same kind of profile, so every signed-in user lands here
// whatever role an older session stored (the route group keeps its historical name).
export default function ArtistLayout() {
  const { ready, user } = useApp();
  const { ready: dataReady, error, refresh } = useData();
  const allowed = ready && !!user && !error;
  // A cold load of /artist/shop or /artist/profile lands there, not on Home (lane E).
  useDeepLinkRestore(allowed, ARTIST_ROOTS);
  if (!ready) return <LoadingState label="Opening BeatHUB…" />;
  if (!user) return <Redirect href={ROUTES.welcome} />;
  if (error) return <RepositoryError message={error} onRetry={refresh} />;
  // The tabs stay mounted while the library loads, so the requested tab survives; loading sits on top.
  return (
    <View style={styles.fill}>
      <PageCoverProvider renderPage={(id) => <ProfileScreen profileId={id} />}>
        <ArtistTabs />
      </PageCoverProvider>
      {!dataReady ? (
        <View style={StyleSheet.absoluteFill}>
          <LoadingState label="Loading your library…" />
        </View>
      ) : null}
    </View>
  );
}

/** Messages (lane M): unread count on the tab, and no tab bar inside a conversation. */
function ArtistTabBar(props: BottomTabBarProps) {
  const { unreadCount } = useData();
  if (inConversation(props.state)) return null;
  return <NightVoltTabBar {...props} badges={{ messages: unreadCount }} specs={ARTIST_TABS} center={<CreateButton />} centerAfter={ARTIST_CENTER_AFTER} />;
}

// Memoised and free of app data on purpose: if the navigator renders again while two tabs slide, the
// one that is leaving jumps out of view.
const ArtistTabs = memo(function ArtistTabs() {
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.canvas }, ...tabSlide(width, reduceMotion) }}
      tabBar={(props) => <ArtistTabBar {...props} />}
    >
      {ARTIST_TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title }} />
      ))}
      {/* Shop stack (lane D). Hidden from the bar until a Shop tab spec exists. */}
      {ARTIST_TABS.some((tab) => tab.name === "shop") ? null : <Tabs.Screen name="shop" options={{ href: null }} />}
    </Tabs>
  );
});

/** True when the Messages stack shows anything but its inbox (a conversation or the share picker). */
function inConversation(state: { index: number; routes: { name: string; state?: unknown; params?: unknown }[] }): boolean {
  const route = state.routes[state.index];
  if (route?.name !== "messages") return false;
  const nested = getFocusedRouteNameFromRoute(route as Parameters<typeof getFocusedRouteNameFromRoute>[0]);
  return !!nested && nested !== "index";
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: color.canvas } });
