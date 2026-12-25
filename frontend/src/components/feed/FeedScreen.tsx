import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Share, StyleSheet, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CommentsSheet } from "@/src/components/feed/CommentsSheet";
import { FEED_LANES, FeedLanes, FeedTab } from "@/src/components/feed/FeedLanes";
import { FeedPager } from "@/src/components/feed/FeedPager";
import { AppText, Button } from "@/src/components/ui";
import { PageSlot } from "@/src/components/ui/PageSlot";
import { FeedPostCard, HubSource, LikeSource } from "@/src/components/feed/FeedPostCard";
import { FeedEmpty, FeedError, FeedLoading } from "@/src/components/feed/FeedStates";
import { ReportSheet, ReportSubject } from "@/src/components/safety/ReportSheet";
import { PostHubSheet } from "@/src/components/feed/PostHubSheet";
import type { Beat, Post } from "@/src/contracts/m1";
import * as focus from "@/src/feed/focus";
import { isDevicePost } from "@/src/feed/postMedia";
import { beatIdOf, shareMessage } from "@/src/feed/postText";
import { useReduceMotion } from "@/src/hooks/useAccessibilitySettings";
import { useFeedLane } from "@/src/hooks/useFeedLane";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { color, easedFade, feedLayout, scrimAlpha, spacing } from "@/src/theme";
import { useFeedPlayback } from "./useFeedPlayback";
import { useFeedSwipe } from "./useFeedSwipe";

/** Before the other tabs are built (usePrebuiltTabs), and after the first post has started. */
const FOLLOWING_AHEAD_MS = 1000;

interface FeedScreenProps {
  focused?: boolean;
  bottomInset?: number;
  initialLane?: FeedTab;
  onOpenDetails?: (postId: string) => void;
  /** `arrived`: a swipe has already brought the profile on screen, so open it without a transition. */
  onOpenProfile?: (profileId: string, arrived?: boolean) => void;
  onOpenDemo?: (postId: string) => void;
  onOpenProduct?: (listingId: string) => void;
  onShareInChat?: (post: Post) => void;
  /** Opens the recorder on a beat (a demo records over its source beat). */
  onRecord?: (beatId: string) => void;
  /** Starts a video with this beat already in it. */
  onMakeVideo?: (beatId: string) => void;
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

/** The beat a demo or video carries, once it has loaded. */
const parentOf = (post: Post | null, parents: Record<string, Beat>) => (post?.kind === "demo" && post.beatId ? parents[post.beatId] ?? null : null);

/** Home plays only the focused, visible post while the app is in the foreground. */
export function FeedScreen({ focused = true, bottomInset, initialLane = "for_you", onOpenDetails, onOpenProfile, onOpenDemo, onOpenProduct, onShareInChat, onRecord, onMakeVideo, onSearch }: FeedScreenProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { withViewerState, setPostLiked, saveFromPost, unsavePost, isReported, savedPosts, sandboxAuth, removedPostIds, commentCountFor, commentsVersion, isFollowing, setFollowing, getPostProduct, followingOnServer, recordSignal, recordShare, newPosts } = useData();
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
  const feedOf = (tab: FeedTab) => (followingOnServer && tab === "following" ? followingFeed : drops);
  const feed = feedOf(lane);
  const { hasMore, loadingMore, status: feedStatus, loadMore } = feed;
  useEffect(() => {
    if (following && !followingOnServer && hasMore && !loadingMore && feedStatus === "ready") loadMore();
  }, [feedStatus, following, followingOnServer, hasMore, loadMore, loadingMore]);

  // A post the server stopped returning (taken down, blocked, muted) leaves the pager at once.
  const dropsPosts = useMemo(
    () => drops.posts.filter((post) => !removedPostIds.has(post.id)).map(withViewerState),
    [drops.posts, removedPostIds, withViewerState],
  );
  const followingSource = followingOnServer ? followingFeed.posts : drops.posts;
  const followingPosts = useMemo(
    () => followingSource.filter((post) => !removedPostIds.has(post.id) && isFollowing(post.author.id)).map(withViewerState),
    [followingSource, isFollowing, removedPostIds, withViewerState],
  );
  const viewerPosts = following ? followingPosts : dropsPosts;
  const byId = useMemo(() => new Map(viewerPosts.map((post) => [post.id, post])), [viewerPosts]);
  const { currentActive, pausedId, audible, livePreview, onPlayed, onActiveChange, onTogglePlay, resumeAt } =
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
    if (id) focus.focusOn(surfaces.current.get(`${lane}:${id}`)); // focus goes back to the post
  }, [comments?.id, lane]);

  const savedIds = useMemo(() => new Set(savedPosts.map((beat) => beat.id)), [savedPosts]);

  const onToggleSave = useCallback((post: Post) => {
    const beatId = beatIdOf(post);
    if (!beatId) return;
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
    const parent = parentOf(post, feed.parentBeats);
    Share.share({ message: shareMessage(post, parent) }).then(
      ({ action }) => { if (action === Share.sharedAction) recordShare(post.id, "system"); },
      () => announce("Sharing isn't available here."),
    );
  }, [feed.parentBeats, onShareInChat, recordShare]);

  const openPostDetails = useCallback((post: Post) => {
    if (post.kind === "demo" && onOpenDemo) onOpenDemo(post.id);
    else onOpenDetails?.(post.id);
  }, [onOpenDemo, onOpenDetails]);

  const recordOver = useCallback((post: Post) => { const beatId = beatIdOf(post); if (beatId) onRecord?.(beatId); }, [onRecord]);

  const onFollow = useCallback((profileId: string, next: boolean) => {
    setFollowing(profileId, next, () => announce("Couldn't update that follow. Try again."));
    announce(next ? "Following" : "Unfollowed");
  }, [setFollowing]);

  /** The tagged beat sells itself when the post carries no product of its own. */
  const beatListing = (beat: Beat | null) => {
    const listing = getPostProduct(beat?.productId);
    return listing?.type === "beat" ? listing : undefined;
  };

  // Only the post on screen can be tapped, so it is the one whose licence page opens.
  const openProduct = useCallback((listingId: string) => {
    if (currentActive) recordSignal({ kind: "license_open", postId: currentActive, source: following ? "following" : "drops" });
    onOpenProduct?.(listingId);
  }, [currentActive, following, onOpenProduct, recordSignal]);

  // A post can be in both tabs, so each tab keeps its own surfaces.
  const registerSurface = useMemo(() => {
    const register = (tab: FeedTab) => (id: string, node: View | null) => {
      if (node) surfaces.current.set(`${tab}:${id}`, node);
      else surfaces.current.delete(`${tab}:${id}`);
    };
    return { for_you: register("for_you"), following: register("following") };
  }, []);

  /** The post each tab rests on. Both keep their place while the other one is open. */
  const resting = useRef<Record<FeedTab, string | null>>({ for_you: null, following: null });
  const changeLane = useCallback((next: FeedTab) => {
    // The server's Following is read again from the top each time it opens.
    if (next === "following" && followingOnServer) resting.current.following = null;
    resumeAt(resting.current[next]);
    setLane(next);
  }, [followingOnServer, resumeAt]);
  const onLaneActive = (tab: FeedTab, post: Post | null) => {
    resting.current[tab] = post?.id ?? null;
    if (tab === lane) onActiveChange(post);
  };

  const creatorId = currentActive ? byId.get(currentActive)?.author.id : undefined;
  const { swipe, position, dragging, restingLane } = useFeedSwipe({
    lane, width, focused, reduceMotion, changeLane, sheetOpen: !!hub || !!comments,
    creatorId: onOpenProfile ? creatorId : undefined,
    openCreator: (id, arrived) => (arrived ? onOpenProfile?.(id, true) : onOpenProfile?.(id)),
  });
  // Following is built once Drops has settled, or by the first drag if that comes earlier, and then kept.
  const [followingBuilt, setFollowingBuilt] = useState(initialLane === "following");
  if (!followingBuilt && (dragging || following)) setFollowingBuilt(true);
  const settled = focused && drops.status === "ready" && height > 0;
  useEffect(() => {
    if (followingBuilt || !settled) return undefined;
    const timer = setTimeout(() => setFollowingBuilt(true), FOLLOWING_AHEAD_MS);
    return () => clearTimeout(timer);
  }, [followingBuilt, settled]);

  // Post hub ---------------------------------------------------------------------------------
  const hubPost = hub ? byId.get(hub.id) ?? null : null;
  const hubParent = parentOf(hubPost, feed.parentBeats);
  const hubBeatId = hubPost ? beatIdOf(hubPost) : null;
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
    else if (id) focus.focusOn(surfaces.current.get(`${lane}:${id}`)); // focus goes back to the post
  }, [hub?.id, lane]);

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
    onMakeVideo: hubBeatId && onMakeVideo ? () => {
      afterDismiss.current = () => onMakeVideo(hubBeatId);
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

  const lanePage = (tab: FeedTab) => {
    const source = feedOf(tab);
    const posts = tab === "following" ? followingPosts : dropsPosts;
    const selected = tab === lane;
    // The server's Following is read once it opens. Until then the page says it is loading.
    if (tab === "following" && followingOnServer && !selected && restingLane !== tab) return <FeedLoading />;
    if (source.status === "loading") return <FeedLoading />;
    if (source.status === "error") return <FeedError code={source.errorCode} onRetry={source.retry} />;
    if (posts.length === 0) {
      if (tab === "following" && source.hasMore) return <FeedLoading />;
      return <FeedEmpty lane={tab} onBrowse={() => changeLane("for_you")} />;
    }
    if (height === 0) return <FeedLoading />;
    return (
      <FeedPager
        selected={selected}
        posts={posts}
        height={height}
        extraData={[selected, currentActive, audible, pausedId, source.parentBeats, reduceMotion, savedIds, commentsVersion, getPostProduct, isFollowing]}
        onEndReached={source.loadMore}
        onRefresh={source.refresh}
        newPostId={tab === "for_you" ? newPosts[0]?.id : undefined}
        refreshing={source.refreshing}
        refreshOffset={laneTop + feedLayout.laneRowHeight}
        onActiveChange={(post) => onLaneActive(tab, post)}
        renderPost={(post, info) => (
          <FeedPostCard
            post={post}
            parentBeat={parentOf(post, source.parentBeats)}
            product={getPostProduct(post.productId) ?? beatListing(parentOf(post, source.parentBeats)) ?? null}
            height={info.height}
            index={info.index}
            scroll={info.scroll}
            bottomInset={bottom}
            active={selected && post.id === currentActive}
            playing={selected && audible === post.id}
            paused={pausedId === post.id}
            liveClock={sandboxAuth || isDevicePost(post) ? (selected && post.id === currentActive ? livePreview.clock : null) : undefined}
            onPlayed={onPlayed}
            reduceMotion={reduceMotion}
            saved={savedIds.has(beatIdOf(post) ?? "")}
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
            onOpenBeat={onOpenDetails}
            onOpenDetails={openPostDetails}
            onOpenProfile={onOpenProfile}
            onGestureLock={info.setGestureLock}
            registerSurface={registerSurface[tab]}
          />
        )}
      />
    );
  };

  return (
    <GestureDetector gesture={swipe} touchAction="pan-y">
      <View
        style={styles.container}
        onLayout={(event) => {
          // Exact, not rounded: iOS pages by the real height, and a rounded card drifts off it.
          setHeight(event.nativeEvent.layout.height);
          setWidth(event.nativeEvent.layout.width);
        }}
        testID="artist-feed"
      >
        {FEED_LANES.map(({ key }, index) => (key === "following" && !followingBuilt ? null : (
          <PageSlot key={key} index={index} position={position} width={width} selected={key === lane} fill testID={`feed-page-${key}`}>
            {lanePage(key)}
          </PageSlot>
        )))}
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
        <FeedLanes top={laneTop} lane={lane} position={position} onLaneChange={changeLane} onSearch={onSearch} />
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
          onDismissed={() => { if (reportSubject) focus.focusOn(surfaces.current.get(`${lane}:${reportSubject.id}`)); }}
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
  container: { flex: 1, overflow: "hidden", backgroundColor: color.canvas },
  previewIssue: { position: "absolute", alignSelf: "center", zIndex: 11, flexDirection: "row", alignItems: "center", gap: spacing.xs },
  topScrim: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
});
