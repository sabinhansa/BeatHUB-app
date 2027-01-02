import React, { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/src/components/ui/AppText";
import { IconButton } from "@/src/components/ui/IconButton";
import { duration, easing, exit } from "@/src/motion";
import { color, layout, spacing } from "@/src/theme";

// A changed title overlaps the old one (crossfade) instead of snapping.
const TITLE_IN = FadeIn.duration(duration.fast).easing(easing.enter);
// In a browser the old title would also show for a moment after its whole page has gone.
const TITLE_OUT = Platform.OS === "web" ? undefined : FadeOut.duration(exit(duration.fast)).easing(easing.exit);

export interface HeaderProps {
  title?: string;
  /** Shows a back chevron (44 dp target) on the left. */
  onBack?: () => void;
  backLabel?: string;
  /** Right-side slot: IconButtons or a small text Button. */
  right?: React.ReactNode;
  /** Pads the top safe-area inset. Leave off inside a Screen that already pads the top edge. */
  inset?: boolean;
  testID?: string;
}

/** Slim 44 dp header: optional back, a 17 sp title on one line, optional actions. No border. */
export function Header({ title, onBack, backLabel = "Back", right, inset = false, testID = "app-header" }: HeaderProps) {
  const insets = useSafeAreaInsets();
  // The first title arrives with its page. Only a later one fades in.
  const [first] = useState(title);
  return (
    <View style={[styles.wrap, inset && { paddingTop: insets.top }]} testID={testID}>
      <View style={styles.row}>
        {onBack ? <IconButton icon={backLabel === "Close" ? "close" : "chevron-back"} size={layout.headerIcon} label={backLabel} onPress={onBack} testID={`${testID}-back`} style={styles.back} /> : null}
        {title ? (
          <Animated.View key={title} entering={title === first ? undefined : TITLE_IN} exiting={TITLE_OUT} style={styles.title}>
            <AppText variant="title" numberOfLines={1}>
              {title}
            </AppText>
          </Animated.View>
        ) : (
          <View style={styles.title} />
        )}
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: color.canvas },
  row: { minHeight: layout.headerHeight, flexDirection: "row", alignItems: "center", paddingHorizontal: layout.gutter, gap: spacing.xs },
  back: { marginLeft: -spacing.md },
  title: { flex: 1 },
  right: { flexDirection: "row", alignItems: "center", marginRight: -spacing.sm },
});
