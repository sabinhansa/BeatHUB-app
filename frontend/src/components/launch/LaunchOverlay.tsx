import React, { useEffect, useState } from "react";
import { InteractionManager, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import { color, motion as motionTokens, wordmarkStyle } from "@/src/theme";
import type { LaunchMotion } from "@/src/launch/launchDecision";

const MARK = require("../../../assets/images/play-b-mark.png");

/**
 * The native splash draws splash-image.png (the full 1024 frame) at imageWidth 280, and
 * play-b-mark.png is the centre half of that frame, so 140 puts the mark exactly where the
 * native splash left it.
 */
export const LAUNCH_MARK_SIZE = 140;
/** Size the mark settles at, above the wordmark. */
const SETTLED_SCALE = 0.62;
const SETTLED_LIFT = -46;
/** Sideways swipe the mark travels while it spins (dp at the widest point of the arc). */
const SWIPE = 36;

const SPIN_MS = 700;
const WORD_DELAY_MS = 360;
const WORD_MS = motionTokens.launchMs - WORD_DELAY_MS;
const HOLD_MS = 120;
/**
 * Pause between the destination mounting and the spin starting. It covers the native splash's own
 * hide fade (200 ms in builds, Expo Go's is similar) so the spin is never played behind it.
 */
const PRE_ROLL_MS = 260;

interface LaunchOverlayProps {
  motion: Exclude<LaunchMotion, "none">;
  /** The destination has rendered underneath (session hydrated). The overlay waits for it. */
  ready: boolean;
  onDone: () => void;
}

/**
 * Cold-start brand moment, drawn over the navigator on the UI thread. "spin": once the destination
 * has rendered underneath, the Play B mark spins once while it swipes up into the lockup and the wordmark swipes in (about 1 s), then the
 * overlay fades to the destination. "fade" (Reduce Motion): the static mark fades out.
 */
export function LaunchOverlay({ motion, ready, onDone }: LaunchOverlayProps) {
  const spin = useSharedValue(0);
  const word = useSharedValue(0);
  const veil = useSharedValue(1);
  const [settled, setSettled] = useState(motion === "fade");

  // The spin waits, with the mark held exactly where the native splash drew it, until the
  // destination has mounted underneath and the first frames after it are painted. Starting on the
  // first JS frame played the whole spin behind the native splash, or while the UI thread was busy
  // laying out the feed, so on a phone only the settled lockup was ever seen.
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (motion !== "spin" || !ready || started) return;
    let frame = 0;
    const task = InteractionManager.runAfterInteractions(() => {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setStarted(true));
      });
    });
    return () => {
      task.cancel();
      cancelAnimationFrame(frame);
    };
  }, [motion, ready, started]);

  useEffect(() => {
    if (motion !== "spin" || !started) return;
    spin.value = withDelay(PRE_ROLL_MS, withTiming(1, { duration: SPIN_MS, easing: Easing.bezier(0.6, 0, 0.25, 1) }));
    word.value = withDelay(
      PRE_ROLL_MS + WORD_DELAY_MS,
      withTiming(1, { duration: WORD_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(setSettled)(true);
      }),
    );
  }, [motion, started, spin, word]);

  useEffect(() => {
    if (!ready || !settled) return;
    const duration = motion === "spin" ? motionTokens.launchFadeMs : motionTokens.reducedFadeMs;
    veil.value = withDelay(
      motion === "spin" ? HOLD_MS : 0,
      // An opacity fade is the Reduce Motion fallback itself, so it always runs (no movement).
      withTiming(0, { duration, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, (finished) => {
        if (finished) runOnJS(onDone)();
      }),
    );
  }, [motion, onDone, ready, settled, veil]);

  const markStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(spin.value, [0, 0.5, 1], [0, SWIPE, 0]) },
      { translateY: interpolate(spin.value, [0, 1], [0, SETTLED_LIFT]) },
      { rotate: `${interpolate(spin.value, [0, 1], [0, 360])}deg` },
      { scale: interpolate(spin.value, [0, 1], [1, SETTLED_SCALE]) },
    ],
  }));

  const wordStyle = useAnimatedStyle(() => ({
    opacity: word.value,
    transform: [{ translateX: interpolate(word.value, [0, 1], [72, 0]) }],
  }));

  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, veilStyle]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="BeatHUB is starting"
      accessibilityViewIsModal
      testID="launch-overlay"
    >
      <Animated.Image source={MARK} style={[styles.mark, markStyle]} accessibilityIgnoresInvertColors />
      {motion === "spin" ? (
        <View style={styles.wordRow} pointerEvents="none">
          <Animated.Text style={[styles.word, wordStyle]} allowFontScaling={false}>
            Beat
            <Animated.Text style={[styles.word, styles.hub]} allowFontScaling={false}>
              HUB
            </Animated.Text>
          </Animated.Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: color.canvas, alignItems: "center", justifyContent: "center", zIndex: 1000, elevation: 1000 },
  mark: { width: LAUNCH_MARK_SIZE, height: LAUNCH_MARK_SIZE },
  wordRow: { position: "absolute", left: 0, right: 0, top: "50%", marginTop: 4, alignItems: "center", overflow: "hidden" },
  // Brand wordmark: fixed size like a logo, so it is excluded from text scaling.
  word: { ...wordmarkStyle, color: color.text },
  hub: { color: color.primary },
});
