import React, { useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { AppText } from "@/src/components/ui";
import { color } from "@/src/theme";
import { avatarTones } from "@/src/theme/palette";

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
 * The profile photo when there is one (`uri`), else a generated avatar: a monogram on a flat tone
 * picked from the handle, with two faint record grooves so it reads as music without artwork. A
 * photo that fails to load falls back to the monogram. Decorative: the header names the person.
 */
export function ProfileAvatar({ name, seed, uri, size = 88, testID }: { name: string; seed: string; uri?: string | null; size?: number; testID?: string }) {
  const tone = avatarTones[hash(seed) % avatarTones.length];
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  if (uri && !failed) {
    return (
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: tone }]} testID={testID}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(true)} testID={testID ? `${testID}-photo` : undefined} />
      </View>
    );
  }
  // Tab-bar size: one letter, no grooves.
  const small = size < 28;
  const ring = (inset: number) => ({ top: inset, left: inset, right: inset, bottom: inset, borderRadius: size });
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: tone }]}
      testID={testID}
    >
      {small ? null : <View style={[styles.groove, ring(size * 0.1)]} />}
      {small ? null : <View style={[styles.groove, ring(size * 0.22)]} />}
      <AppText variant="title" allowFontScaling={!small} style={[styles.letters, small && styles.lettersSmall]}>{small ? initials(name).slice(0, 1) : initials(name)}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  groove: { position: "absolute", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.14)" },
  letters: { color: color.white, letterSpacing: 0.5 },
  lettersSmall: { fontSize: 12, lineHeight: 16, letterSpacing: 0 },
});
