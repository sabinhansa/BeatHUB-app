import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, StyleProp, StyleSheet, View, ViewStyle } from "react-native";

import { AppText } from "@/src/components/ui/AppText";
import { Button } from "@/src/components/ui/Button";
import { StaggerItem } from "@/src/components/ui/StaggerItem";
import { stagger } from "@/src/motion";
import { color, spacing } from "@/src/theme";

interface StateAction {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  testID?: string;
}

interface StateViewProps {
  title: string;
  message?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  action?: StateAction;
  secondaryAction?: StateAction;
  /** Fill the parent and centre the content (whole-screen states). */
  fill?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

function StateLayout({ title, message, icon, action, secondaryAction, fill = true, style, testID, tone }: StateViewProps & { tone: "empty" | "error" }) {
  const isError = tone === "error";
  return (
    <View
      style={[styles.wrap, fill && styles.fill, style]}
      testID={testID}
      accessibilityRole={isError ? "alert" : undefined}
      accessibilityLiveRegion={isError ? "polite" : "none"}
    >
      {/* Staged: glyph, then title, then the line, then the way forward, 45 ms apart. */}
      {icon ? (
        <StaggerItem index={0} step={stagger.detail}>
          <Ionicons name={icon} size={28} color={isError ? color.error : color.textSecondary} style={styles.icon} />
        </StaggerItem>
      ) : null}
      <StaggerItem index={1} step={stagger.detail}>
        <AppText variant="heading" align="center">{title}</AppText>
      </StaggerItem>
      {message ? (
        <StaggerItem index={2} step={stagger.detail} style={styles.message}>
          <AppText variant="caption" tone="secondary" align="center">{message}</AppText>
        </StaggerItem>
      ) : null}
      {action || secondaryAction ? (
        <StaggerItem index={3} step={stagger.detail} style={styles.actions}>
          {action ? <Button label={action.label} icon={action.icon} onPress={action.onPress} testID={action.testID} /> : null}
          {secondaryAction ? (
            <Button label={secondaryAction.label} icon={secondaryAction.icon} variant="ghost" onPress={secondaryAction.onPress} testID={secondaryAction.testID} />
          ) : null}
        </StaggerItem>
      ) : null}
    </View>
  );
}

/** Nothing here yet. Say why in one short line and, when possible, offer the way forward. */
export function EmptyState(props: StateViewProps) {
  return <StateLayout icon="albums-outline" {...props} tone="empty" testID={props.testID ?? "empty-state"} />;
}

/** Something failed. Pair the error colour with an icon and a message, and offer a retry or exit. */
export function ErrorState(props: StateViewProps) {
  return <StateLayout icon="alert-circle-outline" {...props} tone="error" testID={props.testID ?? "error-state"} />;
}

export function LoadingState({ label = "Loading…", fill = true, testID }: { label?: string; fill?: boolean; testID?: string }) {
  return (
    <View style={[styles.wrap, fill && styles.fill]} testID={testID ?? "loading-state"} accessible accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator size="small" color={color.textSecondary} />
      <AppText variant="meta" tone="secondary">{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl, paddingVertical: spacing.xl, gap: spacing.sm },
  fill: { flex: 1, backgroundColor: color.canvas },
  icon: { marginBottom: spacing.xs },
  message: { maxWidth: 300 },
  actions: { marginTop: spacing.sm, gap: spacing.xs, alignItems: "center" },
});
