import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, View } from "react-native";

import { EmptyState, ErrorState, Header, LoadingState } from "@/src/components/ui";
import { roleHome } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { color } from "@/src/theme";

interface DetailStateProps {
  kind: "loading" | "missing" | "error";
  /** Used for copy and test ids: "beat", "record" or "demo". */
  noun: "beat" | "record" | "demo";
  onBack: () => void;
  onRetry?: () => void;
}

/**
 * The whole-screen states shared by Beat, Record and Demo detail: a slim header with Back, then a
 * spinner, a not-found message with Home, or an error with Try again. No path is a dead end.
 */
export function DetailState({ kind, noun, onBack, onRetry }: DetailStateProps) {
  const router = useRouter();
  const { role } = useApp();
  const what = noun === "demo" ? "Demo" : "Beat";
  return (
    <View style={styles.root} testID={`${noun}-${kind}-screen`}>
      <Header inset onBack={onBack} />
      {kind === "loading" ? <LoadingState label="Opening…" /> : null}
      {kind === "missing" ? (
        <EmptyState
          icon="compass-outline"
          title={`${what} not found`}
          action={{ label: "Home", icon: "home-outline", onPress: () => router.replace(roleHome(role)), testID: `${noun}-not-found-home` }}
          testID={`${noun}-not-found`}
        />
      ) : null}
      {kind === "error" ? (
        <ErrorState
          title="Couldn't load this"
          message="Check your connection and try again."
          action={{ label: "Try again", icon: "refresh", onPress: onRetry ?? onBack, testID: `${noun}-retry` }}
          secondaryAction={{ label: "Go back", onPress: onBack, testID: `${noun}-error-back` }}
          testID={`${noun}-error`}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: color.canvas } });
