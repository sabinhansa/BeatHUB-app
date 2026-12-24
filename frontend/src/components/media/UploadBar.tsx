import React from "react";
import { StyleSheet, View } from "react-native";

import { AppText, GlideFill } from "@/src/components/ui";
import { color, spacing } from "@/src/theme";

/** How far an upload is. After the last byte the server still converts the file, which has no percentage. */
export function UploadBar({ progress, testID }: { progress: number; testID?: string }) {
  const percent = Math.round(progress * 100);
  const label = percent < 100 ? `Uploading ${percent}%` : "Almost done. Preparing your file…";
  return (
    <View style={styles.wrap} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: percent }} testID={testID}>
      <View style={styles.track}><GlideFill progress={progress} tickMs={200} style={styles.fill} /></View>
      <AppText variant="meta" tone="secondary">{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  track: { height: 4, borderRadius: 2, backgroundColor: color.divider, overflow: "hidden" },
  fill: { height: 4, backgroundColor: color.primary },
});
