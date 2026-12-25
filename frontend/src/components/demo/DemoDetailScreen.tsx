import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CreatorLine, DetailActions, DetailHero, isWidePost, licenseLabel, useStage } from "@/src/components/beat/DetailParts";
import { DetailState } from "@/src/components/beat/StatePanels";
import { BeatCover } from "@/src/components/feed/BeatCover";
import { ProductChip } from "@/src/components/feed/ProductChip";
import { DetailPlayer, useDetailPlayer } from "@/src/components/feed/useDetailPlayer";
import { UploadBar } from "@/src/components/media/UploadBar";
import { AppText, Button, ClampedTitle, Header, IconButton } from "@/src/components/ui";
import type { Beat, Demo as DemoPost } from "@/src/contracts/m1";
import { postDuration } from "@/src/feed/postMedia";
import { labelSeconds, useSimulatedPlayback } from "@/src/hooks/useSimulatedPlayback";
import { useBeatInfo } from "@/src/hooks/useBeatInfo";
import { takeUri } from "@/src/media/takes";
import { useBeatSound } from "@/src/media/useBeatSound";
import { useTakePlayer } from "@/src/media/useTakePlayer";
import { uploadMessage } from "@/src/repositories/mediaUploads";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { TakeMissingError } from "@/src/store/useMediaState";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";
import type { Demo, Listing } from "@/src/types";

export interface DemoDetailScreenProps {
  id: string;
  onBack: () => void;
  /** Opens the beat this demo was recorded on. */
  onOpenBeat: (beatId: string) => void;
  /** The primary action: opens a Shop listing (the post's product, else the source beat's listing). */
  onLicense?: (listingId: string) => void;
  /** Record a demo of your own on the source beat. */
  onRecord?: (beatId: string) => void;
  /** The artist line opens their public profile (feed demos). */
  onOpenProfile?: (profileId: string) => void;
}

type Status = "idle" | "saving" | "saved" | "posted" | "failed";

type FeedLoad = { status: "loading" } | { status: "ready"; post: DemoPost; beat: Beat | null } | { status: "missing" } | { status: "error" };

/**
 * Demo detail: plays the take, shows the beat it was recorded on and ends on two choices, License
 * the beat and Record a demo. Your own demos (drafts and posted takes) keep notes editing behind
 * the header's Edit icon. A demo from the feed opens here too, read-only.
 */
export function DemoDetailScreen({ id, onBack, onOpenBeat, onLicense, onRecord, onOpenProfile }: DemoDetailScreenProps) {
  const insets = useSafeAreaInsets();
  const { ready, demos, saveDemo, getPost } = useData();
  const demo = demos.find((item) => item.id === id);
  const [feed, setFeed] = useState<FeedLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const lookup = useRef(getPost);
  lookup.current = getPost;

  // Not one of yours: look the id up as a feed demo through the repository boundary.
  useEffect(() => {
    if (!ready || demo) return;
    let alive = true;
    setFeed({ status: "loading" });
    (async () => {
      try {
        const post = await lookup.current(id);
        if (post.kind !== "demo") return { status: "missing" } as const;
        const parent = post.beatId ? await lookup.current(post.beatId).catch(() => null) : null;
        return { status: "ready", post, beat: parent && parent.kind === "beat" ? parent : null } as const;
      } catch (cause) {
        return toRepoError(cause).code === "network" ? ({ status: "error" } as const) : ({ status: "missing" } as const);
      }
    })().then((next) => { if (alive) setFeed(next); });
    return () => { alive = false; };
  }, [attempt, demo, id, ready]);

  const actions = { onBack, onOpenBeat, onLicense, onRecord, onOpenProfile, insetBottom: insets.bottom };
  if (!ready) return <DetailState kind="loading" noun="demo" onBack={onBack} />;
  if (demo) return <Local demo={demo} saveDemo={saveDemo} {...actions} />;
  if (feed.status === "ready") return <FromFeed post={feed.post} beat={feed.beat} {...actions} />;
  return <DetailState kind={feed.status} noun="demo" onBack={onBack} onRetry={() => setAttempt((count) => count + 1)} />;
}

interface SharedProps {
  insetBottom: number;
  onBack: () => void;
  onOpenBeat: (id: string) => void;
  onLicense?: (beatId: string) => void;
  onRecord?: (beatId: string) => void;
  onOpenProfile?: (profileId: string) => void;
}

interface BodyProps extends SharedProps {
  title: string;
  /** A feed post shows its own media and product; your own takes keep the generated artwork. */
  post?: DemoPost;
  product?: Listing | null;
  artist: { name: string; handle?: string; id?: string; photo?: string | null };
  /** The source beat, once loaded: its uploaded cover. */
  beat?: Beat | null;
  /** Null on a video without a beat: nothing to record on, and only an attached product to license. */
  beatId: string | null;
  beatTitle: string;
  producerName: string;
  player: DetailPlayer;
  headerRight?: React.ReactNode;
  children?: React.ReactNode;
}

function SourceBeat({ beat, beatId, beatTitle, producerName, onOpenBeat }: { beat?: Beat | null; beatId: string; beatTitle: string; producerName: string; onOpenBeat: (id: string) => void }) {
  return (
    <Pressable
      onPress={() => onOpenBeat(beatId)}
      accessibilityRole="button"
      accessibilityLabel={`Open beat ${beatTitle}`}
      style={({ pressed }) => [styles.source, pressed && styles.pressed]}
      testID="demo-open-beat"
    >
      <View style={styles.sourceArt}><BeatCover id={beatId} post={beat} /></View>
      <View style={styles.sourceText}>
        <AppText variant="meta" tone="secondary">Sound</AppText>
        <AppText variant="bodyStrong" numberOfLines={1}>{beatTitle}</AppText>
        <AppText variant="meta" tone="secondary" numberOfLines={1}>{producerName}</AppText>
      </View>
      <Ionicons name="chevron-forward" size={18} color={color.textSecondary} />
    </Pressable>
  );
}

function DemoBody({ title, post, beat, product = null, artist, beatId, beatTitle, producerName, player, headerRight, children, insetBottom, onBack, onOpenBeat, onLicense, onRecord, onOpenProfile }: BodyProps) {
  const { commerce, getListing, getPostProduct } = useData();
  // License sells the sound. The beat a post links wins over the source beat's own listing.
  const own = getPostProduct(beat?.productId);
  const listing = product?.type === "beat" ? product : own?.type === "beat" ? own : (beatId && getListing(beatId)) || null;
  const chip = product && product.id !== beatId ? product : null;
  const titleIn = useStage(1);
  const artistIn = useStage(2);
  const sourceIn = useStage(3);
  const restIn = useStage(4);
  return (
    <View style={styles.root} testID="demo-detail">
      <Header inset onBack={onBack} right={headerRight} />
      <KeyboardAwareScrollView
        bottomOffset={20}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <DetailHero
          artId={beatId ?? post?.id ?? ""}
          wide={isWidePost(post)}
          media={player.media}
          label={post ? `Post by ${artist.name}` : `Artwork for ${beatTitle}`}
          playing={player.playing}
          progress={player.progress}
          elapsed={player.elapsed}
          total={player.total}
          playLabel={post ? "Play" : "Play take"}
          pauseLabel={post ? "Pause" : "Pause take"}
          onToggle={player.toggle}
          issue={player.issue}
          testID="demo-player"
        />
        <View style={styles.body}>
          <Animated.View style={titleIn}><ClampedTitle title={title} maxSize={17} testID="demo-title" /></Animated.View>
          <Animated.View style={artistIn}><CreatorLine name={artist.name} handle={artist.handle} photo={artist.photo} onPress={artist.id && onOpenProfile ? () => onOpenProfile(artist.id!) : undefined} /></Animated.View>
          <Animated.View style={[styles.links, sourceIn]}>
            {chip ? <ProductChip listing={chip} tone="panel" onPress={(listingId) => { player.stop(); onLicense?.(listingId); }} testID="demo-product" /> : null}
            {beatId && !(chip?.type === "beat" && chip.id === beat?.productId) && !(chip && !post?.video) ? (
              <SourceBeat beat={beat} beatId={beatId} beatTitle={beatTitle} producerName={producerName} onOpenBeat={onOpenBeat} />
            ) : null}
          </Animated.View>
          {children ? <Animated.View style={[styles.rest, restIn]}>{children}</Animated.View> : null}
        </View>
      </KeyboardAwareScrollView>
      <DetailActions
        bottom={insetBottom + spacing.md}
        // Offline every beat has a sample listing. On a live session a beat may simply not be for sale.
        onLicense={listing || (!commerce && beatId) ? () => { player.stop(); onLicense?.(listing?.id ?? beatId!); } : undefined}
        onRecord={beatId ? () => { player.stop(); onRecord?.(beatId); } : undefined}
        primaryLabel={licenseLabel(listing)}
        testIDPrefix="demo"
      />
    </View>
  );
}

function FromFeed({ post, beat, ...shared }: SharedProps & { post: DemoPost; beat: Beat | null }) {
  const { getPostProduct, sandboxAuth } = useData();
  const player = useDetailPlayer(post, postDuration(post), post.beatId ?? post.id);
  return (
    <DemoBody
      {...shared}
      post={post}
      beat={beat}
      product={getPostProduct(post.productId) ?? null}
      title={post.caption?.trim() || post.title}
      artist={{ name: post.author.displayName, handle: post.author.handle, id: post.author.id, photo: sandboxAuth ? post.author.avatar?.url : null }}
      beatId={post.beatId}
      beatTitle={beat?.title ?? "Source beat"}
      producerName={beat?.author.displayName ?? ""}
      player={player}
    />
  );
}

function Local({ demo, saveDemo, ...shared }: SharedProps & { demo: Demo; saveDemo: (demo: Demo) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState(demo.notes);
  const [status, setStatus] = useState<Status>("idle");

  useEffect(() => {
    if (!editing) setNotes(demo.notes);
  }, [demo.notes, editing]);

  const persist = async (next: Demo, then?: () => void) => {
    setStatus("saving");
    try {
      await saveDemo(next);
      setStatus("saved");
      then?.();
    } catch {
      setStatus("failed");
    }
  };

  // Your own recording plays from this device, over the beat it was made on.
  const { user } = useApp();
  const { media, track } = useData();
  const { load } = useBeatInfo(demo.beatId);
  const { sound } = useBeatSound(demo.take?.withBeat && load.status === "ready" ? load.beat : undefined);
  const userId = user?.id;
  const file = demo.take?.file;
  const voice = useCallback(async () => (userId && file ? takeUri(userId, file) : null), [file, userId]);
  const recorded = useTakePlayer({ voice, beat: sound.status === "ready" ? sound.source : null, leadMs: demo.take?.leadMs ?? 0, durationSec: demo.take?.durationSec ?? 1 });
  const simulated = useSimulatedPlayback(labelSeconds(demo.durationLabel));
  const issue = recorded.issue === "missing" ? "This recording is no longer on this device." : recorded.issue ? "Couldn't play this take. Try again." : undefined;

  const [progress, setProgress] = useState<number | null>(null);
  const [postIssue, setPostIssue] = useState<string | null>(null);
  // A draft from before takes were recorded has no file to send, so posting only marks it.
  const post = async () => {
    if (!media || !demo.take) return persist({ ...demo, status: "posted" });
    if (progress !== null) return;
    recorded.stop();
    setStatus("idle");
    setPostIssue(null);
    setProgress(0);
    try {
      await media.postTake(demo, setProgress);
      track("record_saved", { beatId: demo.beatId, posted: true });
      setStatus("posted");
    } catch (cause) {
      setPostIssue(cause instanceof TakeMissingError ? "This recording is no longer on this device, so it can't be posted." : uploadMessage(cause));
    } finally {
      setProgress(null);
    }
  };

  const draft = demo.status === "draft";
  return (
    <DemoBody
      {...shared}
      title={demo.beatTitle}
      artist={{ name: draft ? "Your draft" : "Your demo" }}
      beat={load.status === "ready" ? load.beat.post : null}
      beatId={demo.beatId}
      beatTitle={demo.beatTitle}
      producerName={demo.producerName}
      player={demo.take ? { ...recorded, issue } : simulated}
      headerRight={
        <View style={styles.headerRight}>
          <View style={[styles.status, draft ? styles.statusDraft : styles.statusPosted]}>
            <AppText variant="meta" style={{ color: draft ? color.text : color.onPrimary }} testID="demo-status">{draft ? "Draft" : "Posted"}</AppText>
          </View>
          {!editing ? (
            <IconButton icon="create-outline" size={layout.headerIcon} label="Edit" onPress={() => { setStatus("idle"); setEditing(true); }} testID="demo-edit" />
          ) : null}
        </View>
      }
    >
      {editing ? (
        <View style={styles.edit}>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            multiline
            autoFocus
            placeholder="Notes"
            placeholderTextColor={color.outline}
            accessibilityLabel="Notes"
            style={styles.input}
            testID="demo-notes"
          />
          <View style={styles.editActions}>
            <Button label="Cancel" variant="ghost" onPress={() => { setEditing(false); setStatus("idle"); }} testID="demo-cancel" />
            <Button label="Save edits" loading={status === "saving"} onPress={() => void persist({ ...demo, notes }, () => setEditing(false))} testID="demo-save" />
          </View>
        </View>
      ) : (
        <View style={styles.edit}>
          <AppText variant="meta" tone="secondary">Notes</AppText>
          {demo.notes ? <AppText variant="body" testID="demo-notes-text">{demo.notes}</AppText> : <AppText variant="caption" tone="secondary" testID="demo-notes-empty">No notes.</AppText>}
          {draft && media ? <AppText variant="meta" tone="secondary" testID="demo-rights">By posting you confirm that this is your own recording, without samples.</AppText> : null}
          {draft ? (
            <View style={styles.postRow}>
              <Button label={postIssue ? "Try again" : "Post demo"} icon="send" variant="secondary" loading={status === "saving" || progress !== null} onPress={() => void post()} testID="demo-post" />
            </View>
          ) : null}
          {progress === null ? null : <UploadBar progress={progress} testID="demo-progress" />}
          {postIssue ? <AppText variant="caption" tone="error" accessibilityRole="alert" testID="demo-post-error">{postIssue}</AppText> : null}
        </View>
      )}
      {status === "saved" ? <AppText variant="caption" tone="secondary" accessibilityLiveRegion="polite" testID="demo-saved">Saved.</AppText> : null}
      {status === "posted" ? <AppText variant="caption" tone="secondary" accessibilityLiveRegion="polite" testID="demo-posted">Posted to Drops.</AppText> : null}
      {status === "failed" ? <AppText variant="caption" tone="error" accessibilityRole="alert" testID="demo-error">Couldn&apos;t save. Try again.</AppText> : null}
    </DemoBody>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xl },
  body: { paddingHorizontal: layout.gutter, paddingTop: spacing.lg, gap: spacing.md },
  links: { gap: spacing.sm },
  rest: { gap: spacing.sm },
  headerRight: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  status: { height: 24, paddingHorizontal: spacing.sm, borderRadius: radius.pill, justifyContent: "center" },
  statusDraft: { backgroundColor: color.panel },
  statusPosted: { backgroundColor: color.primary },
  source: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.sm, borderRadius: radius.lg, backgroundColor: color.panel, minHeight: 64 },
  sourceArt: { width: 48, height: 48, borderRadius: radius.md, overflow: "hidden" },
  sourceText: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  edit: { gap: spacing.sm },
  editActions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm },
  postRow: { flexDirection: "row", marginTop: spacing.xs },
  input: { ...textStyles.body, minHeight: 96, padding: spacing.md, color: color.text, backgroundColor: color.panel, borderRadius: radius.md, textAlignVertical: "top" },
});
