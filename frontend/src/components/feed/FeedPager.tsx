import React, { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Platform, RefreshControl, StyleSheet, ViewToken } from "react-native";
import Animated, { SharedValue, useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";

import { useScrollToTopOnTabPress } from "@/src/navigation/useScrollToTopOnTabPress";
import type { Post } from "@/src/contracts/m1";
import { color } from "@/src/theme";

export interface FeedPagerRenderInfo {
  height: number;
  index: number;
  /** How far the pager has scrolled, in posts. A card at `index` fills the screen when they match. */
  scroll: SharedValue<number>;
  /** Freeze vertical paging while a horizontal gesture runs. */
  setGestureLock: (locked: boolean) => void;
}

interface FeedPagerProps {
  posts: Post[];
  height: number;
  renderPost: (post: Post, info: FeedPagerRenderInfo) => React.ReactElement;
  /** Anything the cards read that is not in `posts`; changing it re-renders visible cards. */
  extraData?: unknown;
  onActiveChange?: (post: Post | null) => void;
  onEndReached?: () => void;
  /** False for the tab that is out of view. Tapping Home only scrolls the one people are on. */
  selected?: boolean;
  /** Pull down on the first post to read the feed again. */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Keeps the refresh spinner clear of the tabs. */
  refreshOffset?: number;
  /** The post the viewer just made. The pager goes back to the top to show it. */
  newPostId?: string;
}

// Full-height pager: one post per vertical swipe, never skipping, with the active post reported
// for playback. Presentation only, so other screens can reuse it. Paging stays at 60 fps by
// keeping a small render window (the active post and one either side), fixed item layout and
// memoised cards; the gesture lock freezes paging while a hold is in progress.
export function FeedPager({ posts, height, renderPost, extraData, onActiveChange, onEndReached, selected = true, onRefresh, refreshing = false, refreshOffset = 0, newPostId }: FeedPagerProps) {
  const [locked, setLocked] = useState(false);
  const notify = useRef(onActiveChange);
  notify.current = onActiveChange;

  // FlatList forbids changing this array between renders, so it is created exactly once.
  const viewability = useRef([
    {
      viewabilityConfig: { itemVisiblePercentThreshold: 80 },
      onViewableItemsChanged: ({ viewableItems }: { viewableItems: ViewToken[] }) => {
        const first = viewableItems.find((token) => token.isViewable)?.item as Post | undefined;
        if (first) notify.current?.(first);
      },
    },
  ]).current;

  const listRef = useRef<FlatList<Post>>(null);

  // Tapping Home on Home returns to the newest post.
  useScrollToTopOnTabPress(() => selected && listRef.current?.scrollToOffset({ offset: 0, animated: true }));

  const shownPost = useRef(newPostId);
  useEffect(() => {
    if (!newPostId || shownPost.current === newPostId) return;
    shownPost.current = newPostId;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [newPostId]);

  const scroll = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => { scroll.value = event.contentOffset.y / height; }, [height]);

  const setGestureLock = useCallback((value: boolean) => setLocked(value), []);

  return (
    <Animated.FlatList
      ref={listRef}
      data={posts}
      extraData={extraData}
      onScroll={onScroll}
      scrollEventThrottle={16}
      keyExtractor={(post) => post.id}
      style={styles.list}
      pagingEnabled
      // iOS pages by itself, with its own feel, as long as no snap interval is set: that replaces
      // paging with a harder snap. Android needs the interval to move one post at a time.
      snapToInterval={Platform.OS === "ios" ? undefined : height}
      snapToAlignment="start"
      decelerationRate="fast"
      disableIntervalMomentum
      // Rubber band past the first and last post (iOS bounce, Android stretch overscroll).
      bounces
      alwaysBounceVertical
      overScrollMode="always"
      scrollEnabled={!locked}
      showsVerticalScrollIndicator={false}
      getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
      viewabilityConfigCallbackPairs={viewability}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} progressViewOffset={refreshOffset} tintColor={color.artText} /> : undefined}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      initialNumToRender={2}
      maxToRenderPerBatch={2}
      // No removeClippedSubviews: with a three-page window it saves nothing, and on Android it detaches
      // the neighbouring VideoView, whose surface then has to be rebuilt mid-swipe.
      windowSize={3}
      renderItem={({ item, index }) => renderPost(item, { height, index, scroll, setGestureLock })}
      testID="feed-pager"
    />
  );
}

const styles = StyleSheet.create({ list: { flex: 1 } });
