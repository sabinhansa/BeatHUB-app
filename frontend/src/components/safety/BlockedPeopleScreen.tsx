import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button, EmptyState, ErrorState, Header, LoadingState, Screen } from "@/src/components/ui";
import type { BlockedPerson } from "@/src/contracts/safety";
import { useData } from "@/src/store/DataContext";
import { layout, spacing } from "@/src/theme";

/** Everyone the viewer blocked, with a way back. */
export function BlockedPeopleScreen({ onBack }: { onBack: () => void }) {
  const { blockedPeople, refreshBlocked, setBlocked } = useData();
  const { showToast } = useToast();
  const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");

  const load = useCallback(() => {
    setStatus("loading");
    refreshBlocked().then(() => setStatus("ready"), () => setStatus("error"));
  }, [refreshBlocked]);
  useEffect(load, [load]);

  const unblock = (person: BlockedPerson) => {
    setBlocked(person, false).then(
      () => showToast(`You unblocked @${person.handle}.`, "success"),
      () => showToast(`Couldn't unblock @${person.handle}. Try again.`, "error"),
    );
  };

  return (
    <Screen padded={false} testID="blocked-people">
      <Header title="Blocked people" onBack={onBack} />
      {blockedPeople.length > 0 ? (
        <ScrollView contentContainerStyle={styles.list}>
          {blockedPeople.map((person) => (
            <View key={person.id} style={styles.row} testID={`blocked-${person.id}`}>
              <View style={styles.text}>
                <AppText variant="bodyStrong" numberOfLines={1}>{person.displayName}</AppText>
                <AppText variant="meta" tone="secondary" numberOfLines={1}>{`@${person.handle}`}</AppText>
              </View>
              <Button label="Unblock" variant="secondary" size="sm" onPress={() => unblock(person)} accessibilityHint={`Unblocks ${person.displayName}`} testID={`unblock-${person.id}`} />
            </View>
          ))}
        </ScrollView>
      ) : status === "loading" ? (
        <LoadingState label="Loading…" />
      ) : status === "error" ? (
        <ErrorState title="Couldn't load your list" message="Check your connection and try again." action={{ label: "Try again", icon: "refresh", onPress: load, testID: "blocked-retry" }} />
      ) : (
        <EmptyState icon="ban-outline" title="Nobody is blocked" message="Block someone from the menu on their profile. You won't see each other's posts, comments or messages." testID="blocked-empty" />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingVertical: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingHorizontal: layout.gutter },
  text: { flex: 1, minWidth: 0 },
});
