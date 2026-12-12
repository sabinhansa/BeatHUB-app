import { useRouter } from "expo-router";
import React, { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";

import { AppText, Button } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useData } from "@/src/store/DataContext";
import { color, layout, spacing } from "@/src/theme";

/**
 * Covers the app while a live sign-out is pending or unconfirmed, so nothing protected can be
 * reached. A failed removal shows one line and a Retry that repeats the local sign-out. The usual
 * signed-out entry (Welcome) opens only after removal is confirmed. Live mode only.
 */
export function RetirementGate() {
  const router = useRouter();
  const { retirement, sandboxAuth } = useData();
  const previous = useRef(retirement);

  useEffect(() => {
    const before = previous.current;
    previous.current = retirement;
    if (before !== "idle" && retirement === "idle") router.replace(ROUTES.welcome);
  }, [retirement, router]);

  if (retirement === "idle") return null;
  const failed = retirement === "failed";
  return (
    <View
      style={styles.cover}
      accessibilityViewIsModal
      importantForAccessibility="yes"
      testID="retirement-gate"
    >
      <View style={styles.column}>
        <AppText
          variant="meta"
          tone={failed ? "error" : "secondary"}
          accessibilityRole={failed ? "alert" : undefined}
          accessibilityLiveRegion="polite"
          testID="retirement-message"
        >
          {failed ? "Couldn't sign out. Try again." : "Signing out…"}
        </AppText>
        {failed ? (
          <Button
            label="Retry"
            variant="link"
            size="sm"
            onPress={() => void sandboxAuth?.signOut().catch(() => undefined)}
            testID="retirement-retry"
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: color.canvas,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    elevation: 1000,
    paddingHorizontal: layout.gutter,
  },
  column: { alignItems: "center", gap: spacing.md },
});
