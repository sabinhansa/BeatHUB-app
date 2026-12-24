import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/src/components/ui";
import { askForPush, usePushStatus } from "@/src/notifications/push";
import { useData } from "@/src/store/DataContext";
import { color, radius, spacing, textStyles } from "@/src/theme";

/** Offers push before the system asks, because iOS shows its question only once. Hidden once answered. */
export function PushPrompt() {
  const status = usePushStatus();
  const { registerPush } = useData().notifications;
  const [asking, setAsking] = useState(false);
  if (status !== "undetermined" || !registerPush) return null;
  const ask = () => {
    setAsking(true);
    askForPush().catch(() => undefined).finally(() => setAsking(false));
  };
  return (
    <View style={styles.card} testID="push-prompt">
      <Ionicons name="notifications-outline" size={22} color={color.primary} />
      <Text style={styles.text}>Get notified about new messages and offers.</Text>
      <Button label="Turn on" size="sm" onPress={ask} disabled={asking} testID="push-prompt-on" />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginVertical: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  text: { ...textStyles.body, color: color.text, flex: 1 },
});
