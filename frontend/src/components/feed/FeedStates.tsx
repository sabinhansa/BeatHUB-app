import { Ionicons } from "@expo/vector-icons";
import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import type { FeedTab } from "@/src/components/feed/FeedLanes";
import type { ErrorCode } from "@/src/contracts/m1";
import { easing, useStaggeredEntrance, usePressScale } from "@/src/motion";
import { color, feedLayout, radius, spacing, textStyles } from "@/src/theme";

export function errorCopy(code: ErrorCode | null): { title: string; body: string; retry: boolean } {
  switch (code) {
    case "network": return { title: "Can't reach the feed", body: "Check your connection.", retry: true };
    case "not_invited": return { title: "Invite needed", body: "This tester isn't invited yet.", retry: false };
    case "revoked": return { title: "Access revoked", body: "This tester's access was removed.", retry: false };
    case "code_expired": return { title: "Invite expired", body: "Ask for a fresh invite code.", retry: false };
    case "forbidden": return { title: "Sign in to listen", body: "Sign in with your tester invite.", retry: false };
    default: return { title: "Something went wrong", body: "The feed didn't load.", retry: true };
  }
}

const EMPTY_COPY: Record<FeedTab, { title: string; body: string }> = {
  for_you: { title: "Nothing here yet", body: "New posts land here first." },
  following: { title: "No posts from people you follow", body: "Follow creators from their profile and their posts show up here." },
};

/** Breathing placeholder block (opacity only, slow in and out). */
function useBreath() {
  const reduce = useReducedMotion();
  const p = useSharedValue(0.55);
  useEffect(() => {
    if (reduce) return;
    p.value = withRepeat(
      withSequence(withTiming(1, { duration: 700, easing: easing.move }), withTiming(0.55, { duration: 700, easing: easing.move })),
      -1,
      false,
    );
  }, [p, reduce]);
  return useAnimatedStyle(() => ({ opacity: p.value }));
}

/**
 * Loading in the feed's own shape: a dark full-bleed card with the copy, chips and rail drawn as
 * quiet placeholders where the real ones will settle, so nothing jumps when the post arrives.
 */
export function FeedLoading() {
  const breath = useBreath();
  return (
    <View style={styles.fill} testID="feed-loading">
      <Animated.View style={[styles.skeletonArt, breath]} />
      <Animated.View style={[styles.skeletonCopy, breath]}>
        <View style={styles.row}>
          <View style={styles.dot} />
          <View style={[styles.bar, { width: 110 }]} />
        </View>
        <View style={[styles.bar, styles.barTall, { width: "70%" }]} />
        <View style={[styles.bar, { width: "48%" }]} />
        <View style={styles.row}>
          <View style={[styles.chip, { width: 64 }]} />
          <View style={[styles.chip, { width: 56 }]} />
          <View style={[styles.chip, { width: 48 }]} />
        </View>
      </Animated.View>
      <Animated.View style={[styles.skeletonRail, breath]}>
        {[0, 1, 2, 3].map((index) => <View key={index} style={styles.railDot} />)}
      </Animated.View>
      <Text style={styles.loadingText} accessibilityLiveRegion="polite">Loading the feed…</Text>
    </View>
  );
}

function StatePanel({ icon, title, body, action, testID, alert }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; action?: { label: string; onPress: () => void; testID: string }; testID: string; alert?: boolean }) {
  const iconIn = useStaggeredEntrance(0, { step: 45, distance: 12 });
  const titleIn = useStaggeredEntrance(1, { step: 45 });
  const bodyIn = useStaggeredEntrance(2, { step: 45 });
  const actionIn = useStaggeredEntrance(3, { step: 45 });
  const press = usePressScale();
  return (
    <View
      style={[styles.fill, styles.center]}
      testID={testID}
      accessibilityRole={alert ? "alert" : undefined}
      accessibilityLiveRegion={alert ? "polite" : "none"}
    >
      <Animated.View style={[styles.badge, iconIn]}>
        <Ionicons name={icon} size={28} color={alert ? color.error : color.primary} />
      </Animated.View>
      <Animated.Text style={[styles.title, titleIn]}>{title}</Animated.Text>
      <Animated.Text style={[styles.body, bodyIn]}>{body}</Animated.Text>
      {action ? (
        <Animated.View style={actionIn}>
          <Pressable
            onPress={action.onPress}
            onPressIn={press.onPressIn}
            onPressOut={press.onPressOut}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            testID={action.testID}
            style={styles.actionTarget}
          >
            <Animated.View style={[styles.action, press.style]}>
              <Ionicons name="refresh" size={16} color={color.onPrimary} />
              <Text style={styles.actionText}>{action.label}</Text>
            </Animated.View>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}

export function FeedEmpty({ lane, onBrowse }: { lane: FeedTab; onBrowse?: () => void }) {
  const copy = EMPTY_COPY[lane];
  return (
    <StatePanel
      icon={lane === "following" ? "people-outline" : "musical-notes-outline"}
      title={copy.title}
      body={copy.body}
      action={lane === "following" && onBrowse ? { label: "Browse For You", onPress: onBrowse, testID: "feed-browse" } : undefined}
      testID="feed-empty"
    />
  );
}

export function FeedError({ code, onRetry }: { code: ErrorCode | null; onRetry: () => void }) {
  const copy = errorCopy(code);
  return (
    <StatePanel
      alert
      icon={copy.retry ? "cloud-offline-outline" : "lock-closed-outline"}
      title={copy.title}
      body={copy.body}
      action={copy.retry ? { label: "Try again", onPress: onRetry, testID: "feed-retry" } : undefined}
      testID="feed-error"
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.canvas },
  center: { alignItems: "center", justifyContent: "center", paddingHorizontal: spacing["2xl"], gap: spacing.sm },
  skeletonArt: { ...StyleSheet.absoluteFillObject, backgroundColor: color.panel },
  skeletonCopy: { position: "absolute", left: feedLayout.copyInset, right: 96, bottom: 44, gap: spacing.sm },
  skeletonRail: { position: "absolute", right: feedLayout.railInset + 8, bottom: 44, gap: spacing.lg, alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  dot: { width: 24, height: 24, borderRadius: 12, backgroundColor: color.divider },
  bar: { height: 10, borderRadius: radius.sm, backgroundColor: color.divider },
  barTall: { height: 16 },
  chip: { height: 22, borderRadius: radius.pill, backgroundColor: color.divider },
  railDot: { width: 32, height: 32, borderRadius: 16, backgroundColor: color.divider },
  loadingText: { position: "absolute", alignSelf: "center", top: "46%", ...textStyles.meta, color: color.textSecondary },
  badge: { width: 72, height: 72, borderRadius: 36, backgroundColor: color.panel, alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  title: { ...textStyles.title, color: color.text, textAlign: "center" },
  body: { ...textStyles.caption, color: color.textSecondary, textAlign: "center", maxWidth: 260 },
  actionTarget: { minHeight: 48, justifyContent: "center", marginTop: spacing.md },
  action: { flexDirection: "row", alignItems: "center", gap: spacing.xs, height: 44, paddingHorizontal: spacing.xl, borderRadius: radius.pill, backgroundColor: color.primary },
  actionText: { ...textStyles.label, color: color.onPrimary },
});
