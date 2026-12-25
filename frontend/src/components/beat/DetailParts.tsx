import { Ionicons } from "@expo/vector-icons";
import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

import { FeedArtwork } from "@/src/components/feed/FeedArtwork";
import { AvatarPhoto } from "@/src/components/profile/AvatarPhoto";
import { AppText } from "@/src/components/ui";
import { GlideFill } from "@/src/components/ui/GlideFill";
import type { Post } from "@/src/contracts/m1";
import { priceLabel } from "@/src/data/shopPricing";
import { postAsset } from "@/src/feed/postMedia";
import { isLandscape } from "@/src/media/catalog";
import type { Listing } from "@/src/types";
import { clock, PLAYBACK_TICK_MS } from "@/src/hooks/useSimulatedPlayback";
import { duration, easing, stagger, useCrossfade, usePressScale } from "@/src/motion";
import { color, layout, numericStyle, radius, spacing, textStyles, weight } from "@/src/theme";

/**
 * Staged entrance for detail screens: index 0 is the artwork (scales up from 0.96 over the slow
 * duration), later indices rise 10 dp and fade in 45 ms apart, all with ease-out.
 */
export function useStage(index: number) {
  const reduce = useReducedMotion();
  const p = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    const delay = index === 0 ? 0 : 120 + (index - 1) * stagger.detail;
    p.value = withDelay(delay, withTiming(1, { duration: index === 0 ? duration.slow : duration.base, easing: easing.enter }));
  }, [index, p, reduce]);
  return useAnimatedStyle(() =>
    index === 0
      ? { opacity: p.value, transform: [{ scale: 0.96 + 0.04 * p.value }] }
      : { opacity: p.value, transform: [{ translateY: (1 - p.value) * 10 }] },
  );
}

/** "License from $19.99", or plain "License" when there is no paid tier to quote. */
export function licenseLabel(listing: Listing | null | undefined): string {
  const price = listing ? priceLabel(listing) : "";
  return price.startsWith("From ") ? `License from ${price.slice(5)}` : "License";
}

/** A landscape clip gets a wide hero; everything else keeps the square. */
export function isWidePost(post: Post | null | undefined): boolean {
  if (post?.video) return post.video.width > post.video.height;
  const asset = post ? postAsset(post) : null;
  return asset?.kind === "video" && isLandscape(asset);
}

interface DetailHeroProps {
  artId: string;
  /** The post's own media (video or beat over artwork). Defaults to the generated artwork. */
  media?: React.ReactNode;
  /** A landscape clip: a shorter frame that fits it, instead of a square with bars. */
  wide?: boolean;
  label: string;
  playing: boolean;
  progress: number;
  elapsed: number;
  total: number;
  playLabel: string;
  pauseLabel: string;
  onToggle: () => void;
  /** Why the sound could not play. */
  issue?: string;
  testID?: string;
}

/** Square artwork with the play control on it, then a thin progress line with the time. */
export function DetailHero({ artId, media, wide = false, label, playing, progress, elapsed, total, playLabel, pauseLabel, onToggle, issue, testID }: DetailHeroProps) {
  const stage = useStage(0);
  const controls = useStage(1);
  const press = usePressScale();
  const fade = useCrossfade(playing);
  return (
    <View style={styles.heroWrap} testID={testID}>
      <Animated.View style={[styles.art, wide && styles.artWide, stage]} accessible accessibilityRole="image" accessibilityLabel={label}>
        {media ?? <FeedArtwork id={artId} />}
        <Pressable
          onPress={onToggle}
          onPressIn={press.onPressIn}
          onPressOut={press.onPressOut}
          accessibilityRole="button"
          accessibilityLabel={playing ? pauseLabel : playLabel}
          style={styles.playTarget}
          testID={`${testID ?? "detail"}-play`}
        >
          <Animated.View style={[styles.play, press.style]}>
            <Animated.View style={[styles.stack, fade.offStyle]}>
              <Ionicons name="play" size={26} color={color.onPrimary} style={{ marginLeft: 3 }} />
            </Animated.View>
            <Animated.View style={[styles.stack, fade.onStyle]}>
              <Ionicons name="pause" size={26} color={color.onPrimary} />
            </Animated.View>
          </Animated.View>
        </Pressable>
      </Animated.View>
      <Animated.View style={[styles.progressRow, controls]}>
        <View
          style={styles.track}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Playback position"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
        >
          <GlideFill progress={progress} tickMs={PLAYBACK_TICK_MS} style={styles.fill} />
        </View>
        <Text style={styles.time}>{clock(elapsed)} / {clock(total)}</Text>
      </Animated.View>
      {issue ? <AppText variant="caption" tone="error" accessibilityRole="alert" style={styles.issue} testID={`${testID ?? "detail"}-issue`}>{issue}</AppText> : null}
    </View>
  );
}

export function MetaChips({ parts, testID }: { parts: string[]; testID?: string }) {
  return (
    <View style={styles.chips} accessible accessibilityLabel={parts.join(" · ")} testID={testID}>
      {parts.map((part) => (
        <View key={part} style={styles.chip}><Text style={styles.chipText} numberOfLines={1}>{part}</Text></View>
      ))}
    </View>
  );
}

/** The creator: avatar initial, name and handle. With `onPress` it opens their public profile. */
export function CreatorLine({ name, handle, photo, onPress }: { name: string; handle?: string; photo?: string | null; kind?: "beat" | "demo"; onPress?: () => void }) {
  const press = usePressScale();
  // One avatar style for everybody: a post is a post, whoever made it.
  const line = (
    <View style={styles.creator}>
      <View style={[styles.avatar, { backgroundColor: color.primary }]}>
        <Text style={[styles.avatarText, { color: color.onPrimary }]}>{Array.from(name.trim())[0]?.toUpperCase() ?? "?"}</Text>
        <AvatarPhoto uri={photo} />
      </View>
      <Text style={styles.creatorName} numberOfLines={1}>{name}</Text>
      {handle ? <Text style={styles.creatorHandle} numberOfLines={1}>@{handle}</Text> : null}
    </View>
  );
  if (!onPress) return line;
  return (
    <Pressable
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="button"
      accessibilityLabel={`${name}, open profile`}
      style={styles.creatorPress}
      testID="detail-creator"
    >
      <Animated.View style={press.style}>{line}</Animated.View>
    </Pressable>
  );
}

function CTAButton({ label, icon, primary, onPress, testID }: { label: string; icon: keyof typeof Ionicons.glyphMap; primary?: boolean; onPress: () => void; testID?: string }) {
  const press = usePressScale();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.ctaTarget}
      testID={testID}
    >
      <Animated.View style={[styles.cta, primary ? styles.ctaPrimary : styles.ctaSecondary, press.style]}>
        <Ionicons name={icon} size={18} color={primary ? color.onPrimary : color.text} />
        <Text style={[styles.ctaText, { color: primary ? color.onPrimary : color.text }]} numberOfLines={1}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

/**
 * The footer: License, with its starting price, and Record beside it. Without `onLicense` there is nothing to buy and Record stands alone. A video without a beat has neither. Record says the same as the feed's rail button. Thumb reach, two choices.
 */
export function DetailActions({ onLicense, onRecord, bottom, testIDPrefix, primaryLabel = "License", primaryIcon = "pricetag", secondaryLabel = "Record" }: { onLicense?: () => void; onRecord?: () => void; bottom: number; testIDPrefix: string; primaryLabel?: string; primaryIcon?: keyof typeof Ionicons.glyphMap; secondaryLabel?: string }) {
  const stage = useStage(5);
  if (!onLicense && !onRecord) return null;
  return (
    <Animated.View style={[styles.footer, { paddingBottom: bottom }, stage]}>
      {onRecord ? (
        <View style={styles.footerSecondary}>
          <CTAButton label={secondaryLabel} icon="mic-outline" onPress={onRecord} testID={`${testIDPrefix}-record`} />
        </View>
      ) : null}
      {onLicense ? (
        <View style={styles.footerPrimary}>
          <CTAButton label={primaryLabel} icon={primaryIcon} primary onPress={onLicense} testID={`${testIDPrefix}-license`} />
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  heroWrap: { paddingHorizontal: layout.gutter, gap: spacing.md },
  art: { width: "100%", maxWidth: 420, alignSelf: "center", aspectRatio: 1, borderRadius: radius.lg, overflow: "hidden", backgroundColor: color.panel },
  artWide: { aspectRatio: 16 / 10 },
  playTarget: { position: "absolute", right: spacing.md, bottom: spacing.md, minWidth: 56, minHeight: 56, alignItems: "center", justifyContent: "center" },
  play: { width: 56, height: 56, borderRadius: 28, backgroundColor: color.primary, alignItems: "center", justifyContent: "center" },
  stack: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  issue: { textAlign: "center" },
  progressRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  track: { flex: 1, height: 3, backgroundColor: color.divider, borderRadius: 2, overflow: "hidden" },
  fill: { height: 3, backgroundColor: color.text },
  time: { ...textStyles.meta, ...numericStyle, color: color.textSecondary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  chip: { height: 28, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: color.panel, justifyContent: "center" },
  chipText: { ...textStyles.meta, ...weight.medium, color: color.text },
  creatorPress: { alignSelf: "flex-start", minHeight: layout.minTouch, justifyContent: "center" },
  creator: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  avatar: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  avatarText: { ...textStyles.count, ...weight.semibold },
  creatorName: { ...textStyles.caption, ...weight.semibold, color: color.text, flexShrink: 1 },
  creatorHandle: { ...textStyles.meta, color: color.textSecondary, flexShrink: 1 },
  footer: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: layout.gutter, paddingTop: spacing.md, backgroundColor: color.canvas },
  footerSecondary: { flex: 1 },
  // Wider, so the price fits beside the action.
  footerPrimary: { flex: 1.7 },
  ctaTarget: { minHeight: 48 },
  cta: { height: 48, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingHorizontal: spacing.lg },
  ctaPrimary: { backgroundColor: color.primary },
  ctaSecondary: { backgroundColor: color.panel },
  ctaText: { ...textStyles.label, fontSize: 15 },
});
