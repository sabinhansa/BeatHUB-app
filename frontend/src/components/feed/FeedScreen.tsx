import { setAudioModeAsync } from "expo-audio";
import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, AppState, Share, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CommentsSheet } from "@/src/components/feed/CommentsSheet";
import { FEED_LANES, FeedLanes, FeedTab } from "@/src/components/feed/FeedLanes";
import { FeedPager } from "@/src/components/feed/FeedPager";
import { AppText, Button } from "@/src/components/ui";
import { FeedPostCard, HubSource, LikeSource } from "@/src/components/feed/FeedPostCard";
import { FeedEmpty, FeedError, FeedLoading } from "@/src/components/feed/FeedStates";
import { PostHubSheet } from "@/src/components/feed/PostHubSheet";
import type { Post } from "@/src/contracts/m1";
import * as focus from "@/src/feed/focus";
import { audiblePost, feedPlayer } from "@/src/feed/playback";
import { shareMessage } from "@/src/feed/postText";
import { feedSwipeOutcome, swipeTarget } from "@/src/feed/swipe";
import { useLivePreview } from "@/src/feed/useLivePreview";
import { useReduceMotion } from "@/src/hooks/useAccessibilitySettings";
import { useFeedLane } from "@/src/hooks/useFeedLane";
import { duration, easing, exit, rubberBand, spring } from "@/src/motion";
import { useData } from "@/src/store/DataContext";
import { color, feedLayout, spacing } from "@/src/theme";

interface FeedScreenProps {
  /** False while another tab or screen is on top, so the preview stops. */
  focused?: boolean;
  /** Override the bottom safe-area padding. Inside the tab bar, pass 0: the bar owns that inset. */
  bottomInset?: number;
  initialLane?: FeedTab;
  /** The hub's Open details action. The route layer passes navigation in. */
  onOpenDetails?: (postId: string) => void;
  /** A creator's name or avatar: their public profile. */
  onOpenProfile?: (profileId: string) => void;
  /** Details for a demo post (demo detail). Falls back to `onOpenDetails` when absent. */
  onOpenDemo?: (postId: string) => void;
  /** A post's product chip and Shop action: the Shop listing for a listing id. */
  onOpenProduct?: (listingId: string) => void;
  /** Rail Share sends the post in a BeatHUB chat (Messages). Without it, the system share sheet opens. */
  onShareInChat?: (post: Post) => void;
  /**
   * A left swipe from the right edge opens your Profile. Without it, an edge swipe counts as an
   * ordinary swipe between the feed tabs.
   */
  onSwipeToProfile?: () => void;
}

/** A horizontal drag has to travel this far before it takes over from taps and the pager. */
const SWIPE_ACTIVE_X = 20;
/** Moving this far vertically first hands the touch to the pager. */
const SWIPE_FAIL_Y = 15;
/** The bottom strip (scrub line and copy) keeps its own horizontal gestures. */
const SWIPE_BOTTOM_EXCLUDE = 56;
/** How much of the finger's travel the feed follows, toward a destination and toward nothing. */
const FOLLOW = 0.5;
const FOLLOW_NOWHERE = 0.3;
/** Where the next tab's posts start their slide in, as a share of the width. */
const ENTER_FROM = 0.25;

interface HubState {
  id: string;
  open: boolean;
  /** Short confirmation shown (and announced) inside the hub after an action. */
  status: string | null;
}

function announce(message: string) {
  void AccessibilityInfo.announceForAccessibility(message);
}

/** Keeps the app's foreground state, so the feed pauses when the app goes to the background. */
function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => setActive(next === "active"));
    return () => sub.remove();
  }, []);
  return active;
}

/**
 * Artist Home: the TikTok-style feed. Two text tabs (For You, Following), one full-bleed post per
 * swipe, the rail and the post hub. Every read and action goes through `useData()`. Exactly one
 * post plays (its video or beat): the active one, while the feed is focused and the app is in the
 * foreground.
 */
export function FeedScreen({ focused = true, bottomInset, initialLane = "for_you", onOpenDetails, onOpenProfile, onOpenDemo, onOpenProduct, onShareInChat, onSwipeToProfile }: FeedScreenProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { withViewerState, setPostLiked, saveFromPost, unsavePost, reportPost, isReported, savedPosts, sandboxAuth, removedPostIds, commentCountFor, commentsVersion, isFollowing, getPostProduct } = useData();
  const appActive = useAppActive();
  const [lane, setLane] = useState<FeedTab>(initialLane);
  const [height, setHeight] = useState(0);
  const [width, setWidth] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pausedId, setPausedId] = useState<string | null>(null);
  const [hub, setHub] = useState<HubState | null>(null);
  const [comments, setComments] = useState<{ id: string; open: boolean } | null>(null);
  const surfaces = useRef(new Map<string, View>());
  const afterDismiss = useRef<(() => void) | null>(null);
  // Both tabs read For You; Following keeps the posts by profiles the viewer follows.
  const feed = useFeedLane("for_you");
  const following = lane === "following";

  // Following filters on the client, so it keeps paging until every page is in.
  const { hasMore, loadingMore, status: feedStatus, loadMore } = feed;
  useEffect(() => {
    if (following && hasMore && !loadingMore && feedStatus === "ready") loadMore();
  }, [feedStatus, following, hasMore, loadMore, loadingMore]);

  // Bundled media play even with the ring/silent switch on, like any social feed.
  useEffect(() => { void setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined); }, []);

  // A post the server stopped returning (taken down, blocked, muted) leaves the pager at once.
  const viewerPosts = useMemo(
    () => feed.posts
      .filter((post) => !removedPostIds.has(post.id) && (!following || isFollowing(post.author.id)))
      .map(withViewerState),
    [feed.posts, following, isFollowing, removedPostIds, withViewerState],
  );
  const byId = useMemo(() => new Map(viewerPosts.map((post) => [post.id, post])), [viewerPosts]);
  const currentActive = activeId && byId.has(activeId) ? activeId : viewerPosts[0]?.id ?? null;
  const audible = audiblePost(currentActive, pausedId, focused && appActive);

  // One player for the feed: a new active post stops the previous one before it starts.
  useEffect(() => {
    if (audible) feedPlayer.play(audible);
    else feedPlayer.stop();
  }, [audible]);
  useEffect(() => () => feedPlayer.stop(), []);

  // Live sessions play the signed preview (ticket renewed once on expiry); fixtures keep the stand-in.
  const livePreview = useLivePreview(sandboxAuth !== null, audible ? byId.get(audible) ?? null : null);

  const activeRef = useRef<string | null>(null);
  const onActiveChange = useCallback((post: Post | null) => {
    const id = post?.id ?? null;
    if (id === activeRef.current) return; // viewability can repeat the same post; only a new one counts
    activeRef.current = id;
    setActiveId(id);
    setPausedId(null); // a newly reached post always starts playing
  }, []);

  const onTogglePlay = useCallback((post: Post) => {
    setPausedId((current) => (current === post.id ? null : post.id));
  }, []);

  const onLike = useCallback((post: Post, liked: boolean, _source: LikeSource) => {
    setPostLiked(post.id, liked, () => announce(`Couldn't update the like on ${post.title}`));
    announce(liked ? `Liked ${post.title}` : `Removed like from ${post.title}`);
  }, [setPostLiked]);

  const onOpenHub = useCallback((post: Post, _source: HubSource) => {
    setHub({ id: post.id, open: true, status: null });
  }, []);

  const onOpenComments = useCallback((post: Post) => {
    setComments({ id: post.id, open: true });
  }, []);
  const closeComments = useCallback(() => setComments((current) => (current ? { ...current, open: false } : current)), []);
  const onCommentsDismissed = useCallback(() => {
    const id = comments?.id;
    setComments(null);
    if (id) focus.focusOn(surfaces.current.get(id)); // focus goes back to the post
  }, [comments?.id]);

  const savedIds = useMemo(() => new Set(savedPosts.map((beat) => beat.id)), [savedPosts]);

  const onToggleSave = useCallback((post: Post) => {
    const beatId = post.kind === "demo" ? post.beatId : post.id;
    if (savedIds.has(beatId)) {
      unsavePost(beatId);
      announce("Removed from Saved");
      return;
    }
    const { outcome } = saveFromPost(post.id);
    if (outcome === "saved") announce("Saved to Profile");
    else if (outcome !== "already_saved") announce("The source beat isn't loaded yet. Try again.");
  }, [saveFromPost, savedIds, unsavePost]);

  const onSharePost = useCallback((post: Post) => {
    if (onShareInChat) return onShareInChat(post);
    const parent = post.kind === "demo" ? feed.parentBeats[post.beatId] ?? null : null;
    Share.share({ message: shareMessage(post, parent) }).catch(() => announce("Sharing isn't available here."));
  }, [feed.parentBeats, onShareInChat]);

  const openPostDetails = useCallback((post: Post) => {
    if (post.kind === "demo" && onOpenDemo) onOpenDemo(post.id);
    else onOpenDetails?.(post.id);
  }, [onOpenDemo, onOpenDetails]);

  const registerSurface = useCallback((id: string, node: View | null) => {
    if (node) surfaces.current.set(id, node);
    else surfaces.current.delete(id);
  }, []);

  const changeLane = useCallback((next: FeedTab) => {
    activeRef.current = null;
    setActiveId(null);
    setPausedId(null);
    setLane(next);
  }, []);

  // Horizontal swipes -------------------------------------------------------------------------
  // The feed follows the finger; a committed swipe changes tab (the new posts slide in from the
  // side the finger left) or slides away to Profile. Vertical paging, taps, the hold and the scrub
  // line keep working: the swipe only takes over after a clearly horizontal move.
  const slide = useSharedValue(0);
  const dim = useSharedValue(1);
  const swipeStartX = useRef(0);
  const profileTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (profileTimer.current) clearTimeout(profileTimer.current); }, []);
  const swipeState = useRef({ lane, width, reduceMotion, onSwipeToProfile, changeLane });
  swipeState.current = { lane, width, reduceMotion, onSwipeToProfile, changeLane };
  const sheetOpen = !!hub || !!comments;

  const swipe = useMemo(() => {
    const settle = () => {
      slide.value = withSpring(0, spring.ui);
      dim.value = withTiming(1, { duration: duration.fast, easing: easing.enter });
    };
    return Gesture.Pan()
      .activeOffsetX([-SWIPE_ACTIVE_X, SWIPE_ACTIVE_X])
      .failOffsetY([-SWIPE_FAIL_Y, SWIPE_FAIL_Y])
      .hitSlop({ bottom: -SWIPE_BOTTOM_EXCLUDE })
      .enabled(!sheetOpen)
      .runOnJS(true)
      .onBegin((event) => { swipeStartX.current = event.x; })
      .onUpdate((event) => {
        const { lane: current, width: w, reduceMotion: reduce, onSwipeToProfile: toProfile } = swipeState.current;
        if (reduce) return;
        const target = swipeTarget(swipeStartX.current, w, event.translationX, current, !!toProfile);
        slide.value = target ? event.translationX * FOLLOW : rubberBand(event.translationX, w) * FOLLOW_NOWHERE;
      })
      .onEnd((event) => {
        const { lane: current, width: w, reduceMotion: reduce, onSwipeToProfile: toProfile, changeLane: change } = swipeState.current;
        const outcome = feedSwipeOutcome({ startX: swipeStartX.current, width: w, translationX: event.translationX, velocityX: event.velocityX, lane: current, profileEnabled: !!toProfile });
        if (outcome === null) return settle();
        if (outcome === "profile") {
          if (reduce || !toProfile) {
            slide.value = 0;
            toProfile?.();
            return undefined;
          }
          const out = exit(duration.fast);
          slide.value = withTiming(-w * ENTER_FROM, { duration: out, easing: easing.exit });
          dim.value = withTiming(0.4, { duration: out, easing: easing.exit });
          if (profileTimer.current) clearTimeout(profileTimer.current);
          profileTimer.current = setTimeout(() => {
            profileTimer.current = null;
            toProfile();
            // Profile covers the feed by now, so the feed is back in place when you return.
            slide.value = 0;
            dim.value = 1;
          }, out);
          return undefined;
        }
        change(outcome);
        announce(FEED_LANES.find((item) => item.key === outcome)?.label ?? "");
        if (reduce) {
          slide.value = 0;
          return undefined;
        }
        const from = event.translationX < 0 ? 1 : -1;
        slide.value = from * w * ENTER_FROM;
        dim.value = 0.4;
        slide.value = withTiming(0, { duration: duration.base, easing: easing.enter });
        dim.value = withTiming(1, { duration: duration.base, easing: easing.enter });
        return undefined;
      })
      .onFinalize((_event, success) => {
        // Cancelled (the pager or the scrub line took the touch): put the feed back.
        if (!success) settle();
      })
      .withTestId("feed-swipe");
  }, [dim, sheetOpen, slide]);

  const slideStyle = useAnimatedStyle(() => ({ opacity: dim.value, transform: [{ translateX: slide.value }] }));

  // Post hub ---------------------------------------------------------------------------------
  const hubPost = hub ? byId.get(hub.id) ?? null : null;
  const hubParent = hubPost?.kind === "demo" ? feed.parentBeats[hubPost.beatId] ?? null : null;
  const hubBeatId = hubPost ? (hubPost.kind === "demo" ? hubPost.beatId : hubPost.id) : null;
  const hubSaved = !!hubBeatId && savedPosts.some((beat) => beat.id === hubBeatId);

  const setStatus = useCallback((status: string) => {
    setHub((current) => (current ? { ...current, status } : current));
    announce(status);
  }, []);

  const closeHub = useCallback(() => setHub((current) => (current ? { ...current, open: false } : current)), []);

  const onHubDismissed = useCallback(() => {
    const id = hub?.id;
    setHub(null);
    const run = afterDismiss.current;
    afterDismiss.current = null;
    if (run) run();
    else if (id) focus.focusOn(surfaces.current.get(id)); // focus goes back to the post
  }, [hub?.id]);

  const hubActions = {
    onLike: () => { if (hubPost) onLike(hubPost, !hubPost.viewer.liked, "hub"); },
    onShare: () => {
      if (!hubPost) return;
      Share.share({ message: shareMessage(hubPost, hubParent) }).catch(() => setStatus("Sharing isn't available here."));
    },
    onSave: () => {
      if (!hubPost) return;
      const { outcome } = saveFromPost(hubPost.id);
      if (outcome === "saved") setStatus(hubPost.kind === "demo" ? "Source beat saved to Profile." : "Saved to Profile.");
      else if (outcome === "already_saved") setStatus("Already in Saved.");
      else setStatus("The source beat isn't loaded yet. Try again.");
    },
    onReport: () => {
      if (!hubPost) return;
      setStatus(
        reportPost(hubPost.id, () => setStatus("Couldn't send the report. Try again.")) === "already_reported"
          ? "Already reported."
          : "Reported. Thanks, we'll take a look.",
      );
    },
    onOpenDetails: () => {
      if (!hubPost) return;
      const target = hubPost;
      afterDismiss.current = () => openPostDetails(target);
      closeHub();
    },
  };

  const bottom = bottomInset ?? Math.max(insets.bottom, spacing.sm);
  const laneTop = insets.top;
  const scrimHeight = laneTop + feedLayout.laneRowHeight + spacing.xl;

  const content = (() => {
    if (feed.status === "loading") return <FeedLoading />;
    if (feed.status === "error") return <FeedError code={feed.errorCode} onRetry={feed.retry} />;
    if (viewerPosts.length === 0) {
      if (following && feed.hasMore) return <FeedLoading />;
      return <FeedEmpty lane={lane} onBrowse={() => changeLane("for_you")} />;
    }
    if (height === 0) return <FeedLoading />;
    return (
      <FeedPager
        listKey={lane}
        posts={viewerPosts}
        height={height}
        extraData={[audible, feed.parentBeats, reduceMotion, savedIds, commentsVersion, getPostProduct]}
        onEndReached={feed.loadMore}
        onActiveChange={onActiveChange}
        renderPost={(post, info) => (
          <FeedPostCard
            post={post}
            product={getPostProduct(post.productId) ?? null}
            height={info.height}
            bottomInset={bottom}
            active={post.id === currentActive}
            playing={audible === post.id}
            reduceMotion={reduceMotion}
            saved={savedIds.has(post.kind === "demo" ? post.beatId : post.id)}
            onTogglePlay={onTogglePlay}
            onLike={onLike}
            onOpenHub={onOpenHub}
            onOpenComments={onOpenComments}
            commentTotal={commentCountFor(post.id)}
            onToggleSave={onToggleSave}
            onShare={onSharePost}
            onOpenProduct={onOpenProduct}
            onOpenDetails={openPostDetails}
            onOpenProfile={onOpenProfile}
            onGestureLock={info.setGestureLock}
            registerSurface={registerSurface}
          />
        )}
      />
    );
  })();

  return (
    <GestureDetector gesture={swipe} touchAction="pan-y">
      <View
        style={styles.container}
        onLayout={(event) => {
          setHeight(Math.round(event.nativeEvent.layout.height));
          setWidth(Math.round(event.nativeEvent.layout.width));
        }}
        testID="artist-feed"
      >
        <Animated.View style={[styles.slide, slideStyle]} testID="feed-slide">
          {content}
        </Animated.View>
        {/* Status bar and lane labels sit on the 70% scrim, fading out below the lane row. */}
        <LinearGradient
          colors={[color.scrim, color.scrim, "rgba(0,0,0,0)"]}
          locations={[0, (laneTop + feedLayout.laneRowHeight) / scrimHeight, 1]}
          style={[styles.topScrim, { height: scrimHeight, pointerEvents: "none" }]}
          testID="feed-top-scrim"
        />
        {livePreview.state.status === "failed" && livePreview.state.postId === currentActive ? (
          <View style={[styles.previewIssue, { top: laneTop + feedLayout.laneRowHeight + spacing.sm }]} testID="feed-preview-issue">
            <AppText variant="meta" tone="secondary" accessibilityLiveRegion="polite">
              {livePreview.state.reason === "offline" ? "Can't load the preview." : "Preview unavailable."}
            </AppText>
            <Button label="Retry" variant="link" size="sm" onPress={livePreview.retry} testID="feed-preview-retry" />
          </View>
        ) : null}
        <FeedLanes top={laneTop} lane={lane} onLaneChange={changeLane} />
        <PostHubSheet
          post={hubPost}
          parentBeat={hubParent}
          visible={!!hub?.open && !!hubPost}
          saved={hubSaved}
          reported={hubPost ? isReported(hubPost.id) : false}
          status={hub?.status ?? null}
          onClose={closeHub}
          onDismissed={onHubDismissed}
          {...hubActions}
        />
        <CommentsSheet
          post={comments ? byId.get(comments.id) ?? null : null}
          visible={!!comments?.open}
          onClose={closeComments}
          onDismissed={onCommentsDismissed}
        />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.canvas },
  slide: { flex: 1 },
  previewIssue: { position: "absolute", alignSelf: "center", zIndex: 11, flexDirection: "row", alignItems: "center", gap: spacing.xs },
  topScrim: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
});
