import React, { useEffect, useState } from "react";
import { Linking, StyleSheet, Switch, Text, View } from "react-native";

import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button, ErrorState, LoadingState, ModalSheet } from "@/src/components/ui";
import type { NotificationPreferences } from "@/src/contracts/messages";
import { usePushStatus } from "@/src/notifications/push";
import type { NotificationsState } from "@/src/store/useNotificationsState";
import { color, layout, spacing, textStyles } from "@/src/theme";

const ROWS: { key: keyof NotificationPreferences; label: string; hint: string }[] = [
  { key: "messages", label: "Messages", hint: "New messages from anyone" },
  { key: "offers", label: "Offers and requests", hint: "License offers, service requests and answers" },
  { key: "activity", label: "Activity", hint: "Likes, comments, follows and demos" },
  { key: "sales", label: "Sales and purchases", hint: "Orders, refunds and deliveries" },
];

/** Which notifications also reach the phone's lock screen. The list in the app always shows everything. */
export function NotificationSettingsSheet({ visible, onClose, preferences }: { visible: boolean; onClose: () => void; preferences: NonNullable<NotificationsState["preferences"]> }) {
  const { showToast } = useToast();
  const push = usePushStatus();
  const [values, setValues] = useState<NotificationPreferences | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!visible) return;
    let current = true;
    setFailed(false);
    preferences.load().then((next) => { if (current) setValues(next); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [attempt, preferences, visible]);

  const change = (key: keyof NotificationPreferences, on: boolean) => {
    if (!values) return;
    const next = { ...values, [key]: on };
    setValues(next);
    preferences.save(next).catch(() => {
      setValues((now) => (now ? { ...now, [key]: !on } : now));
      showToast("Couldn't save that. Try again.", "error");
    });
  };

  return (
    <ModalSheet visible={visible} onRequestClose={onClose} label="Notification settings" testID="notification-settings">
      <AppText variant="heading" style={styles.title}>Notify me about</AppText>
      {push === "denied" ? (
        <View style={styles.off}>
          <Text style={styles.hint}>Notifications are off for BeatHUB in your phone&apos;s settings.</Text>
          <Button label="Open settings" variant="secondary" size="sm" onPress={() => void Linking.openSettings()} testID="notify-open-settings" />
        </View>
      ) : null}
      {failed ? (
        <ErrorState fill={false} title="Couldn't load your settings" action={{ label: "Try again", onPress: () => setAttempt((n) => n + 1) }} />
      ) : !values ? (
        <LoadingState fill={false} label="Loading settings…" />
      ) : ROWS.map(({ key, label, hint }) => (
        <View key={key} style={styles.row}>
          <View style={styles.text}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.hint}>{hint}</Text>
          </View>
          <Switch
            value={values[key]}
            onValueChange={(on) => change(key, on)}
            trackColor={{ true: color.primary, false: color.outline }}
            accessibilityLabel={label}
            accessibilityHint={hint}
            testID={`notify-${key}`}
          />
        </View>
      ))}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  title: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  off: { gap: spacing.sm, alignItems: "flex-start", paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 60, paddingHorizontal: layout.gutter },
  text: { flex: 1 },
  label: { ...textStyles.row, color: color.text },
  hint: { ...textStyles.meta, color: color.textSecondary },
});
