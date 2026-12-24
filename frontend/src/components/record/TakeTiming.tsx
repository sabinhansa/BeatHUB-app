import React from "react";
import { StyleSheet, View } from "react-native";

import { AppText, IconButton } from "@/src/components/ui";
import { numericStyle, spacing } from "@/src/theme";

const STEP_MS = 20;
const LIMIT_MS = 400;

/** "On the beat", or how far the voice was moved. */
export function timingLabel(value: number): string {
  if (value === 0) return "On the beat";
  return `${Math.abs(value)} ms ${value > 0 ? "earlier" : "later"}`;
}

/**
 * Moves the voice against the beat. Wireless headphones play the beat late, by an amount the phone
 * does not report, so the singer sets it by ear. Positive moves the voice earlier.
 */
export function TakeTiming({ value, onChange, disabled }: { value: number; onChange: (next: number) => void; disabled?: boolean }) {
  return (
    <View style={styles.row} testID="record-timing">
      <AppText variant="caption" tone="secondary" style={styles.label}>Voice timing</AppText>
      <IconButton icon="remove" size={20} label="Move the voice earlier" disabled={disabled || value >= LIMIT_MS} onPress={() => onChange(value + STEP_MS)} testID="record-timing-earlier" />
      <AppText variant="caption" align="center" style={[numericStyle, styles.value]} accessibilityLiveRegion="polite" testID="record-timing-value">{timingLabel(value)}</AppText>
      <IconButton icon="add" size={20} label="Move the voice later" disabled={disabled || value <= -LIMIT_MS} onPress={() => onChange(value - STEP_MS)} testID="record-timing-later" />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  label: { flex: 1 },
  value: { minWidth: 104 },
});
