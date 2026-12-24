import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Share, StyleSheet, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CommentsSheet } from "@/src/components/feed/CommentsSheet";
import { FeedLanes, FeedTab } from "@/src/components/feed/FeedLanes";
import { FeedPager } from "@/src/components/feed/FeedPager";
import { AppText, Button } from "@/src/components/ui";
import { FeedPostCard, HubSource, LikeSource } from "@/src/components/feed/FeedPostCard";
import { FeedEmpty, FeedError, FeedLoading } from "@/src/components/feed/FeedStates";
import { ReportSheet, ReportSubject } from "@/src/components/safety/ReportSheet";
import { PostHubSheet } from "@/src/components/feed/PostHubSheet";
import type { Post } from "@/src/contracts/m1";
import * as focus from "@/src/feed/focus";
import { shareMessage } from "@/src/feed/postText";
import { useReduceMotion } from "@/src/hooks/useAccessibilitySettings";
import { useFeedLane } from "@/src/hooks/useFeedLane";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { color, easedFade, feedLayout, scrimAlpha, spacing } from "@/src/theme";
import { useFeedPlayback } from "./useFeedPlayback";
import { useFeedSwipe } from "./useFeedSwipe";

interface FeedScreenProps {
  focused?: boolean;
  bottomInset?: number;
  initialLane?: FeedTab;
  onOpenDetails?: (postId: string) => void;
  onOpenProfile?: (profileId: string) => void;
  onOpenDemo?: (postId: string) => void;
  onOpenProduct?: (listingId: string) => void;
  onShareInChat?: (post: Post) => void;
  /** Opens the recorder on a beat (a demo records over its source beat). */
  onRecord?: (beatId: string) => void;
  onSearch?: () => void;
}

interface HubState {
  id: string;
  open: boolean;
  /** Short confirmation shown (and announced) inside the hub after an action. */
  status: string | null;
}

function announce(message: string) {
  void AccessibilityInfo.announceForAccessibility(message);
}

/** Home plays only the focused, visible post while the app is in the foreground. */
export function FeedScreen({ focused = true, bottomInset, initialLane = "for_you", onOpenDetails, onOpenProfile, onOpenDemo, onOpenProduct, onShareInChat, onRecord, onSearch }: FeedScreenProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { withViewerState, setPostLiked, saveFromPost, unsavePost, isReported, savedPosts, sandboxAuth, removedPostIds, commentCountFor, commentsVersion, isFollowing, setFollowing, getPostProduct, followingOnServer, recordSignal, recordShare } = useData();
  const { user } = useApp();
  const [lane, setLane] = useState<FeedTab>(initialLane);
  const [height, setHeight] = useState(0);
  const [width, setWidth] = useState(0);
  const [hub, setHub] = useState<HubState | null>(null);
  const [reportSubject, setReportSubject] = useState<ReportSubject | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [comments, setComments] = useState<{ id: string; open: boolean } | null>(null);
  const surfaces = useRef(new Map<string, View>());
  const afterDismiss = useRef<(() => void) | null>(null);
  const following = lane === "following";
  const drops = useFeedLane("drops");
  // A live session reads Following from the server, afresh each time the tab opens. Fixtures filter
  // Drops here by the profiles the viewer follows, and keep paging until every page is in.
  const followingFeed = useFeedLane("following", { enabled: followingOnServer && following });
  const feed = followingOnServer && following ? followingFeed : drops;
  const { hasMore, loadingMore, status: feedStatus, loadMore } = feed;
  useEffect(() => {
    if (following && !followingOnServer && hasMore && !loadingMore && feedStatus === "ready") loadMore();
  }, [feedStatus, following, followingOnServer, hasMore, loadMore, loadingMore]);

  // A post the server stopped returning (taken down, blocked, muted) leaves the pager at once.
  const viewerPosts = useMemo(
    () => feed.posts
      .filter((post) => !removedPostIds.has(post.id) && (!following || isFollowing(post.author.id)))
      .map(withViewerState),
    [feed.posts, following, isFollowing, removedPostIds, withViewerState],
  );
  const byId = useMemo(() => new Map(viewerPosts.map((post) => [post.id, post])), [viewerPosts]);
  const { currentActive, audible, livePreview, onPlayed, onActiveChange, onTogglePlay, resetPlayback } =
    useFeedPlayback(viewerPosts, byId, focused, sandboxAuth !== null, following ? "following" : "drops", ({ postId, playedMs, source }) => {
      const seconds = heardPosts.current.get(postId);
      recordSignal({ kind: "play", postId, source, playedMs, durationMs: seconds ? Math.round(seconds * 1000) : null });
    });
  // The listen is reported after the viewer has moved on, when the post may have left the list.
  const heardPosts = useRef(new Map<string, number | null>());
  for (const post of viewerPosts) heardPosts.current.set(post.id, post.audio.durationSec);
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
    Share.share({ message: shareMessage(post, parent) }).then(
      ({ action }) => { if (action === Share.sharedAction) recordShare(post.id, "system"); },
      () => announce("Sharing isn't available here."),
    );
  }, [feed.parentBeats, onShareInChat, recordShare]);

  const openPostDetails = useCallback((post: Post) => {
    if (post.kind === "demo" && onOpenDemo) onOpenDemo(post.id);
    else onOpenDetails?.(post.id);
  }, [onOpenDemo, onOpenDetails]);

  const recordOver = useCallback((post: Post) => onRecord?.(post.kind === "demo" ? post.beatId : post.id), [onRecord]);

  const onFollow = useCallback((profileId: string, next: boolean) => {
    setFollowing(profileId, next, () => announce("Couldn't update that follow. Try again."));
    announce(next ? "Following" : "Unfollowed");
  }, [setFollowing]);

  // Only the post on screen can be tapped, so it is the one whose licence page opens.
  const openProduct = useCallback((listingId: string) => {
    if (currentActive) recordSignal({ kind: "license_open", postId: currentActive, source: following ? "following" : "drops" });
    onOpenProduct?.(listingId);
  }, [currentActive, following, onOpenProduct, recordSignal]);

  const registerSurface = useCallback((id: string, node: View | null) => {
    if (node) surfaces.current.set(id, node);
    else surfaces.current.delete(id);
  }, []);

  const changeLane = useCallback((next: FeedTab) => {
    resetPlayback();
    setLane(next);
  }, [resetPlayback]);

  // Capture the visible post's author at release, before the slide animation runs.
  const creatorId = currentActive ? byId.get(currentActive)?.author.id : undefined;
  const { swipe, slideStyle } = useFeedSwipe({
    lane, width, reduceMotion, changeLane, sheetOpen: !!hub || !!comments,
    openCreator: creatorId && onOpenProfile ? () => onOpenProfile(creatorId) : undefined,
  });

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
      const { id } = hubPost;
      Share.share({ message: shareMessage(hubPost, hubParent) }).then(
        ({ action }) => { if (action === Share.sharedAction) recordShare(id, "system"); },
        () => setStatus("Sharing isn't available here."),
      );
    },
    onSave: () => {
      if (!hubPost) return;
      const { outcome } = saveFromPost(hubPost.id);
      if (outcome === "saved") setStatus(hubPost.kind === "demo" ? "Source beat saved to Profile." : "Saved to Profile.");
      else if (outcome === "already_saved") setStatus("Already in Saved.");
      else setStatus("The source beat isn't loaded yet. Try again.");
    },
    onReport: hubPost && hubPost.author.id !== user?.id ? () => {
      const { id, author } = hubPost;
      // The report sheet opens once the hub has gone: two sheets can't be up at the same time.
      afterDismiss.current = () => { setReportSubject({ type: "post", id, person: author }); setReportOpen(true); };
      closeHub();
    } : undefined,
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
        extraData={[audible, feed.parentBeats, reduceMotion, savedIds, commentsVersion, getPostProduct, isFollowing]}
        onEndReached={feed.loadMore}
        onRefresh={feed.refresh}
        refreshing={feed.refreshing}
        refreshOffset={laneTop + feedLayout.laneRowHeight}
        onActiveChange={onActiveChange}
        renderPost={(post, info) => (
          <FeedPostCard
            post={post}
            product={getPostProduct(post.productId) ?? null}
            height={info.height}
            bottomInset={bottom}
            active={post.id === currentActive}
            playing={audible === post.id}
            liveClock={sandboxAuth ? (post.id === currentActive ? livePreview.clock : null) : undefined}
            onPlayed={onPlayed}
            reduceMotion={reduceMotion}
            saved={savedIds.has(post.kind === "demo" ? post.beatId : post.id)}
            onTogglePlay={onTogglePlay}
            onLike={onLike}
            onOpenHub={onOpenHub}
            onOpenComments={onOpenComments}
            commentTotal={commentCountFor(post.id)}
            onToggleSave={onToggleSave}
            onShare={onSharePost}
            onRecord={onRecord ? recordOver : undefined}
            following={post.author.id === user?.id ? undefined : isFollowing(post.author.id)}
            onFollow={onFollow}
            onOpenProduct={onOpenProduct ? openProduct : undefined}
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
          {...easedFade([0, 0, 0], scrimAlpha(color.scrim), 0, { start: (laneTop + feedLayout.laneRowHeight) / scrimHeight })}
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
        <FeedLanes top={laneTop} lane={lane} onLaneChange={changeLane} onSearch={onSearch} />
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
        <ReportSheet
          subject={reportSubject}
          visible={reportOpen}
          onClose={() => setReportOpen(false)}
          onDismissed={() => { if (reportSubject) focus.focusOn(surfaces.current.get(reportSubject.id)); }}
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
