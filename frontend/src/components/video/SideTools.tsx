import React from "react";
import { StyleSheet, View } from "react-native";

import { AppText, PressableScale } from "@/src/components/ui";
import { AnimatedIconSwap } from "@/src/components/ui/AnimatedIconSwap";
import type { IconName } from "@/src/components/ui/IconButton";
import { artShadow, color, layout, radius, spacing, veil } from "@/src/theme";

export interface SideTool {
  key: string;
  icon: IconName;
  label: string;
  /** Spoken name when the label alone is not enough. */
  name?: string;
  active?: boolean;
  onPress: () => void;
}

/** The column of tools over the picture, on the right where the thumb is. */
export function SideTools({ tools, top, testID }: { tools: SideTool[]; top: number; testID: string }) {
  return (
    <View style={[styles.column, { top }]} testID={testID}>
      {tools.map((tool) => (
        <PressableScale
          key={tool.key}
          onPress={tool.onPress}
          haptics="selection"
          accessibilityRole="button"
          accessibilityLabel={tool.name ?? tool.label}
          accessibilityState={tool.active === undefined ? undefined : { selected: tool.active }}
          style={styles.tool}
          testID={`${testID}-${tool.key}`}
        >
          <View style={[styles.disc, tool.active && styles.discOn]}>
            <AnimatedIconSwap icon={tool.icon} size={22} color={tool.active ? color.onPrimary : color.artText} />
          </View>
          <AppText variant="count" style={[styles.label, artShadow.text]}>{tool.label}</AppText>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { position: "absolute", right: spacing.sm, gap: spacing.sm, alignItems: "center" },
  tool: { minWidth: 56, minHeight: layout.minTouch, alignItems: "center", gap: 2 },
  disc: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: veil, alignItems: "center", justifyContent: "center" },
  discOn: { backgroundColor: color.primary },
  label: { color: color.artText },
});
