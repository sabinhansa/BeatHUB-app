import { Ionicons } from "@expo/vector-icons";
import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  SharedValue,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { duration, easing, spring } from "@/src/motion";
import { color } from "@/src/theme";

export interface Burst {
  key: number;
  x: number;
  y: number;
  /** Tilt in degrees, varied per tap so repeated bursts do not look stamped. */
  tilt: number;
}

interface HeartBurstProps {
  burst: Burst;
  /** Where the heart lands (the rail's Like button centre). */
  target: { x: number; y: number } | null;
  reduceMotion: boolean;
  onLand: () => void;
  onDone: (key: number) => void;
}

const SIZE = 96;
const PARTICLES = 8;
const HOLD_MS = 260;
const TRAVEL_MS = 460;

function Particle({ index, progress }: { index: number; progress: SharedValue<number> }) {
  const angle = (index / PARTICLES) * Math.PI * 2 + Math.PI / PARTICLES;
  const reach = index % 2 === 0 ? 74 : 56;
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.2, 1], [0, 1, 0]),
    transform: [
      { translateX: Math.cos(angle) * reach * progress.value },
      { translateY: Math.sin(angle) * reach * progress.value },
      { scale: interpolate(progress.value, [0, 0.3, 1], [0.4, 1, 0.3]) },
    ],
  }));
  return <Animated.View style={[styles.particle, index % 2 === 0 ? styles.particleVolt : styles.particleWhite, style]} />;
}

/**
 * The double-tap like: an exaggerated heart that pops in with a playful spring at the tap, throws
 * eight sparks, then travels in an arc into the rail's Like button, shrinking as it lands. Landing
 * calls `onLand` so the button pulses (follow-through). Reduce Motion shows a still heart that
 * fades.
 */
export function HeartBurst({ burst, target, reduceMotion, onLand, onDone }: HeartBurstProps) {
  const pop = useSharedValue(0);
  const travel = useSharedValue(0);
  const sparks = useSharedValue(0);
  const fade = useSharedValue(1);

  useEffect(() => {
    const done = () => onDone(burst.key);
    if (reduceMotion) {
      pop.value = 1;
      fade.value = withDelay(duration.slow, withTiming(0, { duration: duration.base }, (finished) => { if (finished) runOnJS(done)(); }));
      onLand();
      return;
    }
    pop.value = withSpring(1, spring.playful);
    sparks.value = withTiming(1, { duration: duration.slow + 120, easing: easing.enter });
    if (target) {
      travel.value = withDelay(
        HOLD_MS,
        withTiming(1, { duration: TRAVEL_MS, easing: easing.move }, (finished) => {
          if (!finished) return;
          runOnJS(onLand)();
          fade.value = withTiming(0, { duration: duration.instant }, (gone) => { if (gone) runOnJS(done)(); });
        }),
      );
    } else {
      fade.value = withDelay(HOLD_MS + 200, withSequence(withTiming(0, { duration: duration.base, easing: easing.exit }, (finished) => { if (finished) runOnJS(done)(); })));
      onLand();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tx = target ? target.x - burst.x : 0;
  const ty = target ? target.y - burst.y : 0;
  // The arc rises above the straight line between the tap and the button.
  const lift = Math.max(80, Math.abs(tx) * 0.6);

  const heart = useAnimatedStyle(() => {
    const t = travel.value;
    const arc = Math.sin(Math.PI * t) * lift;
    const popScale = interpolate(pop.value, [0, 1], [0.2, 1.5]);
    const landScale = interpolate(t, [0, 1], [1, 0.28], "clamp");
    return {
      opacity: fade.value * interpolate(pop.value, [0, 0.15], [0, 1], "clamp"),
      transform: [
        { translateX: tx * t },
        // Slow in on x, a touch faster on y, plus the lift: an arc, not a straight line.
        { translateY: ty * t * t - arc },
        { rotate: `${burst.tilt * (1 - t)}deg` },
        { scale: popScale * landScale },
      ],
    };
  });

  return (
    <View style={[styles.anchor, { left: burst.x, top: burst.y, pointerEvents: "none" }]} accessible={false} importantForAccessibility="no-hide-descendants">
      {!reduceMotion ? Array.from({ length: PARTICLES }, (_, index) => <Particle key={index} index={index} progress={sparks} />) : null}
      <Animated.View style={[styles.heart, heart]}>
        <Ionicons name="heart" size={SIZE * 0.6} color={color.primary} style={styles.shadow} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: "absolute", width: 0, height: 0, zIndex: 30, alignItems: "center", justifyContent: "center" },
  heart: { position: "absolute", width: SIZE, height: SIZE, left: -SIZE / 2, top: -SIZE / 2, alignItems: "center", justifyContent: "center" },
  shadow: { textShadowColor: "rgba(0,0,0,0.35)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 6 },
  particle: { position: "absolute", width: 8, height: 8, left: -4, top: -4, borderRadius: 4 },
  particleVolt: { backgroundColor: color.primary },
  particleWhite: { backgroundColor: color.artText },
});
