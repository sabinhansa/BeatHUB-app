import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText, Button, GlideFill } from "@/src/components/ui";
import { feedPlayer } from "@/src/feed/playback";
import { color, radius, spacing } from "@/src/theme";

export const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/**
 * Local demo playback: the app has no audio module yet, so this drives the shared stand-in player
 * and a simulated progress line. One 40 dp pill plays and pauses; it stops on leave.
 */
export function DemoPlayer({ id, duration, testID = "demo-player" }: { id: string; duration: number; testID?: string }) {
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const key = `response:${id}`;

  useEffect(() => {
    if (!playing) return;
    feedPlayer.play(key);
    const timer = setInterval(() => {
      setElapsed((value) => {
        if (value + 1 >= duration) {
          setPlaying(false);
          return 0;
        }
        return value + 1;
      });
    }, 1000);
    return () => {
      clearInterval(timer);
      if (feedPlayer.current() === key) feedPlayer.stop();
    };
  }, [duration, key, playing]);

  const ratio = Math.min(1, elapsed / Math.max(1, duration));
  return (
    <View style={styles.wrap} testID={testID}>
      <View
        style={styles.track}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Demo progress"
        accessibilityValue={{ min: 0, max: duration, now: elapsed, text: `${formatClock(elapsed)} of ${formatClock(duration)}` }}
      >
        <GlideFill progress={ratio} tickMs={1000} style={styles.fill} testID={`${testID}-progress`} />
      </View>
      <View style={styles.row}>
        <AppText variant="meta" tone="secondary">{formatClock(elapsed)} / {formatClock(duration)}</AppText>
        <Button
          label={playing ? "Pause" : "Play demo"}
          icon={playing ? "pause" : "play"}
          onPress={() => setPlaying((value) => !value)}
          testID={`${testID}-toggle`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  track: { height: 2, borderRadius: radius.sm, backgroundColor: "rgba(255,255,255,0.2)", overflow: "hidden" },
  fill: { height: 2, backgroundColor: color.text },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
