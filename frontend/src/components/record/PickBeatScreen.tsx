import React, { useMemo, useState } from "react";
import { SectionList, StyleSheet, View } from "react-native";

import { FeedArtwork } from "@/src/components/feed/FeedArtwork";
import { PlayButton } from "@/src/components/shop/common";
import { stopPreview, useStopPreviewOnBlur } from "@/src/components/shop/preview";
import { AppText, EmptyState, ErrorState, Header, LoadingState, PressableScale, SearchField } from "@/src/components/ui";
import type { Beat } from "@/src/contracts/m1";
import { useFeedLane } from "@/src/hooks/useFeedLane";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing } from "@/src/theme";
import type { Listing } from "@/src/types";

export interface PickBeatScreenProps {
  onBack: () => void;
  onPick: (beatId: string) => void;
  /** What picking a row does, for screen readers. */
  hint?: string;
  /** "Back" shows an arrow, for where the page slides in from the right. */
  backLabel?: "Close" | "Back";
}

const metaOf = (beat: Beat) => [beat.author.displayName, `${beat.bpm} BPM`, beat.musicalKey].filter(Boolean).join(" · ");

function matches(beat: Beat, query: string) {
  const text = `${beat.title} ${metaOf(beat)} ${beat.genre ?? ""}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}

function BeatRow({ beat, listing, hint, onPick }: { beat: Beat; listing?: Listing; hint: string; onPick: () => void }) {
  return (
    <View style={styles.row}>
      <PressableScale
        onPress={onPick}
        haptics="selection"
        accessibilityRole="button"
        accessibilityLabel={`${beat.title}, ${metaOf(beat)}`}
        accessibilityHint={hint}
        style={styles.pick}
        testID={`pick-beat-${beat.id}`}
      >
        <View style={styles.art} accessible={false}><FeedArtwork id={beat.id} /></View>
        <View style={styles.text}>
          <AppText variant="bodyStrong" numberOfLines={1}>{beat.title}</AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>{metaOf(beat)}</AppText>
        </View>
      </PressableScale>
      {listing ? <PlayButton listing={listing} testID={`pick-beat-play-${beat.id}`} /> : null}
    </View>
  );
}

/**
 * Choose a beat, to record over or to put in a video. Your own come first, then the ones you saved,
 * because those are the ones you meant to use, then the newest ones. Each row can be heard before it is picked.
 */
export function PickBeatScreen({ onBack, onPick, hint = "Opens the recorder with this beat", backLabel = "Close" }: PickBeatScreenProps) {
  const { savedPosts, getListing, getPostProduct } = useData();
  const { user } = useApp();
  const feed = useFeedLane("beats");
  const [query, setQuery] = useState("");
  useStopPreviewOnBlur();

  const sections = useMemo(() => {
    const saved = new Set(savedPosts.map((beat) => beat.id));
    const rest = feed.posts.filter((post): post is Beat => post.kind === "beat" && !saved.has(post.id));
    const own = rest.filter((beat) => beat.author.id === user?.id);
    const fresh = rest.filter((beat) => beat.author.id !== user?.id);
    return [
      { key: "own", title: "Your beats", data: own.filter((beat) => matches(beat, query)) },
      { key: "saved", title: "Saved", data: savedPosts.filter((beat) => matches(beat, query)) },
      { key: "new", title: "New beats", data: fresh.filter((beat) => matches(beat, query)) },
    ].filter((section) => section.data.length > 0);
  }, [feed.posts, query, savedPosts, user?.id]);

  /** The Shop listing that carries this beat's preview: its own, or the beat its post links. */
  const listingFor = (beat: Beat) => {
    const linked = getPostProduct(beat.productId);
    return getListing(beat.id) ?? (linked?.type === "beat" ? linked : undefined);
  };

  const empty = () => {
    if (feed.status === "loading") return <LoadingState label="Loading beats…" fill={false} testID="pick-beat-loading" />;
    if (feed.status === "error") {
      return <ErrorState title="Couldn't load beats" message="Check your connection and try again." action={{ label: "Try again", icon: "refresh", onPress: feed.retry, testID: "pick-beat-retry" }} fill={false} testID="pick-beat-error" />;
    }
    return query
      ? <EmptyState icon="search" title="No beat matches" message="Try a title, a creator or a BPM." action={{ label: "Clear search", onPress: () => setQuery("") }} fill={false} testID="pick-beat-none" />
      : <EmptyState icon="musical-notes-outline" title="No beats yet" fill={false} testID="pick-beat-none" />;
  };

  return (
    <View style={styles.root} testID="pick-beat">
      <Header inset onBack={onBack} backLabel={backLabel} title="Pick a beat" />
      <SearchField value={query} onChange={setQuery} placeholder="Title, creator, BPM" label="Search beats" style={styles.search} testID="pick-beat-search" />
      <SectionList
        sections={sections}
        keyExtractor={(beat) => beat.id}
        renderItem={({ item }) => <BeatRow beat={item} hint={hint} listing={listingFor(item)} onPick={() => { stopPreview(); onPick(item.id); }} />}
        renderSectionHeader={({ section }) => <AppText variant="heading" style={styles.heading}>{section.title}</AppText>}
        ListEmptyComponent={<View style={styles.empty}>{empty()}</View>}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        onEndReached={feed.loadMore}
        onEndReachedThreshold={0.6}
        contentContainerStyle={styles.list}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  search: { marginHorizontal: layout.gutter, marginTop: spacing.xs },
  list: { paddingBottom: layout.scrollEnd },
  heading: { paddingHorizontal: layout.gutter, paddingTop: spacing.lg, paddingBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: layout.gutter, gap: spacing.md },
  pick: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64 },
  art: { width: 48, height: 48, borderRadius: radius.md, overflow: "hidden", backgroundColor: color.panel },
  text: { flex: 1, minWidth: 0, gap: 2 },
  empty: { paddingTop: spacing["2xl"] },
});
