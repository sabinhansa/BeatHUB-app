import React, { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, ViewToken } from "react-native";

import { useScrollToTopOnTabPress } from "@/src/navigation/useScrollToTopOnTabPress";
import type { Post } from "@/src/contracts/m1";
import { color } from "@/src/theme";

export interface FeedPagerRenderInfo {
  active: boolean;
  height: number;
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
  listKey: string;
  /** Pull down on the first post to read the feed again. */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Keeps the refresh spinner clear of the tabs. */
  refreshOffset?: number;
}

// Full-height pager: one post per vertical swipe, never skipping, with the active post reported
// for playback. Presentation only, so other screens can reuse it. Paging stays at 60 fps by
// keeping a small render window (the active post and one either side), fixed item layout and
// memoised cards; the gesture lock freezes paging while a hold is in progress.
export function FeedPager({ posts, height, renderPost, extraData, onActiveChange, onEndReached, listKey, onRefresh, refreshing = false, refreshOffset = 0 }: FeedPagerProps) {
  const [activeId, setActiveId] = useState<string | null>(posts[0]?.id ?? null);
  const [locked, setLocked] = useState(false);
  const postsRef = useRef(posts);
  postsRef.current = posts;
  const notify = useRef(onActiveChange);
  notify.current = onActiveChange;

  useEffect(() => {
    // Until the first viewability callback, the first post is the active one.
    setActiveId((current) => (current && posts.some((post) => post.id === current) ? current : posts[0]?.id ?? null));
  }, [posts]);

  // FlatList forbids changing this array between renders, so it is created exactly once.
  const viewability = useRef([
    {
      viewabilityConfig: { itemVisiblePercentThreshold: 80 },
      onViewableItemsChanged: ({ viewableItems }: { viewableItems: ViewToken[] }) => {
        const first = viewableItems.find((token) => token.isViewable)?.item as Post | undefined;
        if (!first) return;
        setActiveId(first.id);
        notify.current?.(first);
      },
    },
  ]).current;

  // A new lane reuses the same list, so cells (and their warm players) shared by both lanes are
  // kept instead of every player being rebuilt. The list starts again from the top post.
  const listRef = useRef<FlatList<Post>>(null);
  const lastKey = useRef(listKey);
  useEffect(() => {
    if (lastKey.current === listKey) return;
    lastKey.current = listKey;
    setActiveId(postsRef.current[0]?.id ?? null);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [listKey]);

  // Tapping Home on Home returns to the newest post.
  useScrollToTopOnTabPress(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }));

  const setGestureLock = useCallback((value: boolean) => setLocked(value), []);

  return (
    <FlatList
      ref={listRef}
      data={posts}
      extraData={[extraData, activeId]}
      keyExtractor={(post) => post.id}
      style={styles.list}
      pagingEnabled
      snapToInterval={height}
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
      renderItem={({ item }) => renderPost(item, { active: item.id === activeId, height, setGestureLock })}
      testID="feed-pager"
    />
  );
}

const styles = StyleSheet.create({ list: { flex: 1 } });
