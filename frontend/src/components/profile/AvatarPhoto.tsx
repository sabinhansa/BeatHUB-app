import React, { useEffect, useState } from "react";
import { Image, StyleSheet } from "react-native";

/** Lays an uploaded profile photo over the initials. While it loads, or if it can't, the initials show. */
export function AvatarPhoto({ uri }: { uri: string | null | undefined }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  if (!uri || failed) return null;
  return <Image source={{ uri }} style={styles.photo} resizeMode="cover" onError={() => setFailed(true)} accessible={false} testID="avatar-photo" />;
}

const styles = StyleSheet.create({
  photo: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%", borderRadius: 999 },
});
