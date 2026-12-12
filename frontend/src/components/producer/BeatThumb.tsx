import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { StyleSheet, View } from "react-native";

import { ARTWORK_LOOKS, artworkFor, ArtworkLook } from "@/src/components/feed/FeedArtwork";
import { radius } from "@/src/theme";

export const COVER_PREFIX = "bundled://cover/";

/** The bundled cover a beat points at (`bundled://cover/<n>`), else the deterministic look for its id. */
export function lookForBeat(id: string, coverUrl?: string): ArtworkLook {
  if (coverUrl?.startsWith(COVER_PREFIX)) {
    const look = ARTWORK_LOOKS[Number(coverUrl.slice(COVER_PREFIX.length))];
    if (look) return look;
  }
  return artworkFor(id);
}

/** Small square bundled artwork. Decorative: the parent names it. */
export function BeatThumb({ look, size, style }: { look: ArtworkLook; size?: number; style?: object }) {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, size ? { width: size, height: size } : styles.fluid, style]}
    >
      <LinearGradient colors={look.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={[styles.disc, { backgroundColor: look.accent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  fluid: { width: "100%", aspectRatio: 1 },
  disc: { width: "34%", aspectRatio: 1, borderRadius: 999, opacity: 0.9 },
});
