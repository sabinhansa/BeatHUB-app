// Small shared pieces for the Shop: press-scaled surfaces, flat artwork, the preview play button,
// a knob toggle and the cart button.
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import { Platform, Pressable, PressableProps, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import Animated, { SharedValue, useAnimatedStyle, useReducedMotion, withTiming } from "react-native-reanimated";

import { AppText } from "@/src/components/ui";
import { togglePreview, usePreview, usePreviewProgress } from "@/src/components/shop/preview";
import { previewWindowFor, previewWindowLabel } from "@/src/data/shopPricing";
import { duration, easing, scale, useCrossfade, usePressScale } from "@/src/motion";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";
import type { Listing, ListingArtwork, ListingType } from "@/src/types/shop";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const haptic = () => {
  if (Platform.OS !== "web") void Haptics.selectionAsync().catch(() => undefined);
};

/** Pressable that scales to 0.97 while held (no tween while held) and settles on release. */
export function PressableScale({ style, children, onPressIn, onPressOut, ...rest }: Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle> }) {
  const press = usePressScale();
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => { press.onPressIn(); onPressIn?.(e); }}
      onPressOut={(e) => { press.onPressOut(); onPressOut?.(e); }}
      style={[style, press.style]}
    >
      {children}
    </AnimatedPressable>
  );
}

export const TYPE_ICON: Record<ListingType, keyof typeof MaterialCommunityIcons.glyphMap> = {
  beat: "music-note",
  acapella: "microphone-variant",
  loop: "sync",
  sample_pack: "package-variant-closed",
  drum_kit: "album",
  midi_kit: "piano",
  preset: "knob",
  service: "account-wrench-outline",
};

/** Flat artwork tile: one fill, a quiet ink motif and the product type glyph. No gradient. */
export function ListingArt({ artwork, type, size, style, rounded = radius.md }: { artwork: ListingArtwork; type: ListingType; size?: number; style?: StyleProp<ViewStyle>; rounded?: number }) {
  const dims = size ? { width: size, height: size } : null;
  const glyph = size ? Math.max(18, Math.round(size * 0.34)) : 56;
  return (
    <View style={[styles.art, { backgroundColor: artwork.color, borderRadius: rounded }, dims, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Motif artwork={artwork} />
      <MaterialCommunityIcons name={TYPE_ICON[type]} size={glyph} color={artwork.ink} />
    </View>
  );
}

function Motif({ artwork }: { artwork: ListingArtwork }) {
  const ink = artwork.ink;
  switch (artwork.motif) {
    case 0:
      return (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          {[1.5, 1.15, 0.8].map((f) => (
            <View key={f} style={[styles.ring, { borderColor: ink, width: `${f * 70}%`, aspectRatio: 1 }]} />
          ))}
        </View>
      );
    case 1:
      return (
        <View style={[StyleSheet.absoluteFill, styles.bars]}>
          {[0.3, 0.55, 0.8, 0.45, 0.65, 0.35, 0.9, 0.5, 0.25, 0.6].map((h, i) => (
            <View key={i} style={[styles.bar, { backgroundColor: ink, height: `${h * 60}%` }]} />
          ))}
        </View>
      );
    case 2:
      return <View style={[styles.slab, { backgroundColor: ink }]} />;
    default:
      return (
        <View style={[StyleSheet.absoluteFill, styles.dots]}>
          {Array.from({ length: 25 }).map((_, i) => (
            <View key={i} style={[styles.dot, { backgroundColor: ink }]} />
          ))}
        </View>
      );
  }
}

/**
 * Preview play button: plays only the producer's preview window (one preview at a time across the
 * Shop), crossfades play and pause glyphs, and draws a thin ring that fills as the window plays.
 */
export function PlayButton({ listing, size = 36, tone = "panel", testID }: { listing: Listing; size?: number; tone?: "panel" | "volt"; testID?: string }) {
  const { active, playing } = usePreview(listing.id);
  const progress = usePreviewProgress(listing.id);
  const fade = useCrossfade(playing);
  const press = usePressScale();
  const volt = tone === "volt";
  const glyph = Math.round(size * 0.5);
  const tint = volt ? color.onPrimary : color.text;
  const win = previewWindowFor(listing);
  if (!win) return null;
  const range = previewWindowLabel(win.startSec, win.lengthSec).replace(/^Preview /, "");
  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={playing ? `Pause preview of ${listing.title}` : `Play preview of ${listing.title}`}
      accessibilityHint={`Plays ${range}`}
      accessibilityState={{ selected: playing }}
      hitSlop={Math.max(0, (layout.minTouch - size) / 2)}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      onPress={() => { haptic(); togglePreview(listing); }}
      style={[styles.play, { width: size, height: size, borderRadius: size / 2, backgroundColor: volt ? color.primary : color.panel }, press.style]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.offStyle]}>
        <Ionicons name="play" size={glyph} color={tint} style={styles.playNudge} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.onStyle]}>
        <Ionicons name="pause" size={glyph} color={tint} />
      </Animated.View>
      {active ? <ProgressRing progress={progress} size={size} stroke={2} tint={volt ? color.onPrimary : color.primary} /> : null}
    </AnimatedPressable>
  );
}

/**
 * Thin circular progress (0..1) without SVG: two half masks, each revealing a rotating half ring.
 * The right half fills over the first 50%, the left half over the second.
 */
export function ProgressRing({ progress, size, stroke, tint }: { progress: SharedValue<number>; size: number; stroke: number; tint: string }) {
  const half = size / 2;
  const ring = { width: size, height: size, borderRadius: half, borderWidth: stroke };
  const right = useAnimatedStyle(() => {
    const p = Math.min(Math.max(progress.value, 0), 0.5);
    return { transform: [{ rotate: `${45 + p * 360}deg` }] };
  });
  const left = useAnimatedStyle(() => {
    const p = Math.min(Math.max(progress.value - 0.5, 0), 0.5);
    return { opacity: progress.value > 0.5 ? 1 : 0, transform: [{ rotate: `${45 + p * 360}deg` }] };
  });
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* Right mask shows the first half: a left semicircle (bottom and left borders) rotating into view. */}
      <View style={[styles.ringMask, { left: half, width: half, height: size }]}>
        <Animated.View style={[ring, { position: "absolute", left: -half, borderColor: color.transparent, borderBottomColor: tint, borderLeftColor: tint }, right]} />
      </View>
      {/* Left mask shows the second half: a right semicircle (top and right borders) rotating into view. */}
      <View style={[styles.ringMask, { left: 0, width: half, height: size }]}>
        <Animated.View style={[ring, { position: "absolute", left: 0, borderColor: color.transparent, borderTopColor: tint, borderRightColor: tint }, left]} />
      </View>
    </View>
  );
}

/** On/off switch whose knob slides with ease-in-out and stretches 12% while held. */
export function Toggle({ value, onChange, label, hint, testID, disabled = false }: { value: boolean; onChange: (next: boolean) => void; label: string; hint?: string; testID?: string; disabled?: boolean }) {
  const [held, setHeld] = useState(false);
  const reduce = useReducedMotion();
  const knob = useAnimatedStyle(() => ({
    transform: [
      { translateX: withTiming(value ? 20 : 0, { duration: reduce ? 0 : duration.fast, easing: easing.move }) },
      { scaleX: withTiming(held && !reduce ? scale.knobStretch : 1, { duration: duration.instant, easing: easing.enter }) },
    ],
  }), [value, held, reduce]);
  const track = useAnimatedStyle(() => ({
    backgroundColor: withTiming(value ? color.primary : color.divider, { duration: reduce ? 0 : duration.fast }),
  }), [value, reduce]);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPressIn={() => setHeld(true)}
      onPressOut={() => setHeld(false)}
      onPress={() => { haptic(); onChange(!value); }}
      style={[styles.toggleRow, disabled && styles.disabled]}
    >
      <View style={styles.toggleText}>
        <AppText variant="bodyStrong">{label}</AppText>
        {hint ? <AppText variant="meta" tone="secondary">{hint}</AppText> : null}
      </View>
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.knob, { backgroundColor: value ? color.onPrimary : color.text }, knob]} />
      </Animated.View>
    </Pressable>
  );
}

/** Header cart button with a count. */
export function CartButton({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <Pressable
      testID="shop-cart-button"
      accessibilityRole="button"
      accessibilityLabel={count ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart, empty"}
      onPress={onPress}
      style={({ pressed }) => [styles.iconTarget, pressed && styles.pressed]}
    >
      <Ionicons name="bag-outline" size={24} color={color.text} />
      {count > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function SectionTitle({ title, action, onAction, testID }: { title: string; action?: string; onAction?: () => void; testID?: string }) {
  return (
    <View style={styles.section}>
      <AppText variant="heading" style={styles.flex}>{title}</AppText>
      {action && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" accessibilityLabel={`${action}: ${title}`} hitSlop={12} testID={testID} style={styles.sectionAction}>
          <AppText variant="meta" tone="secondary">{action}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Quiet metadata pill (BPM, key, genre). */
export function MetaChip({ icon, label }: { icon?: keyof typeof Ionicons.glyphMap; label: string }) {
  return (
    <View style={styles.meta}>
      {icon ? <Ionicons name={icon} size={13} color={color.textSecondary} /> : null}
      <AppText variant="meta" tone="secondary">{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  art: { overflow: "hidden", alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", borderWidth: 1, borderRadius: 999, opacity: 0.18 },
  bars: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingHorizontal: "8%", opacity: 0.16 },
  bar: { width: "6%", borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  slab: { position: "absolute", width: "140%", height: "38%", opacity: 0.14, transform: [{ rotate: "-24deg" }] },
  dots: { flexDirection: "row", flexWrap: "wrap", alignContent: "space-around", justifyContent: "space-around", padding: "8%", opacity: 0.2 },
  dot: { width: "6%", aspectRatio: 1, borderRadius: 99, margin: "7%" },
  play: { alignItems: "center", justifyContent: "center" },
  playNudge: { marginLeft: 2 },
  ringMask: { position: "absolute", top: 0, overflow: "hidden" },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: layout.minTouch, paddingVertical: spacing.xs },
  toggleText: { flex: 1, gap: 2 },
  track: { width: 48, height: 28, borderRadius: 14, padding: 3, justifyContent: "center" },
  knob: { width: 22, height: 22, borderRadius: 11 },
  disabled: { opacity: 0.45 },
  iconTarget: { minWidth: layout.minTouch, minHeight: layout.minTouch, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.6 },
  badge: { position: "absolute", top: 6, right: 4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: color.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  badgeText: { ...textStyles.count, color: color.onPrimary },
  section: { flexDirection: "row", alignItems: "center", minHeight: layout.minTouch, paddingHorizontal: layout.gutter },
  sectionAction: { minHeight: layout.minTouch, justifyContent: "center", paddingLeft: spacing.md },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.sm + 2, height: 28, borderRadius: radius.pill, backgroundColor: color.panel },
});
