import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";

import type { Beat } from "@/src/contracts/m1";
import { artShadow, color, spacing, textStyles, weight } from "@/src/theme";

/** The beat used in a post, as one line over the media. Opens the beat. */
export function BeatTag({ beat, onPress, testID }: { beat: Beat; onPress?: (beat: Beat) => void; testID?: string }) {
  return (
    <Pressable
      onPress={() => onPress?.(beat)}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`Beat: ${beat.title} by ${beat.author.displayName}`}
      accessibilityHint="Opens the beat"
      hitSlop={{ top: 12, bottom: 12, right: 12 }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      testID={testID}
    >
      <Ionicons name="musical-notes" size={14} color={color.artText} />
      <Text style={[styles.text, artShadow.text]} numberOfLines={1}>
        <Text style={styles.title}>{beat.title}</Text>{` · ${beat.author.displayName}`}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignSelf: "flex-start", maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: spacing.xs, minHeight: 20 },
  pressed: { opacity: 0.6 },
  text: { ...textStyles.caption, color: color.artText, flexShrink: 1 },
  title: { ...weight.semibold },
});
