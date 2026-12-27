import React, { useMemo, useState } from "react";
import { AccessibilityInfo, SectionList, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FeedArtwork } from "@/src/components/feed/FeedArtwork";
import { ProfileAvatar } from "@/src/components/profile/ProfileAvatar";
import { AppText, Button, Chip, EmptyState, ErrorState, IconButton, LoadingState, PressableScale, SearchField } from "@/src/components/ui";
import type { Post } from "@/src/contracts/m1";
import type { Genre, Person } from "@/src/contracts/social";
import { formatCount, pluralize } from "@/src/feed/format";
import { useDiscovery, useSearch } from "@/src/hooks/useSearch";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing, wordAccent } from "@/src/theme";

export interface SearchScreenProps {
  onBack: () => void;
  onOpenPost: (postId: string) => void;
  onOpenProfile: (profileId: string) => void;
}

type Row = { type: "post"; key: string; post: Post } | { type: "person"; key: string; person: Person } | { type: "genres"; key: string; genres: Genre[] };

const announce = (message: string) => { void AccessibilityInfo.announceForAccessibility(message); };

const postMeta = (post: Post) =>
  (post.kind === "beat" ? [post.author.displayName, `${post.bpm} BPM`, post.genre] : [post.author.displayName, "Demo"]).filter(Boolean).join(" · ");

function PostRow({ post, onOpen }: { post: Post; onOpen: () => void }) {
  return (
    <PressableScale onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${post.title}, ${postMeta(post)}`} style={styles.row} testID={`search-post-${post.id}`}>
      <View style={styles.art} accessible={false}><FeedArtwork id={post.id} /></View>
      <View style={styles.text}>
        <AppText variant="bodyStrong" numberOfLines={1}>{post.title}</AppText>
        <AppText variant="meta" tone="secondary" numberOfLines={1}>{postMeta(post)}</AppText>
      </View>
    </PressableScale>
  );
}

function PersonRow({ person, own, following, onOpen, onFollow }: { person: Person; own: boolean; following: boolean; onOpen: () => void; onFollow: () => void }) {
  const meta = `@${person.handle} · ${formatCount(person.counts.followers)} ${person.counts.followers === 1 ? "follower" : "followers"}`;
  return (
    <View style={styles.row}>
      <PressableScale onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${person.displayName}, ${meta}`} style={styles.person} testID={`search-person-${person.id}`}>
        <ProfileAvatar name={person.displayName} seed={person.handle} uri={person.avatar?.url} size={48} />
        <View style={styles.text}>
          <AppText variant="bodyStrong" numberOfLines={1}>{person.displayName}</AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>{meta}</AppText>
        </View>
      </PressableScale>
      {own ? null : (
        <Button
          size="sm"
          label={following ? "Following" : "Follow"}
          variant={following ? "secondary" : "primary"}
          onPress={onFollow}
          accessibilityHint={following ? `Stops following ${person.displayName}` : `Follows ${person.displayName}`}
          testID={`search-follow-${person.id}`}
        />
      )}
    </View>
  );
}

/**
 * Search (docs/feed.md): people and posts for what is typed, or trending posts, creators and genres
 * to browse while the field is empty. Tapping a genre searches for it. The field sits in the header.
 */
export function SearchScreen({ onBack, onOpenPost, onOpenProfile }: SearchScreenProps) {
  const insets = useSafeAreaInsets();
  const { user } = useApp();
  const { isFollowing, setFollowing } = useData();
  const [text, setText] = useState("");
  const searching = text.trim().length > 0;
  const results = useSearch(text);
  const browse = useDiscovery();

  const sections = useMemo(() => {
    const posts = (items: Post[]): Row[] => items.map((post) => ({ type: "post", key: post.id, post }));
    const people = (items: Person[]): Row[] => items.map((person) => ({ type: "person", key: person.id, person }));
    const { discovery } = browse;
    const all: { key: string; title: string; data: Row[] }[] = searching
      ? [
        { key: "people", title: "People", data: people(results.people) },
        { key: "posts", title: "Posts", data: posts(results.posts) },
      ]
      : [
        { key: "genres", title: "Genres", data: discovery?.genres.length ? [{ type: "genres", key: "genres", genres: discovery.genres }] : [] },
        { key: "trending", title: "Trending", data: posts(discovery?.trending ?? []) },
        { key: "people", title: "Creators to follow", data: people(discovery?.people ?? []) },
      ];
    return all.filter((section) => section.data.length > 0);
  }, [browse, results.people, results.posts, searching]);

  const follow = (person: Person) => {
    const next = !isFollowing(person.id);
    setFollowing(person.id, next, () => announce("Couldn't update that follow. Try again."));
    announce(next ? `Following ${person.displayName}` : `Unfollowed ${person.displayName}`);
  };

  const renderRow = ({ item }: { item: Row }) => {
    if (item.type === "post") return <PostRow post={item.post} onOpen={() => onOpenPost(item.post.id)} />;
    if (item.type === "person") {
      const { person } = item;
      return <PersonRow person={person} own={person.id === user?.id} following={isFollowing(person.id)} onOpen={() => onOpenProfile(person.id)} onFollow={() => follow(person)} />;
    }
    return (
      <View style={styles.genres}>
        {item.genres.map((genre) => <Chip key={genre.name} label={genre.name} accent={wordAccent(genre.name)} onPress={() => setText(genre.name)} testID={`search-genre-${genre.name}`} />)}
      </View>
    );
  };

  const empty = () => {
    const status = searching ? results.status : browse.failed ? "error" : browse.discovery ? "ready" : "loading";
    if (status === "loading") return <LoadingState label={searching ? "Searching…" : "Loading…"} fill={false} testID="search-loading" />;
    if (status === "error") {
      return <ErrorState title={searching ? "Couldn't search" : "Couldn't load this"} message="Check your connection and try again." action={{ label: "Try again", icon: "refresh", onPress: searching ? results.retry : browse.retry, testID: "search-retry" }} fill={false} testID="search-error" />;
    }
    return searching
      ? <EmptyState icon="search" title="Nothing found" message="Try a title, a creator, a genre or a BPM." fill={false} testID="search-none" />
      : <EmptyState icon="musical-notes-outline" title="Nothing to browse yet" message="New posts and creators show up here." fill={false} testID="search-nothing" />;
  };

  return (
    <View style={styles.root} testID="search">
      <View style={[styles.bar, { paddingTop: insets.top + spacing.xs }]}>
        <IconButton icon="chevron-back" size={layout.headerIcon} label="Back" onPress={onBack} testID="search-back" />
        <SearchField value={text} onChange={setText} placeholder="Beats, creators, genres" label="Search posts and people" style={styles.field} testID="search-field" />
      </View>
      {searching && results.status === "ready" ? (
        <AppText variant="meta" accessibilityLiveRegion="polite" style={styles.count} testID="search-count">
          {`${pluralize(results.posts.length, "post")}, ${results.people.length} ${results.people.length === 1 ? "person" : "people"}`}
        </AppText>
      ) : null}
      <SectionList
        sections={sections}
        keyExtractor={(row) => row.key}
        renderItem={renderRow}
        renderSectionHeader={({ section }) => <AppText variant="heading" accessibilityRole="header" style={styles.heading}>{section.title}</AppText>}
        ListEmptyComponent={<View style={styles.empty}>{empty()}</View>}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        onEndReached={searching ? results.loadMore : undefined}
        onEndReachedThreshold={0.6}
        contentContainerStyle={styles.list}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  bar: { flexDirection: "row", alignItems: "center", paddingLeft: spacing.xs, paddingRight: layout.gutter },
  field: { flex: 1 },
  // Read out by screen readers; the results themselves show the same thing.
  count: { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0 },
  list: { paddingBottom: layout.scrollEnd },
  heading: { paddingHorizontal: layout.gutter, paddingTop: spacing.lg, paddingBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64, paddingHorizontal: layout.gutter },
  person: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64 },
  art: { width: 48, height: 48, borderRadius: radius.md, overflow: "hidden", backgroundColor: color.panel },
  text: { flex: 1, minWidth: 0, gap: 2 },
  genres: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, paddingHorizontal: layout.gutter, paddingVertical: spacing.xs },
  empty: { paddingTop: spacing["2xl"] },
});
