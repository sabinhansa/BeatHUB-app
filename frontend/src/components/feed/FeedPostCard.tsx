import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { SharedValue, useAnimatedStyle } from "react-native-reanimated";

import { BeatTag } from "@/src/components/feed/BeatTag";
import { VideoOverlays } from "@/src/components/video/OverlayText";
import { FeedProgress } from "@/src/components/feed/FeedProgress";
import { AvatarPhoto } from "@/src/components/profile/AvatarPhoto";
import { PostMedia, postDuration } from "@/src/components/feed/PostMedia";
import { ProductChip } from "@/src/components/feed/ProductChip";
import { FollowPill } from "@/src/components/feed/FollowPill";
import { FeedRail, FeedRailAction, RailButtonHandle } from "@/src/components/feed/FeedRail";
import { Burst, HeartBurst } from "@/src/components/feed/HeartBurst";
import type { Beat, Post } from "@/src/contracts/m1";
import type { PlaybackClock } from "@/src/feed/clock";
import { formatCount, pluralize } from "@/src/feed/format";
import { beatIdOf, commentCount, initialOf } from "@/src/feed/postText";
import { duration, useCrossfade, useVisibility } from "@/src/motion";
import { artShadow, color, easedFade, feedLayout, hangingQuote, scrimAlpha, spacing, textStyles, veil, weight } from "@/src/theme";
import type { Listing } from "@/src/types";

export type LikeSource = "double_tap" | "button" | "accessibility" | "hub";
export type HubSource = "hold" | "more" | "comments" | "accessibility";

export interface FeedPostCardProps {
  /** Viewer-adjusted post: `viewer` and `counts` already include local likes and saves. */
  post: Post;
  /** The beat a demo was recorded on or a video carries, once known. */
  parentBeat?: Beat | null;
  /** The Shop product attached to the post (`post.productId`), when it resolves. */
  product?: Listing | null;
  height: number;
  /** The card's place in the pager, and how far the pager has scrolled, in posts. */
  index: number;
  scroll: SharedValue<number>;
  /** Space the tab bar (or the system inset) takes below the card. */
  bottomInset: number;
  active: boolean;
  playing: boolean;
  /** The viewer paused this post. A post that is only silent, because another screen is on top, shows no icon. */
  paused?: boolean;
  /** Live sessions: the shared preview player's clock on the active post, null on the others. */
  liveClock?: PlaybackClock | null;
  /** Runs each time the playing post's player has moved on. Measures how long it was heard. */
  onPlayed?: (postId: string) => void;
  reduceMotion: boolean;
  /** Whether the beat this post saves (itself, or a demo's source beat) is in Saved. */
  saved?: boolean;
  onTogglePlay: (post: Post) => void;
  onLike: (post: Post, liked: boolean, source: LikeSource) => void;
  onOpenHub: (post: Post, source: HubSource) => void;
  /** Comments on the rail opens the comments sheet. Without it, Comments falls back to the hub. */
  onOpenComments?: (post: Post) => void;
  /** Real comment total from `useData().commentCountFor`. Falls back to the derived estimate. */
  commentTotal?: number;
  onToggleSave?: (post: Post) => void;
  onShare?: (post: Post) => void;
  /** Record over this post's sound: the rail's one filled action. */
  onRecord?: (post: Post) => void;
  /** Undefined on your own posts, which have no Follow. */
  following?: boolean;
  onFollow?: (profileId: string, following: boolean) => void;
  /** The product chip opens the attached listing. */
  onOpenProduct?: (listingId: string) => void;
  /** The beat line opens the beat. */
  onOpenBeat?: (beatId: string) => void;
  onOpenDetails?: (post: Post) => void;
  /** The creator's name and avatar open their public profile. */
  onOpenProfile?: (profileId: string) => void;
  /** Freezes vertical paging while a hold or a scrub is in progress, so neither pages. */
  onGestureLock: (locked: boolean) => void;
  /** Registers the artwork surface, the post's focus target when the hub closes. */
  registerSurface: (id: string, node: View | null) => void;
}

/** Room the copy leaves for the rail: target + inset + gap. */
const RAIL_RESERVE = feedLayout.railTarget + feedLayout.railInset + feedLayout.copyRailGap;
/** Height of the scrub line's touch strip at the bottom of the card. */
const PROGRESS_TOUCH = 28;
const SHADOW = artShadow.text;
/** Eased ramp from clear to the 70% scrim, so the copy band has no visible top edge. */
const BOTTOM_FADE = easedFade([0, 0, 0], 0, scrimAlpha(color.scrim));

/**
 * Details arrive with the post, tied to the finger: the further the card is from the middle, the
 * fainter and the further behind they are, each one a little later than the one before. Reduced
 * motion keeps them still.
 */
function useArrival(index: number, scroll: SharedValue<number>, order: number, reduceMotion: boolean) {
  return useAnimatedStyle(() => {
    if (reduceMotion) return { opacity: 1, transform: [{ translateY: 0 }] };
    const away = index - Math.max(0, scroll.value);
    return {
      opacity: Math.max(0, 1 - Math.abs(away) * (ARRIVAL_FADE + order * ARRIVAL_STEP)),
      transform: [{ translateY: away * (ARRIVAL_LAG + order * ARRIVAL_LAG_STEP) }],
    };
  }, [index, order, reduceMotion]);
}
const ARRIVAL_FADE = 1.2;
const ARRIVAL_STEP = 0.3;
const ARRIVAL_LAG = 24;
const ARRIVAL_LAG_STEP = 18;

function haptic() {
  if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

/** Play/pause glyph in the middle of the artwork. Paused shows Play; resuming crossfades to Pause, which then fades away. */
function PlayGlyph({ postId, active, playing }: { postId: string; active: boolean; playing: boolean }) {
  const [flash, setFlash] = useState(false);
  const wasPlaying = useRef(playing);
  const wasActive = useRef(active);
  useEffect(() => {
    // Only a resume on the post already on screen flashes Pause. A post that just became active
    // (after a swipe) starts playing with nothing over it.
    const resumed = active && wasActive.current && playing && !wasPlaying.current;
    wasActive.current = active;
    if (resumed) {
      setFlash(true);
      const timer = setTimeout(() => setFlash(false), 450);
      wasPlaying.current = playing;
      return () => clearTimeout(timer);
    }
    wasPlaying.current = playing;
    return undefined;
  }, [active, playing]);
  const visible = active && (!playing || flash);
  const shown = useVisibility(visible, duration.fast);
  const fade = useCrossfade(playing);
  const wrap = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ scale: 0.9 + 0.1 * shown.value }] }));
  if (!active) return null;
  return (
    <View style={[styles.center, { pointerEvents: "none" }]} accessible={false} importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.playDisc, wrap]} testID={!playing ? `feed-paused-${postId}` : flash ? `feed-resumed-${postId}` : undefined}>
        <Animated.View style={[styles.stack, fade.offStyle]}>
          <Ionicons name="play" size={feedLayout.pausedGlyph + 8} color={color.artText} style={styles.playNudge} />
        </Animated.View>
        <Animated.View style={[styles.stack, fade.onStyle]}>
          <Ionicons name="pause" size={feedLayout.pausedGlyph + 8} color={color.artText} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/**
 * One full-bleed post. Artwork is the hero; copy sits on the 70% bottom scrim and the rail on the
 * right. Gestures live on the artwork: single tap plays or pauses, double tap likes (never
 * un-likes) with a heart that arcs into the Like button, a 450 ms hold opens the post hub. They are
 * exclusive, so one touch produces one outcome. Vertical swipes page the list; the bottom line
 * scrubs.
 */
function FeedPostCardBase({
  post,
  parentBeat = null,
  product = null,
  height,
  index,
  scroll,
  bottomInset,
  active,
  playing,
  paused = !playing,
  liveClock,
  onPlayed,
  reduceMotion,
  saved = false,
  onTogglePlay,
  onLike,
  onOpenHub,
  onOpenComments,
  commentTotal,
  onToggleSave,
  onShare,
  onRecord,
  following,
  onFollow,
  onOpenProduct,
  onOpenBeat,
  onOpenDetails,
  onOpenProfile,
  onGestureLock,
  registerSurface,
}: FeedPostCardProps) {
  const { liked } = post.viewer;
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [likeAnchor, setLikeAnchor] = useState<{ x: number; y: number } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [clock, setClock] = useState<PlaybackClock | null>(null);
  useEffect(() => {
    if (!clock || !playing || !onPlayed) return undefined;
    let last = clock.getTime();
    return clock.subscribe((sec) => {
      if (sec !== last) onPlayed(post.id);
      last = sec;
    });
  }, [clock, onPlayed, playing, post.id]);
  const likeButton = useRef<RailButtonHandle>(null);
  const burstKey = useRef(0);

  useEffect(() => { if (!active) setExpanded(false); }, [active]);

  // Gesture callbacks are built once per post; they read live values through this ref.
  const latest = useRef({ post, liked, onTogglePlay, onLike, onOpenHub, onGestureLock });
  latest.current = { post, liked, onTogglePlay, onLike, onOpenHub, onGestureLock };

  const likeFromDoubleTap = (x: number, y: number) => {
    burstKey.current += 1;
    const key = burstKey.current;
    setBursts((current) => [...current.slice(-3), { key, x, y, tilt: ((key * 37) % 30) - 15 }]);
    const { post: current, liked: isLiked, onLike: like } = latest.current;
    haptic();
    if (isLiked) return; // a double tap only ever adds a like; the rail button undoes it
    like(current, true, "double_tap");
  };

  const gesture = useMemo(() => {
    const hold = Gesture.LongPress()
      .minDuration(feedLayout.holdMs)
      .maxDistance(10)
      .runOnJS(true)
      // Lock paging only once the hold is recognised (finger still for 450 ms). Locking on touch-down
      // flipped scrollEnabled off at the start of every swipe, and depending on when that JS update
      // landed the native scroll gesture was cancelled, so some swipes needed a second try.
      .onStart(() => {
        latest.current.onGestureLock(true);
        haptic();
        latest.current.onOpenHub(latest.current.post, "hold");
      })
      .onFinalize(() => latest.current.onGestureLock(false))
      .withTestId(`feed-hold-${post.id}`);
    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDelay(feedLayout.doubleTapMs)
      .maxDistance(24)
      .runOnJS(true)
      .onEnd((event, success) => {
        if (success) likeFromDoubleTap(event.x, event.y);
      })
      .withTestId(`feed-double-tap-${post.id}`);
    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .maxDistance(10) // a swipe never also counts as a tap
      .runOnJS(true)
      .onEnd((_event, success) => {
        if (success) latest.current.onTogglePlay(latest.current.post);
      })
      .withTestId(`feed-single-tap-${post.id}`);
    // Hold wins over taps, and a double tap wins over a single tap: one touch, one outcome.
    return Gesture.Exclusive(hold, doubleTap, singleTap);
  }, [post.id]);

  const surfaceRef = useCallback((node: View | null) => registerSurface(post.id, node), [post.id, registerSurface]);
  const onBurstDone = useCallback((key: number) => setBursts((current) => current.filter((burst) => burst.key !== key)), []);
  const onBurstLand = useCallback(() => likeButton.current?.pulse(), []);

  // A post reads as its caption; posts without one (older sandbox posts) fall back to their title.
  const caption = post.caption?.trim() || post.title;
  const artId = beatIdOf(post) ?? post.id;
  const hasBeat = beatIdOf(post) !== null;
  const comments = commentTotal ?? commentCount(post);

  const settleCreator = useArrival(index, scroll, 0, reduceMotion);
  const settleProduct = useArrival(index, scroll, 1, reduceMotion);
  const settleCaption = useArrival(index, scroll, 2, reduceMotion);
  const settleRail = useArrival(index, scroll, 1, reduceMotion);

  const onSurfaceAction = (event: { nativeEvent: { actionName: string } }) => {
    switch (event.nativeEvent.actionName) {
      case "activate": return onTogglePlay(post);
      case "like": return onLike(post, !liked, "accessibility");
      case "more": return onOpenHub(post, "accessibility");
      default: return undefined;
    }
  };

  const actions: FeedRailAction[] = [
    {
      key: "like",
      icon: "heart-outline",
      activeIcon: "heart",
      label: "Like",
      accessibilityValue: pluralize(post.counts.likes, "like"),
      caption: formatCount(post.counts.likes),
      active: liked,
      activeColor: color.like,
      onPress: () => onLike(post, !liked, "button"),
      testID: `feed-like-${post.id}`,
    },
    {
      key: "comments",
      icon: "chatbubble-ellipses-outline",
      label: "Comments",
      accessibilityValue: pluralize(comments, "comment"),
      accessibilityHint: onOpenComments ? "Opens the comments" : "Opens the post's details and actions",
      caption: formatCount(comments),
      onPress: () => (onOpenComments ? onOpenComments(post) : onOpenHub(post, "comments")),
      testID: `feed-comments-${post.id}`,
    },
    // Saving and recording are about the beat, so a video without one offers neither.
    ...(hasBeat ? [{
      key: "save",
      icon: "bookmark-outline",
      activeIcon: "bookmark",
      label: "Save",
      active: saved,
      activeColor: color.keep,
      caption: saved ? "Saved" : "Save",
      onPress: () => onToggleSave?.(post),
      testID: `feed-save-${post.id}`,
    } as const] : []),
    {
      key: "share",
      icon: "arrow-redo-outline",
      label: "Share",
      caption: "Share",
      onPress: () => onShare?.(post),
      testID: `feed-share-${post.id}`,
    },
  ];
  // Buying lives on the product chip, so the rail's filled action is the thing only BeatHUB does.
  if (onRecord && hasBeat) {
    actions.push({
      key: "record",
      icon: "mic",
      label: "Record",
      accessibilityHint: "Opens the recorder with this post's sound",
      caption: "Record",
      emphasis: true,
      onPress: () => onRecord(post),
      testID: `feed-record-${post.id}`,
    });
  }

  const copyBottom = bottomInset + PROGRESS_TOUCH + spacing.xs;

  return (
    <View style={[styles.card, { height }]} testID={`feed-card-${post.id}`}>
      <PostMedia post={post} playing={playing} artId={artId} onClock={setClock} liveClock={liveClock} />

      {post.video && post.overlays?.length ? <VideoOverlays overlays={post.overlays} testID={`feed-overlays-${post.id}`} /> : null}

      {/* The artwork is the gesture surface and the post's accessible Play / Pause control. */}
      {/* touchAction (web only) keeps vertical scrolling native so paging still works from the artwork. */}
      <GestureDetector gesture={gesture} touchAction="pan-y">
        <View
          ref={surfaceRef}
          style={StyleSheet.absoluteFill}
          collapsable={false}
          accessible
          accessibilityRole="button"
          accessibilityLabel={`${playing ? "Pause" : "Play"} post by ${post.author.displayName}`}
          accessibilityHint="Double tap to like, hold for more actions"
          accessibilityState={{ selected: playing }}
          accessibilityActions={[
            { name: "activate", label: playing ? "Pause preview" : "Play preview" },
            { name: "like", label: liked ? "Unlike" : "Like" },
            { name: "more", label: "More actions" },
          ]}
          onAccessibilityAction={onSurfaceAction}
          testID={`feed-surface-${post.id}`}
        />
      </GestureDetector>

      <PlayGlyph postId={post.id} active={active} playing={!paused} />

      {/* Copy on the 70% bottom scrim. */}
      <View style={[styles.bottom, { pointerEvents: "box-none" }]}>
        <LinearGradient {...BOTTOM_FADE} style={[styles.fade, { pointerEvents: "none" }]} />
        <View style={[styles.copy, { paddingBottom: copyBottom, pointerEvents: "box-none" }]} testID={`feed-copy-${post.id}`}>
          <View style={styles.head}>
            {/* The creator opens their profile (lane U); the title opens the post details. */}
            <Pressable
              onPress={() => (onOpenProfile ? onOpenProfile(post.author.id) : onOpenDetails?.(post))}
              accessibilityRole="button"
              accessibilityLabel={`${post.author.displayName}, open profile`}
              hitSlop={{ top: 10, bottom: 6, right: 12 }}
              style={styles.creatorPress}
              testID={`feed-profile-${post.id}`}
            >
              <Animated.View style={[styles.creatorRow, settleCreator]}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{initialOf(post.author.displayName)}</Text>
                  {liveClock !== undefined ? <AvatarPhoto uri={post.author.avatar?.url} /> : null}
                </View>
                <Text style={[styles.creator, SHADOW]} numberOfLines={1} testID={`feed-creator-${post.id}`}>{post.author.displayName}</Text>
              </Animated.View>
            </Pressable>
            {onFollow && following !== undefined ? (
              <Animated.View style={settleCreator}>
                <FollowPill
                  name={post.author.displayName}
                  following={following}
                  active={active}
                  onChange={(next) => onFollow(post.author.id, next)}
                  testID={`feed-follow-${post.id}`}
                />
              </Animated.View>
            ) : null}
          </View>

          {product ? (
            <Animated.View style={settleProduct}>
              <ProductChip listing={product} onPress={onOpenProduct} testID={`feed-product-${post.id}`} />
            </Animated.View>
          ) : null}

          {/* A listing of this very beat already names it. */}
          {parentBeat && !(product?.type === "beat" && product.id === parentBeat.productId) ? (
            <Animated.View style={settleProduct}>
              <BeatTag beat={parentBeat} onPress={onOpenBeat ? (beat) => onOpenBeat(beat.id) : undefined} testID={`feed-beat-${post.id}`} />
            </Animated.View>
          ) : null}

          <Animated.View style={[styles.captionRow, settleCaption]}>
            <Pressable
              onPress={() => onOpenDetails?.(post)}
              accessibilityRole="button"
              accessibilityLabel={[post.author.displayName, caption, ...(post.overlays ?? []).map((overlay) => overlay.text)].join(". ")}
              accessibilityHint="Opens details"
              style={styles.captionPress}
              testID={`feed-open-${post.id}`}
            >
              <Text style={[styles.caption, SHADOW, hangingQuote(caption, styles.caption.fontSize ?? 14)]} numberOfLines={expanded ? 6 : 2} testID={`feed-caption-${post.id}`}>{caption}</Text>
            </Pressable>
            {caption.length > 88 ? (
              <Pressable
                onPress={() => setExpanded((value) => !value)}
                accessibilityRole="button"
                accessibilityLabel={expanded ? "Show less" : "Show more"}
                hitSlop={12}
                testID={`feed-caption-more-${post.id}`}
              >
                <Text style={[styles.more, SHADOW]}>{expanded ? "less" : "more"}</Text>
              </Pressable>
            ) : null}
          </Animated.View>
        </View>
      </View>

      <FeedRail
        actions={actions}
        bottom={copyBottom}
        style={settleRail}
        likeRef={likeButton}
        onLikeAnchor={setLikeAnchor}
        testID={`feed-rail-${post.id}`}
      />

      {bursts.map((burst) => (
        <HeartBurst key={burst.key} burst={burst} target={likeAnchor} reduceMotion={reduceMotion} onLand={onBurstLand} onDone={onBurstDone} />
      ))}

      {active ? (
        <FeedProgress
          postId={post.id}
          title={`the post by ${post.author.displayName}`}
          clock={clock}
          durationSec={postDuration(post)}
          bottom={bottomInset}
          reduceMotion={reduceMotion}
          onGestureLock={onGestureLock}
        />
      ) : null}
    </View>
  );
}

export const FeedPostCard = memo(FeedPostCardBase);

const styles = StyleSheet.create({
  card: { width: "100%", overflow: "hidden", backgroundColor: color.canvas },
  center: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  playDisc: { width: 72, height: 72, borderRadius: 36, backgroundColor: veil, alignItems: "center", justifyContent: "center" },
  stack: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  playNudge: { marginLeft: 4 },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0 },
  fade: { height: feedLayout.scrimFade * 2 },
  copy: { backgroundColor: color.scrim, paddingLeft: feedLayout.copyInset, paddingRight: RAIL_RESERVE, gap: spacing.sm },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md, alignSelf: "stretch" },
  creatorPress: { flexShrink: 1, minWidth: 0 },
  creatorRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  avatar: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: color.primary },
  avatarText: { ...textStyles.count, ...weight.semibold, color: color.onPrimary },
  creator: { ...textStyles.bodyStrong, color: color.artText, flexShrink: 1 },
  captionRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.xs },
  captionPress: { flexShrink: 1 },
  caption: { ...textStyles.body, color: color.artText },
  more: { ...textStyles.caption, ...weight.semibold, color: color.artTextSecondary },
});
