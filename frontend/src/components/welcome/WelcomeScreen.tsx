import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect } from "react";
import { Image, StyleSheet } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import { AppText, Button, Screen, Wordmark } from "@/src/components/ui";
import { duration, easing, exit, stagger } from "@/src/motion";
import { ROUTES } from "@/src/navigation/routes";
import { DEMO_USER, useApp } from "@/src/store/AppContext";
import { useOptionalData } from "@/src/store/DataContext";
import { Role } from "@/src/types";
import { layout, spacing } from "@/src/theme";

const MARK = require("../../../assets/images/play-b-mark.png");

/** Size of the Play B mark on Welcome. The one brand moment in the app. */
const MARK_SIZE = 112;
/** Wordmark size under the mark. */
const WORD_SIZE = 40;
/** Width of the action column. */
const COLUMN = 320;
/** The staged focus: mark, then the wordmark, then the line, then the action. */
const STAGE_MS = [0, 140, 280, 420] as const;

/** One staged element: rises and settles with ease-out at its slot in the sequence. */
function useStage(slot: number, distance = 12, from = 1) {
  const reduce = useReducedMotion();
  const p = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    p.value = withDelay(STAGE_MS[slot] + stagger.detail, withTiming(1, { duration: duration.slow, easing: easing.enter }));
  }, [p, reduce, slot]);
  return useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * distance }, { scale: from + (1 - from) * p.value }],
  }));
}

/**
 * Welcome / demo entry (PM TikTok review): the Play B mark, the wordmark, one sentence and one
 * "Enter demo" pill in the thumb zone. Staged focus: the mark lands first, then the wordmark, the
 * line, and the action, each settling with ease-out. The pill winds up on press (anticipation)
 * and the lockup lifts away as Home fades in (follow-through). Everybody has the same profile, so
 * there is no role to pick; a legacy `?role=` link is still stored for live auth, and changes nothing.
 */
export function WelcomeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string }>();
  const { user, role: currentRole, loginAs, completeOnboarding } = useApp();
  const role: Role = params.role === "producer" || params.role === "artist" ? params.role : currentRole ?? "artist";
  const identity = user ?? DEMO_USER;
  // Live mode (issue 42): the one CTA opens sign-in. Fixture mode keeps Enter demo exactly as it was.
  const live = (useOptionalData()?.sandboxAuth ?? null) !== null;

  const markIn = useStage(0, 16, 0.86);
  const wordIn = useStage(1);
  const lineIn = useStage(2, 8);
  const actionIn = useStage(3, 16);

  const reduce = useReducedMotion();
  const leave = useSharedValue(0);
  const lockupOut = useAnimatedStyle(() => ({
    opacity: 1 - leave.value,
    transform: [{ translateY: -24 * leave.value }, { scale: 1 + 0.04 * leave.value }],
  }));
  const liftAway = () => {
    if (!reduce) leave.value = withTiming(1, { duration: exit(duration.slow), easing: easing.exit });
  };

  const enter = () => {
    liftAway();
    loginAs(identity, role);
    completeOnboarding();
    router.replace(ROUTES.artistFeed);
  };

  return (
    <Screen
      testID="welcome"
      contentStyle={styles.center}
      footer={
        <Animated.View style={[styles.column, actionIn]}>
          {live ? (
            <Button
              label="Sign in or sign up"
              fullWidth
              pressedScale={0.94}
              onPress={() => router.push(ROUTES.signIn)}
              testID="welcome-sign-in"
              accessibilityHint="Opens sign-in with your email or Apple."
              style={styles.cta}
            />
          ) : (
            <Button
              label="Enter demo"
              fullWidth
              pressedScale={0.94}
              onPress={enter}
              testID="welcome-enter"
              accessibilityHint={`Opens Home with the local demo identity ${identity.name}.`}
              style={styles.cta}
            />
          )}
        </Animated.View>
      }
    >
      <Animated.View style={[styles.lockup, lockupOut]}>
        <Animated.View style={markIn}>
          <Image
            source={MARK}
            style={styles.mark}
            accessible
            accessibilityRole="image"
            accessibilityLabel="BeatHUB"
            accessibilityIgnoresInvertColors
            testID="beathub-logo"
          />
        </Animated.View>
        <Animated.View style={wordIn}>
          <Wordmark size={WORD_SIZE} />
        </Animated.View>
        <Animated.View style={lineIn}>
          <AppText variant="row" tone="secondary" align="center">
            Find a beat and make it yours.
          </AppText>
        </Animated.View>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { justifyContent: "center", alignItems: "center" },
  lockup: { alignItems: "center", gap: spacing.md, paddingBottom: spacing["3xl"] },
  mark: { width: MARK_SIZE, height: MARK_SIZE, marginBottom: spacing.xs },
  column: { width: "100%", maxWidth: COLUMN, alignSelf: "center", paddingBottom: spacing.lg },
  cta: { minHeight: layout.minTouch + spacing.xs },
});
