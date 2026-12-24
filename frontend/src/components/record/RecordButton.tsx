import React, { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { duration, easing, spring } from "@/src/motion";
import { color } from "@/src/theme";

const SIZE = 84;
const CORE = 64;
const STOP = 30;

/**
 * The capture control. Idle: a volt disc in a ring. Pressing in winds it up (anticipation: the
 * disc squashes with a small back-in), release launches. Recording: the disc morphs into a
 * rounded stop square (ease-in-out) and a soft ring pulses outward until it stops. Reduce Motion
 * keeps the shapes and drops the wind-up and the pulse.
 */
export function RecordButton({ recording, disabled = false, onPress, testID }: { recording: boolean; disabled?: boolean; onPress: () => void; testID?: string }) {
  const reduce = useReducedMotion();
  const wind = useSharedValue(1);
  const morph = useSharedValue(recording ? 1 : 0);
  const ring = useSharedValue(0);

  useEffect(() => {
    morph.value = reduce ? (recording ? 1 : 0) : withTiming(recording ? 1 : 0, { duration: duration.base, easing: easing.move });
    cancelAnimation(ring);
    if (recording && !reduce) {
      ring.value = 0;
      ring.value = withRepeat(withTiming(1, { duration: 1200, easing: easing.enter }), -1, false);
    } else {
      ring.value = 0;
    }
  }, [morph, recording, reduce, ring]);

  const onPressIn = () => {
    if (reduce) return;
    cancelAnimation(wind);
    wind.value = withTiming(0.86, { duration: duration.fast, easing: easing.anticipate });
  };
  const onPressOut = () => {
    if (reduce) return;
    wind.value = withSequence(withTiming(1.06, { duration: duration.instant, easing: easing.enter }), withSpring(1, spring.settle));
  };

  const core = useAnimatedStyle(() => {
    const side = CORE + (STOP - CORE) * morph.value;
    return {
      width: side,
      height: side,
      borderRadius: side / 2 - (side / 2 - 8) * morph.value,
      transform: [{ scale: wind.value }],
    };
  });
  const pulse = useAnimatedStyle(() => ({
    opacity: recording ? 0.5 * (1 - ring.value) : 0,
    transform: [{ scale: 1 + 0.35 * ring.value }],
  }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="button"
      accessibilityLabel={recording ? "Stop" : "Start recording"}
      accessibilityState={{ disabled }}
      disabled={disabled}
      style={[styles.target, disabled && styles.off]}
      testID={testID}
    >
      <Animated.View pointerEvents="none" style={[styles.pulse, pulse]} />
      <View style={styles.ring} pointerEvents="none">
        <Animated.View style={[styles.core, { backgroundColor: recording ? color.error : color.primary }, core]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { width: SIZE + 16, height: SIZE + 16, alignItems: "center", justifyContent: "center" },
  ring: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 3, borderColor: color.text, alignItems: "center", justifyContent: "center" },
  pulse: { position: "absolute", width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: color.error },
  core: {},
  off: { opacity: 0.4 },
});
