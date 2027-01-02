import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, View } from "react-native";

import { AppText, IconButton, PressableScale } from "@/src/components/ui";
import type { BeatInfo } from "@/src/hooks/useBeatInfo";
import { color, layout, radius, spacing, veil } from "@/src/theme";

/** The beat of the video, at the top of the picture. */
export function BeatPill({ beat, loading, onPress, onClear }: { beat: BeatInfo | null; loading: boolean; onPress: () => void; onClear: () => void }) {
  const label = beat ? beat.title : loading ? "Loading the beat…" : "Add a beat";
  return (
    <View style={styles.pill}>
      <PressableScale
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={beat ? `Beat: ${beat.title} by ${beat.creator}` : label}
        accessibilityHint={beat ? "Changes the beat" : "Plays while you film and is tagged on your post"}
        style={styles.press}
        testID="video-beat"
      >
        <Ionicons name="musical-notes" size={16} color={color.artText} />
        <AppText variant="bodyStrong" numberOfLines={1} style={styles.label}>{label}</AppText>
      </PressableScale>
      {beat ? <IconButton icon="close" size={18} tone="art" label="Remove the beat" onPress={onClear} testID="video-beat-clear" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", flexShrink: 1, minWidth: 0, borderRadius: radius.pill, backgroundColor: veil },
  press: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: layout.minTouch, paddingHorizontal: spacing.lg, flexShrink: 1, minWidth: 0 },
  label: { color: color.artText, flexShrink: 1 },
});
