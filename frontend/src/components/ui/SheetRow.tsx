import React from "react";
import { StyleSheet, Text } from "react-native";
import Animated from "react-native-reanimated";

import { AnimatedIconSwap } from "@/src/components/ui/AnimatedIconSwap";
import type { IconName } from "@/src/components/ui/IconButton";
import { PressableScale } from "@/src/components/ui/PressableScale";
import { useStaggerIndex } from "@/src/components/ui/StaggerItem";
import { useStaggeredEntrance } from "@/src/motion";
import { color, feedLayout, layout, spacing, textStyles } from "@/src/theme";

export interface SheetRowProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Volt glyph: a done state such as Saved. Paired with a changed label, never colour alone. */
  active?: boolean;
  tone?: "default" | "danger";
  accessibilityHint?: string;
  /** Stagger slot. Inside a ModalSheet or Menu rows take their slot automatically. */
  index?: number;
  testID?: string;
}

/**
 * One sheet action: a 22 dp glyph and a 15 sp label in a 48 dp full-width row. No box or border.
 * Rows press to 0.97 and stagger in 30 ms apart as their sheet opens; the glyph crossfades when the
 * row toggles (Save to Saved).
 */
export function SheetRow({ icon, label, onPress, active = false, tone = "default", accessibilityHint, index, testID }: SheetRowProps) {
  const tint = tone === "danger" ? color.error : color.text;
  const slot = useStaggerIndex(index);
  const entrance = useStaggeredEntrance(slot ?? 0, { enabled: slot !== null });
  return (
    <Animated.View style={entrance}>
      <PressableScale
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        testID={testID}
        style={styles.row}
      >
        <AnimatedIconSwap icon={icon} size={feedLayout.hubGlyph} color={active ? color.primary : tint} />
        <Text style={[styles.label, { color: tint }]} numberOfLines={1}>
          {label}
        </Text>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    gap: spacing.md,
    minHeight: feedLayout.hubRowHeight,
    minWidth: layout.minTouch,
    paddingHorizontal: layout.gutter,
  },
  label: { ...textStyles.row, flexShrink: 1 },
});
