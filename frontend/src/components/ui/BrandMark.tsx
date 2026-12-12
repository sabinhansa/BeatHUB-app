import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";

import { brandFont, brandWeight, color, wordmarkTracking } from "@/src/theme";

const MARK = require("../../../assets/images/play-b-mark.png");

interface BrandMarkProps {
  /** Height of the mark in dp. */
  size?: number;
  showWordmark?: boolean;
  testID?: string;
}

/**
 * The Play B mark, optionally with the BeatHUB wordmark: "Beat" in white and "HUB" in volt, set in
 * the system sans at its heaviest weight with tight tracking (a logotype, so it is fixed-size and
 * outside the type scale). Generated from the approved SVG by
 * scripts/generate-app-icons.js. Use the angle sparingly: one brand moment per screen at most.
 */
export function BrandMark({ size = 32, showWordmark = false, testID }: BrandMarkProps) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="BeatHUB" style={styles.row} testID={testID ?? "beathub-logo"}>
      <Image source={MARK} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
      {showWordmark ? (
        // Logo lockup: fixed size, so excluded from text scaling.
        <Text allowFontScaling={false} style={[styles.word, logo(size)]}>
          Beat
          <Text allowFontScaling={false} style={[styles.word, logo(size), styles.hub]}>
            HUB
          </Text>
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The wordmark on its own, `size` dp tall in type terms (cap height follows). Decorative when it
 * sits next to a labelled mark; pass `label` when it stands alone.
 */
export function Wordmark({ size = 32, label }: { size?: number; label?: string }) {
  const style = { fontSize: size, lineHeight: Math.round(size * 1.15), letterSpacing: wordmarkTracking(size) };
  return (
    <Text
      allowFontScaling={false}
      style={[styles.word, style]}
      accessible={!!label}
      accessibilityRole={label ? "header" : undefined}
      accessibilityLabel={label}
      importantForAccessibility={label ? "auto" : "no-hide-descendants"}
      accessibilityElementsHidden={!label}
    >
      Beat
      <Text allowFontScaling={false} style={[styles.word, style, styles.hub]}>
        HUB
      </Text>
    </Text>
  );
}

function logo(size: number) {
  const fontSize = Math.round(size * 0.62);
  return { fontSize, lineHeight: Math.round(size * 0.8), letterSpacing: wordmarkTracking(fontSize), marginLeft: Math.round(size * 0.2) };
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  word: { color: color.text, fontFamily: brandFont, fontWeight: brandWeight },
  hub: { color: color.primary, marginLeft: 0 },
});
