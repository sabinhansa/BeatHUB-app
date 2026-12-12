import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, View } from "react-native";

import { AppText, Button, Screen } from "@/src/components/ui";
import { homeFor } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { color, spacing } from "@/src/theme";

interface RouteRecoveryProps {
  title?: string;
  message?: string;
  /** The path that failed, shown small so testers can report it. */
  path?: string;
  testID?: string;
}

/**
 * Shown when a link has no matching screen or item: one short message that changes nothing, and
 * one Home action (Home, or Welcome when signed out). System Back still works.
 */
export function RouteRecovery({
  title = "Page not found",
  message,
  path,
  testID = "route-recovery",
}: RouteRecoveryProps) {
  const router = useRouter();
  const { user } = useApp();
  const home = homeFor(Boolean(user));
  return (
    <Screen testID={testID}>
      <View style={styles.body}>
        <Ionicons name="compass-outline" size={28} color={color.textSecondary} style={styles.icon} />
        <AppText variant="heading" align="center">{title}</AppText>
        {message ? <AppText variant="caption" tone="secondary" align="center" style={styles.message}>{message}</AppText> : null}
        {path ? (
          <AppText variant="meta" tone="muted" align="center" numberOfLines={1} selectable testID="route-recovery-path">
            {path}
          </AppText>
        ) : null}
        <Button label="Home" icon="home-outline" variant="link" onPress={() => router.replace(home)} testID="route-recovery-home" style={styles.action} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.xs },
  icon: { marginBottom: spacing.xs },
  message: { maxWidth: 280 },
  action: { marginTop: spacing.sm },
});
