import React from "react";
import { StyleSheet, View } from "react-native";

import { AppText } from "@/src/components/ui";
import { color } from "@/src/theme";

/** Muted flat tones for generated avatars. Each keeps white text above 4.5:1. */
const TONES = ["#2F4B47", "#4D3527", "#3B4423", "#2B3651", "#4A2A3D", "#3F3A2A", "#23434F"] as const;

function hash(text: string): number {
  let value = 7;
  for (let index = 0; index < text.length; index++) value = (value * 33 + text.charCodeAt(index)) >>> 0;
  return value;
}

function initials(name: string): string {
  const words = name.replace(/^@/, "").trim().split(/[\s._-]+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Generated avatar: a monogram on a flat tone picked from the handle, with two faint record
 * grooves so it reads as music without artwork. Decorative: the header names the person.
 */
export function ProfileAvatar({ name, seed, size = 88, testID }: { name: string; seed: string; size?: number; testID?: string }) {
  const tone = TONES[hash(seed) % TONES.length];
  const ring = (inset: number) => ({ top: inset, left: inset, right: inset, bottom: inset, borderRadius: size });
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: tone }]}
      testID={testID}
    >
      <View style={[styles.groove, ring(size * 0.1)]} />
      <View style={[styles.groove, ring(size * 0.22)]} />
      <AppText variant="title" style={styles.letters}>{initials(name)}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  groove: { position: "absolute", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.14)" },
  letters: { color: color.white, letterSpacing: 0.5 },
});
