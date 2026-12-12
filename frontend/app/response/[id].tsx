import { Href, Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React from "react";
import { StyleSheet, View } from "react-native";

import { RouteRecovery } from "@/src/components/navigation/RouteRecovery";
import { BeatThumb, lookForBeat } from "@/src/components/producer/BeatThumb";
import { DemoPlayer } from "@/src/components/producer/DemoPlayer";
import { AppText, Header, LoadingState, Screen } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { layout, spacing } from "@/src/theme";

/** One response on one of your beats: the artwork, who and what, and a local Play demo. */
export default function ProducerResponse() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { ready: sessionReady, user } = useApp();
  const { ready, beats, responses } = useData();

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistProfile as Href));
  if (sessionReady && !user) return <Redirect href={ROUTES.welcome} />;
  if (!ready || !sessionReady) return <LoadingState label="Loading response…" />;

  const response = responses.find((item) => item.id === id);
  const beat = response ? beats.find((item) => item.id === response.beatId && item.producerId === user?.id) : undefined;
  if (!response || !beat) {
    return <RouteRecovery title="Response not found" message="It may have been removed." testID="response-not-found" />;
  }

  return (
    <Screen padded={false} scroll testID="producer-response">
      <Header title="Response" onBack={back} />
      <View style={styles.body}>
        <BeatThumb look={lookForBeat(beat.id, beat.coverUrl)} style={styles.art} />
        <View style={styles.text}>
          <AppText variant="heading" numberOfLines={1}>{response.artistName} <AppText variant="meta" tone="secondary">{response.handle}</AppText></AppText>
          <AppText variant="caption" tone="secondary" numberOfLines={1}>on {beat.title}</AppText>
          <AppText variant="body">{response.caption}</AppText>
          <AppText variant="meta" tone="muted">{response.likes} likes</AppText>
        </View>
        <DemoPlayer id={response.id} duration={response.duration} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: layout.gutter, gap: spacing.lg, paddingBottom: spacing.lg },
  art: { aspectRatio: 1.6 },
  text: { gap: spacing.xs },
});
