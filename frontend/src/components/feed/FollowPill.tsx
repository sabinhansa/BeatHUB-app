import React, { useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";

import { PressableScale } from "@/src/components/ui/PressableScale";
import { color, radius, spacing, textStyles, weight } from "@/src/theme";

const HEIGHT = 28;

interface FollowPillProps {
  name: string;
  following: boolean;
  /** The post on screen. The confirmation stays until the viewer swipes on. */
  active: boolean;
  onChange: (following: boolean) => void;
  testID?: string;
}

/**
 * Follow, right beside the creator's name on a post. It is only there while there is something to do:
 * after a follow it reads Following (tap to undo) until the post leaves the screen, and posts by
 * people you already follow show no pill at all.
 */
export function FollowPill({ name, following, active, onChange, testID }: FollowPillProps) {
  const [justFollowed, setJustFollowed] = useState(false);
  useEffect(() => { if (!active) setJustFollowed(false); }, [active]);
  if (following && !justFollowed) return null;
  return (
    <PressableScale
      onPress={() => { setJustFollowed(!following); onChange(!following); }}
      haptics="light"
      accessibilityRole="button"
      accessibilityLabel={following ? `Following ${name}` : `Follow ${name}`}
      accessibilityHint={following ? "Stops following" : undefined}
      hitSlop={{ top: 8, bottom: 8, left: 4, right: 12 }}
      style={[styles.pill, following && styles.pillOn]}
      testID={testID}
    >
      <Text style={styles.label} numberOfLines={1} maxFontSizeMultiplier={1.3}>{following ? "Following" : "Follow"}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  pill: { minHeight: HEIGHT, justifyContent: "center", paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: "rgba(255, 255, 255, 0.2)" },
  pillOn: { backgroundColor: color.transparent, paddingHorizontal: spacing.xs },
  label: { ...textStyles.caption, ...weight.semibold, color: color.artText },
});
