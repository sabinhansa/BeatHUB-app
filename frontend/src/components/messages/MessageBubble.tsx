import { Ionicons } from "@expo/vector-icons";
import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { AttachmentCard, AttachmentCardProps } from "@/src/components/messages/AttachmentCard";
import { clockTime } from "@/src/components/messages/parts";
import { duration, easing } from "@/src/motion";
import { color, hangingQuote, layout, radius, spacing, textStyles } from "@/src/theme";
import type { ChatMessage } from "@/src/types/messages";

/** Where a bubble sits in a run of messages from the same sender. Corners tighten inside a run. */
export type GroupPosition = "single" | "first" | "middle" | "last";

export interface MessageBubbleProps {
  message: ChatMessage;
  own: boolean;
  position: GroupPosition;
  /** Animate in: own bubbles rise out of the composer, replies rise from the left. */
  animateIn: boolean;
  card?: Omit<AttachmentCardProps, "attachment" | "own">;
  onRetry?: () => void;
  /** While picking a message to report, a tap anywhere on the bubble picks it. */
  onPick?: () => void;
}

const BIG = radius.xl + 2;
const TIGHT = radius.sm;

function corners(own: boolean, position: GroupPosition) {
  const top = position === "middle" || position === "last";
  const bottom = position === "first" || position === "middle";
  return own
    ? { borderTopRightRadius: top ? TIGHT : BIG, borderBottomRightRadius: bottom ? TIGHT : BIG }
    : { borderTopLeftRadius: top ? TIGHT : BIG, borderBottomLeftRadius: bottom ? TIGHT : BIG };
}

function Ticks({ status }: { status: ChatMessage["status"] }) {
  if (status === "failed") return null;
  const icon = status === "sending" ? "time-outline" : status === "sent" ? "checkmark" : "checkmark-done";
  const label = status === "sending" ? "Sending" : status === "sent" ? "Sent" : status === "delivered" ? "Delivered" : "Read";
  return <Ionicons name={icon} size={14} color={status === "read" ? color.primary : color.outline} accessibilityLabel={label} testID={`ticks-${status}`} />;
}

/**
 * One chat bubble. Yours are volt with onPrimary ink on the right; theirs are panel on the left.
 * Runs from one sender group with tighter inner corners, and the run's last bubble carries the
 * time (and, on yours, sent / delivered / read ticks).
 */
export function MessageBubble({ message, own, position, animateIn, card, onRetry, onPick }: MessageBubbleProps) {
  const reduce = useReducedMotion();
  const p = useSharedValue(animateIn && !reduce ? 0 : 1);
  useEffect(() => {
    if (p.value < 1) p.value = withTiming(1, { duration: duration.base, easing: easing.enter });
  }, [p]);
  // Arc out of the composer: up and slightly in from the send button's side, growing from 0.92.
  const entrance = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [
      { translateY: (1 - p.value) * (own ? 28 : 10) },
      { translateX: (1 - p.value) * (own ? 14 : -8) },
      { scale: 0.92 + 0.08 * p.value },
    ],
  }));
  const last = position === "single" || position === "last";
  const failed = message.status === "failed";
  const a = message.attachment;
  return (
    <Animated.View style={[styles.wrap, own ? styles.right : styles.left, last && styles.gapAfter, entrance, { transformOrigin: own ? "100% 100%" : "0% 100%" }]} testID={`bubble-${message.id}`}>
      <View style={[styles.bubble, own ? styles.own : styles.theirs, corners(own, position), a && styles.cardBubble, failed && styles.failed]}>
        {a && card ? <AttachmentCard attachment={a} own={own} {...card} /> : null}
        {message.removed ? (
          <Text style={[styles.text, styles.removed, { color: own ? color.onPrimary : color.textSecondary }]}>This message was removed.</Text>
        ) : null}
        {message.text ? (
          <Text style={[styles.text, { color: own ? color.onPrimary : color.text }, a && styles.textAfterCard, hangingQuote(message.text, styles.text.fontSize ?? 14)]} selectable>
            {message.text}
          </Text>
        ) : null}
        {onPick ? (
          <Pressable onPress={onPick} accessibilityRole="button" accessibilityLabel={`Report: ${message.text ?? a?.title ?? "message"}`} style={[StyleSheet.absoluteFill, styles.pick, corners(own, position)]} testID={`pick-${message.id}`} />
        ) : null}
      </View>
      {failed ? (
        <Pressable onPress={onRetry} accessibilityRole="button" accessibilityLabel="Not sent. Tap to retry" style={styles.retry} hitSlop={10} testID={`retry-${message.id}`}>
          <Ionicons name="alert-circle" size={14} color={color.error} />
          <Text style={[styles.meta, { color: color.error }]}>Not sent. Tap to retry</Text>
        </Pressable>
      ) : last ? (
        <View style={[styles.metaRow, own && styles.metaRight]}>
          <Text style={styles.meta}>{clockTime(message.createdAt)}</Text>
          {own ? <Ticks status={message.status} /> : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

/** Three dots that breathe in turn while the other profile is typing. Static with Reduce Motion. */
export function TypingIndicator({ name }: { name: string }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: duration.base, easing: easing.enter });
  }, [p]);
  const entrance = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * 8 }] }));
  return (
    <Animated.View style={[styles.wrap, styles.left, styles.gapAfter, entrance]} accessibilityRole="text" accessibilityLabel={`${name} is typing`} accessibilityLiveRegion="polite" testID="typing-indicator">
      <View style={[styles.bubble, styles.theirs, styles.typing]}>
        {[0, 1, 2].map((i) => (
          <Dot key={i} index={i} still={reduce} />
        ))}
      </View>
    </Animated.View>
  );
}

function Dot({ index, still }: { index: number; still: boolean }) {
  const v = useSharedValue(0.35);
  useEffect(() => {
    if (still) return;
    v.value = withDelay(
      index * 140,
      withRepeat(withSequence(withTiming(1, { duration: 320, easing: easing.move }), withTiming(0.35, { duration: 320, easing: easing.move })), -1),
    );
  }, [index, still, v]);
  const style = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: (0.35 - v.value) * 4 }] }));
  return <Animated.View style={[styles.dot, style]} />;
}

const styles = StyleSheet.create({
  wrap: { maxWidth: "80%", marginBottom: 2, paddingHorizontal: layout.gutter },
  right: { alignSelf: "flex-end", alignItems: "flex-end" },
  left: { alignSelf: "flex-start", alignItems: "flex-start" },
  gapAfter: { marginBottom: spacing.md },
  bubble: { paddingHorizontal: spacing.md + 2, paddingVertical: spacing.sm + 1, borderRadius: BIG },
  own: { backgroundColor: color.primary },
  theirs: { backgroundColor: color.panel },
  cardBubble: { padding: spacing.sm + 2, width: 272 },
  failed: { opacity: 0.6 },
  pick: { borderRadius: BIG, borderWidth: 2, borderColor: color.primary },
  text: { ...textStyles.body },
  removed: { fontStyle: "italic" },
  textAfterCard: { marginTop: spacing.sm, paddingHorizontal: 2 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3, paddingHorizontal: 4 },
  metaRight: { justifyContent: "flex-end" },
  meta: { ...textStyles.count, color: color.outline },
  retry: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3, minHeight: 24 },
  typing: { flexDirection: "row", gap: 5, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: color.textSecondary },
});
