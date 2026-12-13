import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { ListingArt } from "@/src/components/shop/common";
import { priceLabel, TYPE_LABEL } from "@/src/data/shopPricing";
import { usePressScale } from "@/src/motion";
import { color, radius, spacing, textStyles, weight } from "@/src/theme";
import type { Listing } from "@/src/types";

const SHADOW = { textShadowColor: "rgba(0, 0, 0, 0.6)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1 } as const;

/**
 * The one product a post links (lane S): a compact row above the caption with the listing's
 * artwork, title, type and starting price. Quiet on purpose: a dark translucent fill, no colour
 * border and no volt, so the media stays the hero. Opens the Shop listing.
 */
export function ProductChip({ listing, onPress, tone = "media", testID }: { listing: Listing; onPress?: (listingId: string) => void; tone?: "media" | "panel"; testID?: string }) {
  const panel = tone === "panel";
  const press = usePressScale();
  const type = TYPE_LABEL[listing.type];
  const price = priceLabel(listing);
  return (
    <Pressable
      onPress={() => onPress?.(listing.id)}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="button"
      accessibilityLabel={`${listing.title}, ${type}, ${price}`}
      accessibilityHint="Opens it in the Shop"
      hitSlop={{ top: 4, bottom: 4 }}
      style={styles.press}
      testID={testID}
    >
      <Animated.View style={[styles.chip, panel && styles.chipPanel, press.style]}>
        <ListingArt artwork={listing.artwork} type={listing.type} size={36} rounded={radius.sm} />
        <View style={styles.text}>
          <Text style={[styles.title, panel ? styles.titlePanel : SHADOW]} numberOfLines={1}>{listing.title}</Text>
          <Text style={[styles.meta, panel ? styles.metaPanel : SHADOW]} numberOfLines={1}>{`${type} · ${price}`}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={panel ? color.textSecondary : color.artTextSecondary} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  press: { alignSelf: "flex-start", maxWidth: "100%" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 44,
    paddingLeft: 4,
    // Pull the chip left by its own padding so the thumbnail, not the faint pill, lines up with the
    // avatar and caption above and below it: one left edge for the whole post copy.
    marginLeft: -4,
    paddingRight: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.md,
    backgroundColor: "rgba(2, 6, 10, 0.42)",
  },
  chipPanel: { backgroundColor: color.panel, marginLeft: 0, minHeight: 52, paddingLeft: spacing.sm, paddingRight: spacing.md },
  titlePanel: { color: color.text },
  metaPanel: { color: color.textSecondary },
  text: { flexShrink: 1, minWidth: 0, gap: 1 },
  title: { ...textStyles.caption, ...weight.semibold, color: color.artText },
  meta: { ...textStyles.meta, color: color.artTextSecondary },
});
