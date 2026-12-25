import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CreatorLine, DetailActions, DetailHero, isWidePost, licenseLabel, MetaChips, useStage } from "@/src/components/beat/DetailParts";
import { DetailState } from "@/src/components/beat/StatePanels";
import { FeedArtwork } from "@/src/components/feed/FeedArtwork";
import { ProductChip } from "@/src/components/feed/ProductChip";
import { useDetailPlayer } from "@/src/components/feed/useDetailPlayer";
import { AppText, Button, ClampedTitle, Header, IconButton } from "@/src/components/ui";
import type { Post } from "@/src/contracts/m1";
import { isDevicePost } from "@/src/feed/postMedia";
import { beatIdOf } from "@/src/feed/postText";
import { BeatInfo, useBeatInfo } from "@/src/hooks/useBeatInfo";
import { useStaggeredEntrance } from "@/src/motion";
import type { Demo as LocalDemo, Listing } from "@/src/types";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing } from "@/src/theme";

export interface BeatDetailScreenProps {
  id: string;
  onBack: () => void;
  onRecord: (beatId: string) => void;
  onOpenDemo: (demoId: string) => void;
  /** The primary action: opens a Shop listing (the post's attached product, else the beat's own listing). */
  onLicense?: (listingId: string) => void;
  /** The creator line opens their public profile. */
  onOpenProfile?: (profileId: string) => void;
}

type Others = { status: "loading" } | { status: "ready"; items: Post[] } | { status: "error" };

/**
 * Beat detail: a staged entrance (artwork, then title, creator and metadata chips 45 ms apart), a
 * simulated preview on the artwork, the demos recorded on it, and two choices in thumb reach:
 * License (primary, opens the Shop listing) and Record a demo. Save is one bare header icon.
 */
export function BeatDetailScreen({ id, onBack, onRecord, onOpenDemo, onLicense, onOpenProfile }: BeatDetailScreenProps) {
  const insets = useSafeAreaInsets();
  const { load, retry } = useBeatInfo(id);
  const { demos, listDemosForBeat, savedPosts, saveFromPost, unsavePost, getPostProduct, getListing, commerce } = useData();
  const [others, setOthers] = useState<Others>({ status: "loading" });
  const [demoAttempt, setDemoAttempt] = useState(0);
  const beatId = load.status === "ready" ? load.beat.id : null;
  const listDemos = useRef(listDemosForBeat);
  listDemos.current = listDemosForBeat;

  useEffect(() => {
    if (!beatId) return;
    let alive = true;
    setOthers({ status: "loading" });
    listDemos.current(beatId).then(
      (page) => { if (alive) setOthers({ status: "ready", items: page.items }); },
      (cause) => {
        if (!alive) return;
        // An unknown beat in the sandbox simply has no sandbox demos.
        setOthers(toRepoError(cause).code === "network" ? { status: "error" } : { status: "ready", items: [] });
      },
    );
    return () => { alive = false; };
  }, [beatId, demoAttempt]);

  const mine = useMemo(() => demos.filter((demo) => demo.beatId === beatId), [beatId, demos]);
  const retryDemos = useCallback(() => setDemoAttempt((count) => count + 1), []);

  if (load.status !== "ready") return <DetailState kind={load.status} noun="beat" onBack={onBack} onRetry={retry} />;
  // The beat's own listing is what License sells; anything else the post links (a kit, a preset) is a chip.
  const linked = getPostProduct(load.beat.post?.productId) ?? null;
  const listing = linked?.type === "beat" ? linked : getListing(load.beat.id) ?? null;
  return (
    <Loaded
      beat={load.beat}
      listing={listing}
      product={linked && linked.id !== listing?.id ? linked : null}
      saved={savedPosts.some((item) => item.id === load.beat.id)}
      onToggleSave={() => (savedPosts.some((item) => item.id === load.beat.id) ? unsavePost(load.beat.id) : saveFromPost(load.beat.id))}
      mine={mine}
      others={others}
      onRetryDemos={retryDemos}
      insetBottom={insets.bottom}
      onBack={onBack}
      onRecord={onRecord}
      onOpenDemo={onOpenDemo}
      // Offline every seeded beat has a sample listing. A real beat may simply not be for sale.
      onLicense={listing || (!commerce && !(load.beat.post && isDevicePost(load.beat.post))) ? onLicense : undefined}
      onOpenProduct={onLicense}
      onOpenProfile={onOpenProfile}
    />
  );
}

interface LoadedProps {
  beat: BeatInfo;
  /** The beat's own Shop listing, with its license prices. */
  listing: Listing | null;
  /** Something else the post links, such as the kit it was made with. */
  product: Listing | null;
  saved: boolean;
  onToggleSave: () => void;
  mine: LocalDemo[];
  others: Others;
  onRetryDemos: () => void;
  insetBottom: number;
  onBack: () => void;
  onRecord: (beatId: string) => void;
  onOpenDemo: (demoId: string) => void;
  onLicense?: (beatId: string) => void;
  onOpenProduct?: (listingId: string) => void;
  onOpenProfile?: (profileId: string) => void;
}

function DemoRow({ index, title, subtitle, artId, label, onPress, testID }: { index: number; title: string; subtitle: string; artId: string; label: string; onPress?: () => void; testID: string }) {
  const enter = useStaggeredEntrance(index);
  return (
    <Animated.View style={enter}>
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.row, pressed && styles.pressed]} testID={testID}>
        <View style={styles.rowArt}><FeedArtwork id={artId} /></View>
        <View style={styles.rowText}>
          <AppText variant="bodyStrong" numberOfLines={1}>{title}</AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>{subtitle}</AppText>
        </View>
        <Ionicons name="chevron-forward" size={18} color={color.textSecondary} />
      </Pressable>
    </Animated.View>
  );
}

function Loaded({ beat, listing, product, saved, onToggleSave, mine, others, onRetryDemos, insetBottom, onBack, onRecord, onOpenDemo, onLicense, onOpenProduct, onOpenProfile }: LoadedProps) {
  const player = useDetailPlayer(beat.post, beat.durationSec, beat.id);
  const titleIn = useStage(1);
  const creatorIn = useStage(2);
  const metaIn = useStage(3);
  const demosIn = useStage(4);
  const count = mine.length + (others.status === "ready" ? others.items.length : 0);
  const metaParts = beat.meta.split(" · ").filter(Boolean);

  return (
    <View style={styles.root} testID="beat-detail">
      <Header
        inset
        onBack={onBack}
        right={
          beat.saveable ? (
            <IconButton
              icon={saved ? "bookmark" : "bookmark-outline"}
              size={24}
              label={saved ? "Remove from Saved" : "Save"}
              active={saved}
              onPress={onToggleSave}
              testID="beat-save"
            />
          ) : null
        }
      />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <DetailHero
          artId={beat.id}
          wide={isWidePost(beat.post)}
          media={player.media}
          label={`Artwork for ${beat.title}`}
          playing={player.playing}
          progress={player.progress}
          elapsed={player.elapsed}
          total={player.total}
          playLabel="Play preview"
          pauseLabel="Pause preview"
          onToggle={player.toggle}
          issue={player.issue}
          testID="beat-hero"
        />
        <View style={styles.body}>
          <Animated.View style={titleIn}>
            <ClampedTitle title={beat.title} maxSize={17} testID="beat-title" />
          </Animated.View>
          <Animated.View style={creatorIn}>
            <CreatorLine name={beat.creator} handle={beat.handle} photo={beat.photo} onPress={beat.creatorId && onOpenProfile ? () => onOpenProfile(beat.creatorId!) : undefined} />
          </Animated.View>
          {beat.post?.caption ? (
            <Animated.View style={creatorIn}>
              <AppText variant="body" testID="beat-caption">{beat.post.caption}</AppText>
            </Animated.View>
          ) : null}
          <Animated.View style={metaIn}>
            <MetaChips parts={metaParts} testID="beat-meta" />
          </Animated.View>
          {product ? (
            <Animated.View style={[styles.product, metaIn]}>
              <ProductChip listing={product} tone="panel" onPress={(listingId) => { player.stop(); onOpenProduct?.(listingId); }} testID="beat-product" />
            </Animated.View>
          ) : null}
        </View>

        <Animated.View style={[styles.section, demosIn]} testID="beat-demos">
          <View style={styles.sectionHead}>
            <AppText variant="heading">Posts with this sound</AppText>
            {others.status === "ready" ? <AppText variant="meta" tone="secondary">{count}</AppText> : null}
          </View>
          {mine.map((demo, index) => (
            <DemoRow
              key={demo.id}
              index={index}
              title={`Your ${demo.status === "draft" ? "draft" : "take"}`}
              subtitle={demo.durationLabel}
              artId={demo.beatId}
              label={`Your ${demo.status === "draft" ? "draft" : "take"}, ${demo.durationLabel}`}
              onPress={() => onOpenDemo(demo.id)}
              testID={`beat-demo-${demo.id}`}
            />
          ))}
          {others.status === "ready"
            ? others.items.map((demo, index) => (
                <DemoRow
                  key={demo.id}
                  index={mine.length + index}
                  title={demo.title}
                  subtitle={demo.author.displayName}
                  artId={beatIdOf(demo) ?? demo.id}
                  label={`${demo.title} by ${demo.author.displayName}`}
                  onPress={() => onOpenDemo(demo.id)}
                  testID={`beat-demo-${demo.id}`}
                />
              ))
            : null}
          {others.status === "loading" ? <AppText variant="caption" tone="secondary" testID="beat-demos-loading">Loading posts…</AppText> : null}
          {others.status === "error" ? (
            <View style={styles.inline} testID="beat-demos-error">
              <AppText variant="caption" tone="secondary">Couldn&apos;t load posts.</AppText>
              <Button label="Try again" variant="link" size="sm" onPress={onRetryDemos} testID="beat-demos-retry" />
            </View>
          ) : null}
          {others.status === "ready" && count === 0 ? (
            <AppText variant="caption" tone="secondary" testID="beat-demos-empty">No posts with this sound yet. Be the first.</AppText>
          ) : null}
        </Animated.View>
      </ScrollView>
      <DetailActions
        bottom={insetBottom + spacing.md}
        onLicense={onLicense && (() => { player.stop(); onLicense(listing?.id ?? beat.id); })}
        onRecord={() => { player.stop(); onRecord(beat.id); }}
        primaryLabel={licenseLabel(listing)}
        testIDPrefix="beat"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  scroll: { paddingTop: spacing.sm, paddingBottom: spacing.xl },
  body: { paddingHorizontal: layout.gutter, paddingTop: spacing.lg, gap: spacing.sm },
  section: { paddingHorizontal: layout.gutter, paddingTop: spacing.xl, gap: spacing.xs },
  sectionHead: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm, marginBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56 },
  rowArt: { width: 44, height: 44, borderRadius: radius.md, overflow: "hidden", backgroundColor: color.panel },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { opacity: 0.6 },
  product: { marginTop: spacing.xs },
  inline: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: spacing.sm },
});
