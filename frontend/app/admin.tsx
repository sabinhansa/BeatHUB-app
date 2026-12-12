import { Redirect, useRouter } from "expo-router";
import React, { useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText, Button, EmptyState, ErrorState, Header, LoadingState, Screen } from "@/src/components/ui";
import { betaReviewEnabled } from "@/src/config/betaReview";
import { homeFor, ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { layout, spacing } from "@/src/theme";

/**
 * Beta Review: a tester-flagged local queue. Signed-in demo users, and only while
 * EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW is on. One pending item at a time: Approve, Decline or Next.
 */
export default function BetaReview() {
  const router = useRouter();
  const { ready: sessionReady, user } = useApp();
  const { ready, error, refresh, submissions, reviewSubmission } = useData();
  const [cursor, setCursor] = useState(0);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistProfile));

  if (!sessionReady) return <LoadingState label="Opening…" />;
  if (!user || !betaReviewEnabled()) return <Redirect href={homeFor(Boolean(user))} />;
  if (error) {
    return (
      <Screen padded={false} testID="beta-review">
        <Header title="Beta Review" onBack={back} />
        <ErrorState title="Couldn't load the queue" action={{ label: "Try again", onPress: refresh, icon: "refresh" }} testID="beta-error" />
      </Screen>
    );
  }
  if (!ready) return <LoadingState label="Loading the queue…" />;

  const pending = submissions.filter((item) => item.status === "pending");
  const index = pending.length ? cursor % pending.length : 0;
  const current = pending[index];

  const decide = async (status: "approved" | "rejected") => {
    if (!current || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await reviewSubmission(current.id, status);
      setOutcome(`${status === "approved" ? "Approved" : "Declined"} “${current.title}”.`);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen padded={false} testID="beta-review">
      <Header title="Beta Review" onBack={back} />
      <View style={styles.body}>
        {outcome ? (
          <AppText variant="caption" tone="secondary" accessibilityLiveRegion="polite" testID="beta-outcome">{outcome}</AppText>
        ) : null}
        {failed ? (
          <AppText variant="caption" tone="error" accessibilityRole="alert" testID="beta-save-error">Could not save that decision. Try again.</AppText>
        ) : null}
        {current ? (
          <View style={styles.item} testID="beta-item">
            <AppText variant="meta" tone="secondary">{index + 1} of {pending.length} pending</AppText>
            <AppText variant="heading" numberOfLines={2}>{current.title}</AppText>
            <AppText variant="caption" tone="secondary">{current.producer} · {current.genre} · {current.bpm} BPM · {current.key}</AppText>
            <View style={styles.actions}>
              <Button label="Approve" icon="checkmark" loading={busy} onPress={() => void decide("approved")} testID="beta-approve" />
              <Button label="Decline" icon="close" variant="secondary" disabled={busy} onPress={() => void decide("rejected")} testID="beta-decline" />
              {pending.length > 1 ? <Button label="Next" variant="ghost" icon="arrow-forward" iconAfter onPress={() => setCursor(index + 1)} testID="beta-next" /> : null}
            </View>
          </View>
        ) : (
          <EmptyState fill={false} title="Queue is clear" message="Nothing is waiting for review." action={{ label: "Back to Profile", icon: "arrow-back", onPress: back, testID: "beta-empty-back" }} testID="beta-empty" />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: layout.gutter, gap: spacing.md },
  item: { gap: spacing.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm },
});
