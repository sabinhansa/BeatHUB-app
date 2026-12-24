import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Href, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, findNodeHandle, Pressable, ScrollView, Share, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";

import { FeedArtwork } from "@/src/components/feed/FeedArtwork";
import { EditLinksSheet } from "@/src/components/profile/EditLinksSheet";
import { compactCount, linkedPlatforms, openMusicLink } from "@/src/components/profile/musicLinks";
import { ProfileAvatar } from "@/src/components/profile/ProfileAvatar";
import { GridTile, ProfileGrid } from "@/src/components/profile/ProfileGrid";
import { ProfileSettingsSheet } from "@/src/components/profile/ProfileSettingsSheet";
import { ProfileTabs, ProfileTabSpec } from "@/src/components/profile/ProfileTabs";
import { ListingArt } from "@/src/components/shop/common";
import { useShopRoutes } from "@/src/components/shop/routes";
import { AppText, Button, EmptyState, ErrorState, FadeScroll, Header, IconButton, LoadingState } from "@/src/components/ui";
import { usePressScale, usePulse, useStaggeredEntrance } from "@/src/motion";
import { beatEditorRoute, beatRoute, demoRoute, messagesWithPath, ROUTES } from "@/src/navigation/routes";
import { useScrollToTopOnTabPress } from "@/src/navigation/useScrollToTopOnTabPress";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing } from "@/src/theme";
import type { Listing } from "@/src/types/shop";

export type ProfileTab = "posts" | "shop" | "saved" | "purchases";

const OWN_TABS: ProfileTabSpec<ProfileTab>[] = [
  { key: "posts", label: "Posts" },
  { key: "shop", label: "Shop" },
  { key: "saved", label: "Saved" },
  { key: "purchases", label: "Purchases" },
];
const PUBLIC_TABS: ProfileTabSpec<ProfileTab>[] = [
  { key: "posts", label: "Posts" },
  { key: "shop", label: "Shop" },
];

const MAX_DRAFTS = 6;

/** Flat Shop artwork filling a grid tile. */
const listingArt = (listing: Listing) => <ListingArt artwork={listing.artwork} type={listing.type} rounded={0} style={StyleSheet.absoluteFill} />;

/** Older links used `work` and `kits`; they now open Posts and Shop. */
function toTab(value: string | undefined, tabs: ProfileTabSpec<ProfileTab>[]): ProfileTab {
  const mapped = value === "work" ? "posts" : value === "kits" ? "shop" : value;
  return tabs.some((spec) => spec.key === mapped) ? (mapped as ProfileTab) : "posts";
}

/** One stat column: the count over its label. */
function Stat({ value, label, testID }: { value: number; label: string; testID: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${value.toLocaleString("en-US")} ${label.toLowerCase()}`} testID={testID}>
      <AppText variant="title">{compactCount(value)}</AppText>
      <AppText variant="meta" tone="secondary">{label}</AppText>
    </View>
  );
}

/** A platform button in the Listen on row: the platform glyph in a 44 dp circle, press scale. */
function PlatformButton({ icon, label, onPress, testID }: { icon: keyof typeof MaterialCommunityIcons.glyphMap; label: string; onPress: () => void; testID: string }) {
  const press = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="link" accessibilityLabel={`Listen on ${label}`} testID={testID}>
      <Animated.View style={[styles.platform, press.style]}>
        <MaterialCommunityIcons name={icon} size={22} color={color.text} />
      </Animated.View>
    </Pressable>
  );
}

/** The quiet entry shown when your profile has no music links yet. */
function AddLinks({ onPress }: { onPress: () => void }) {
  const press = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel="Add your music links" hitSlop={{ top: 4, bottom: 4 }} testID="profile-links-add">
      <Animated.View style={[styles.addLinks, press.style]}>
        <Ionicons name="add" size={16} color={color.textSecondary} />
        <AppText variant="caption" tone="secondary">Add your music links</AppText>
      </Animated.View>
    </Pressable>
  );
}

interface DraftItem {
  id: string;
  title: string;
  /** Feed artwork seed; omitted for the "Post a beat" chip, which shows a plus. */
  artId?: string;
  detail: string;
  label: string;
  onPress: () => void;
}

/** A compact draft chip: thumbnail, title and a detail. Staggered in with the drafts row. */
function DraftChip({ draft, index }: { draft: DraftItem; index: number }) {
  const entrance = useStaggeredEntrance(index);
  const press = usePressScale();
  return (
    <Animated.View style={entrance}>
      <Pressable
        onPress={draft.onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityLabel={draft.label}
        testID={`profile-draft-${draft.id}`}
      >
        <Animated.View style={[styles.draft, press.style]}>
          <View style={[styles.draftThumb, !draft.artId && styles.draftNew]} accessible={false}>
            {draft.artId ? <FeedArtwork id={draft.artId} /> : <Ionicons name="add" size={22} color={color.onPrimary} />}
          </View>
          <View style={styles.draftText}>
            <AppText variant="meta" numberOfLines={1}>{draft.title}</AppText>
            <AppText variant="count" tone="secondary">{draft.detail}</AppText>
          </View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

/** A full-width row above the Shop grid that opens the storefront. */
function StoreRow({ title, detail, onPress }: { title: string; detail: string; onPress: () => void }) {
  const press = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel={`${title}, ${detail}`} testID="profile-store">
      <Animated.View style={[styles.storeRow, press.style]}>
        <View style={styles.storeIcon} accessible={false}>
          <Ionicons name="storefront-outline" size={18} color={color.primary} />
        </View>
        <View style={styles.storeText}>
          <AppText variant="bodyStrong" numberOfLines={1}>{title}</AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>{detail}</AppText>
        </View>
        <Ionicons name="chevron-forward" size={16} color={color.outline} />
      </Animated.View>
    </Pressable>
  );
}

/**
 * The one Profile screen. Everybody has the same kind of profile: a creator header (generated
 * avatar, name, handle, followers / following / plays, bio, the Listen on row of music links),
 * then content tabs with one sliding indicator: Posts (beats and demos together, newest first),
 * Shop (their listings), and on your own profile Saved and Purchases. Your own profile has Edit and
 * Share, a Drafts row and Settings; anyone else's (`profileId`) is read-only with Follow and Message.
 */
export function ProfileScreen({ initialTab = "posts", profileId, onBack }: { initialTab?: ProfileTab | string; profileId?: string; onBack?: () => void }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { user } = useApp();
  const data = useData();
  const { ready, error, refresh, demos, beats, savedPosts, viewerProfile, getProfile, profilePosts, isFollowing, setFollowing } = data;
  const { purchases, listingsByProducer, getListing, loadProfile } = data;
  const shopRoutes = useShopRoutes();
  const own = !profileId || profileId === user?.id;
  const id = own ? user?.id ?? "" : profileId;
  const tabs = own ? OWN_TABS : PUBLIC_TABS;
  const [tab, setTab] = useState<ProfileTab>(() => toTab(initialTab, tabs));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const settingsRef = useRef<View>(null);
  const followPulse = usePulse();
  const scroll = useRef<ScrollView>(null);
  useScrollToTopOnTabPress(() => scroll.current?.scrollTo({ y: 0, animated: true }));

  useEffect(() => { if (id) void loadProfile?.(id); }, [id, loadProfile]);
  const status = id ? data.profileStatus?.(id) ?? "ready" : "ready";

  const profile = own ? null : getProfile(id);
  const name = own ? viewerProfile.displayName ?? user?.name ?? "You" : profile?.displayName ?? "";
  const handle = (own ? viewerProfile.handle ?? user?.handle ?? "you" : profile?.handle ?? "").replace(/^@/, "");
  const bio = own ? viewerProfile.bio : profile?.bio ?? "";
  const links = linkedPlatforms(own ? viewerProfile.links : profile?.links);
  const following = !own && isFollowing(id);
  const followers = (own ? viewerProfile.followers : profile?.followers ?? 0) + (following ? 1 : 0);
  const followingCount = own ? viewerProfile.following : profile?.following ?? 0;
  const plays = own ? viewerProfile.plays : profile?.plays ?? 0;

  // Your drafts: beats that are not live yet (draft or in review) and demo drafts, after a Post a beat chip.
  const drafts: DraftItem[] = useMemo(() => {
    if (!own) return [];
    const beatDrafts: DraftItem[] = beats
      .filter((beat) => beat.producerId === user?.id && beat.status !== "published")
      .map((beat) => ({
        id: beat.id,
        title: beat.title,
        artId: beat.id,
        detail: beat.status === "pending" ? "In review" : "Beat draft",
        label: `Resume beat draft ${beat.title}`,
        onPress: () => router.push(beatEditorRoute(beat.id) as Href),
      }));
    const demoDrafts: DraftItem[] = demos
      .filter((demo) => demo.status === "draft")
      .map((demo) => ({
        id: demo.id,
        title: demo.beatTitle,
        artId: demo.beatId,
        detail: `Demo · ${demo.durationLabel}`,
        label: `Resume draft on ${demo.beatTitle}, ${demo.durationLabel}`,
        onPress: () => router.push(demoRoute(demo.id) as Href),
      }));
    const post: DraftItem = { id: "new-beat", title: "Post a beat", detail: "New draft", label: "Post a beat", onPress: () => router.push(beatEditorRoute() as Href) };
    return [post, ...[...beatDrafts, ...demoDrafts].slice(0, MAX_DRAFTS)];
  }, [beats, demos, own, router, user?.id]);
  const hasDrafts = drafts.length > 1;

  // Posts: published beats and demos together, newest first. Your own add the demos you posted.
  const posts: GridTile[] = useMemo(() => {
    if (!id) return [];
    const published = profilePosts(id).map((post) => ({ ...post, durationLabel: undefined as string | undefined }));
    const mine = own
      ? demos.filter((demo) => demo.status === "posted").map((demo) => ({
        id: demo.id,
        kind: "demo" as const,
        title: demo.beatTitle,
        artId: demo.beatId,
        createdAt: demo.createdAt,
        plays: undefined as number | undefined,
        durationLabel: demo.durationLabel as string | undefined,
      }))
      : [];
    return [...mine, ...published]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
      .map((post) => ({
        id: post.id,
        title: post.title,
        artId: post.artId,
        detail: post.kind === "demo" ? post.durationLabel ?? "Demo" : post.plays !== undefined ? compactCount(post.plays) : undefined,
        detailIcon: post.kind === "demo" ? "mic" : "play",
        testID: `profile-post-${post.id}`,
        label: `${post.title}, ${post.kind}`,
        onPress: () => router.push((post.kind === "beat" ? beatRoute(post.id) : demoRoute(post.id)) as Href),
      }));
  }, [demos, id, own, profilePosts, router]);

  const ownListings = useMemo(() => (id && listingsByProducer ? listingsByProducer(id) : []), [id, listingsByProducer]);
  const shop: GridTile[] = useMemo(() => ownListings.map((listing) => ({
    id: listing.id,
    title: listing.title,
    artId: listing.id,
    art: listingArt(listing),
    detail: listing.local ? "New" : undefined,
    detailIcon: null,
    testID: `profile-listing-${listing.id}`,
    label: own ? `${listing.title}, in your Shop` : `${listing.title}, in ${name}'s Shop`,
    onPress: () => router.push(shopRoutes.listing(listing.id)),
  })), [name, own, ownListings, router, shopRoutes]);
  const saved: GridTile[] = useMemo(
    () => savedPosts.map((beat) => ({
      id: beat.id,
      title: beat.title,
      artId: beat.id,
      testID: `profile-saved-${beat.id}`,
      label: `${beat.title}, saved beat`,
      onPress: () => router.push(beatRoute(beat.id) as Href),
    })),
    [router, savedPosts],
  );
  const bought: GridTile[] = useMemo(
    () => (purchases ?? []).map((purchase) => {
      const listing = getListing?.(purchase.listingId);
      return {
        id: purchase.id,
        title: purchase.listingTitle,
        artId: purchase.listingId,
        art: listing ? listingArt(listing) : undefined,
        detail: purchase.optionName,
        detailIcon: null,
        testID: `profile-purchase-${purchase.id}`,
        label: `${purchase.listingTitle}, ${purchase.optionName}, purchased`,
        onPress: () => router.push(shopRoutes.purchase(purchase.id, "profile")),
      };
    }),
    [getListing, purchases, router, shopRoutes],
  );

  const share = useCallback(async () => {
    try {
      await Share.share({ message: `${name} (@${handle}) on BeatHUB: https://beathub.app/@${handle}` });
    } catch {
      // Sharing was dismissed or is not available on this platform.
    }
  }, [handle, name]);

  const toggleFollow = () => {
    const next = !following;
    setFollowing(id, next);
    if (next) followPulse.pulse();
  };

  const back = onBack ?? (() => router.back());

  if (!own && !profile && (status === "loading" || status === "error")) {
    return (
      <View style={styles.root} testID="public-profile-pending">
        <Header inset onBack={back} />
        {status === "loading" ? <LoadingState label="Loading profile…" /> : (
          <ErrorState title="Couldn't load this profile" message="Check your connection and try again." action={{ label: "Try again", icon: "refresh", onPress: () => void loadProfile(id), testID: "public-profile-retry" }} />
        )}
      </View>
    );
  }

  if (!own && ready && !profile) {
    return (
      <View style={styles.root} testID="public-profile-missing">
        <Header inset onBack={back} />
        <EmptyState icon="person-outline" title="Profile not found" message="It may have been removed." action={{ label: "Open Home", onPress: () => router.navigate(ROUTES.artistFeed), testID: "public-profile-home" }} />
      </View>
    );
  }

  const headerRight = own ? (
    <View ref={settingsRef} collapsable={false}>
      <IconButton icon="menu-outline" size={layout.headerIcon} label="Settings" onPress={() => setSettingsOpen(true)} testID="profile-settings-open" />
    </View>
  ) : (
    <IconButton icon="share-outline" size={layout.headerIcon} label="Share profile" onPress={() => void share()} testID="profile-share" />
  );

  const empty = () => {
    switch (tab) {
      case "saved":
        return (
          <EmptyState
            icon="bookmark-outline"
            title="Nothing saved yet"
            message="Tap Save on a beat in the feed and it waits for you here."
            action={{ label: "Open Home", onPress: () => router.navigate(ROUTES.artistFeed), testID: "profile-saved-empty-home" }}
            fill={false}
            testID="profile-saved-empty"
          />
        );
      case "shop":
        return own ? (
          <EmptyState
            icon="pricetag-outline"
            title="Nothing in your Shop yet"
            message="List a beat, kit or service today and start selling from your profile."
            action={{ label: "Post to Shop", icon: "add", onPress: () => router.push(shopRoutes.post), testID: "profile-shop-empty-new" }}
            fill={false}
            testID="profile-shop-empty"
          />
        ) : (
          <EmptyState icon="pricetag-outline" title="Nothing for sale yet" fill={false} testID="profile-shop-empty" />
        );
      case "purchases":
        return (
          <EmptyState
            icon="bag-handle-outline"
            title="No purchases yet"
            message="Licenses and kits you buy show up here."
            action={{ label: "Browse the Shop", onPress: () => router.push(shopRoutes.home), testID: "profile-purchases-empty-shop" }}
            fill={false}
            testID="profile-purchases-empty"
          />
        );
      default:
        return own ? (
          <EmptyState
            icon="musical-notes-outline"
            title="No posts yet"
            message="Post a beat now, or record a demo over one from the feed."
            action={{ label: "Find a beat", onPress: () => router.navigate(ROUTES.artistFeed), testID: "profile-posts-empty-home" }}
            fill={false}
            testID="profile-posts-empty"
          />
        ) : (
          <EmptyState icon="musical-notes-outline" title="No posts yet" fill={false} testID="profile-posts-empty" />
        );
    }
  };

  const content = () => {
    if ((!ready && !error) || status === "loading") return <LoadingState label="Loading profile…" fill={false} testID="profile-loading" />;
    if (error || status === "error") {
      return (
        <ErrorState
          title="Couldn't load this profile"
          message="Check your connection and try again."
          action={{ label: "Try again", icon: "refresh", onPress: () => { void refresh(); if (status === "error") void loadProfile(id); }, testID: "profile-retry" }}
          fill={false}
          testID="profile-error"
        />
      );
    }
    const tiles = tab === "saved" ? saved : tab === "purchases" ? bought : tab === "shop" ? shop : posts;
    return (
      <>
        {tab === "posts" && own ? (
          <View style={styles.drafts} testID="profile-drafts">
            {hasDrafts ? <AppText variant="meta" tone="secondary" style={styles.draftsLabel}>Drafts</AppText> : null}
            <FadeScroll contentContainerStyle={styles.draftsRow}>
              {drafts.map((draft, index) => (
                <DraftChip key={draft.id} draft={draft} index={index} />
              ))}
            </FadeScroll>
          </View>
        ) : null}
        {tab === "shop" && ownListings.length > 0 ? (
          <View style={styles.store}>
            <StoreRow
              title={own ? "Your shop" : `${name}'s shop`}
              detail={ownListings.length === 1 ? "1 listing for sale" : `${ownListings.length} listings for sale`}
              onPress={() => router.push(shopRoutes.store(id))}
            />
          </View>
        ) : null}
        {tiles.length === 0 ? <View style={styles.empty}>{empty()}</View> : <ProfileGrid key={tab} tiles={tiles} width={width} testID={`profile-${tab}`} />}
      </>
    );
  };

  return (
    <View style={styles.root} testID={own ? "profile" : "public-profile"}>
      <Header inset onBack={own && !profileId ? undefined : back} right={headerRight} />
      <ScrollView ref={scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.identity}>
          <ProfileAvatar name={name} seed={handle} uri={own ? viewerProfile.avatarUri : profile?.avatarUri} testID="profile-avatar" />
          <View style={styles.names}>
            <AppText variant="title" numberOfLines={1} testID="profile-name">{name}</AppText>
            <AppText variant="caption" tone="secondary" numberOfLines={1} testID="profile-handle">@{handle}</AppText>
          </View>

          <View style={styles.stats} testID="profile-stats">
            <Stat value={followers} label="Followers" testID="profile-followers" />
            <Stat value={followingCount} label="Following" testID="profile-following" />
            <Stat value={plays} label="Plays" testID="profile-plays" />
          </View>

          {bio ? (
            <AppText variant="caption" align="center" numberOfLines={3} style={styles.bio} testID="profile-bio">{bio}</AppText>
          ) : null}

          {own ? (
            <View style={styles.actions}>
              <Button label="Edit profile" variant="secondary" size="sm" onPress={() => router.push(ROUTES.profileSettings as Href)} style={styles.action} testID="profile-edit" />
              <Button label="Share profile" variant="secondary" size="sm" onPress={() => void share()} style={styles.action} testID="profile-share" />
            </View>
          ) : (
            <View style={styles.actions}>
              <Animated.View style={[styles.action, followPulse.style]}>
                <Button
                  label={following ? "Following" : "Follow"}
                  icon={following ? "checkmark" : "person-add-outline"}
                  variant={following ? "secondary" : "primary"}
                  size="sm"
                  fullWidth
                  onPress={toggleFollow}
                  accessibilityHint={following ? `Stops following ${name}` : `Follows ${name}`}
                  testID="profile-follow"
                />
              </Animated.View>
              <Button
                label="Message"
                icon="chatbubble-outline"
                variant="secondary"
                size="sm"
                onPress={() => router.push(messagesWithPath(id) as Href)}
                style={styles.action}
                testID="profile-message"
              />
            </View>
          )}

          <View style={styles.listen} testID="profile-links">
            {links.length ? <AppText variant="meta" tone="secondary">Listen on</AppText> : null}
            {links.length ? (
              <View style={styles.platforms}>
                {links.map(({ spec, url }) => (
                  <PlatformButton key={spec.key} icon={spec.icon} label={spec.label} onPress={() => void openMusicLink(spec.key, url)} testID={`profile-link-${spec.key}`} />
                ))}
                {own ? (
                  <Pressable onPress={() => setLinksOpen(true)} accessibilityRole="button" accessibilityLabel="Edit links" style={styles.editLinks} testID="profile-links-edit">
                    <Ionicons name="create-outline" size={20} color={color.textSecondary} />
                  </Pressable>
                ) : null}
              </View>
            ) : own ? (
              <AddLinks onPress={() => setLinksOpen(true)} />
            ) : null}
          </View>
        </View>

        <ProfileTabs tabs={tabs} value={tab} onChange={setTab} />
        {content()}
      </ScrollView>
      {own ? (
        <>
          <ProfileSettingsSheet
            visible={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            onEditLinks={() => setLinksOpen(true)}
            onEditProfile={() => router.push(ROUTES.profileSettings as Href)}
            onDismissed={() => {
              const node = findNodeHandle(settingsRef.current);
              if (node) AccessibilityInfo.setAccessibilityFocus(node);
            }}
          />
          <EditLinksSheet visible={linksOpen} onClose={() => setLinksOpen(false)} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  content: { paddingBottom: layout.scrollEnd },
  identity: { alignItems: "center", paddingHorizontal: layout.gutter, paddingBottom: spacing.lg, gap: spacing.md },
  names: { alignItems: "center", gap: 2, maxWidth: "100%" },
  stats: { flexDirection: "row", alignSelf: "stretch", justifyContent: "center", gap: spacing.xl },
  stat: { alignItems: "center", minWidth: 72 },
  bio: { maxWidth: 320, color: color.text },
  actions: { flexDirection: "row", alignSelf: "stretch", gap: spacing.sm },
  action: { flex: 1 },
  listen: { alignSelf: "stretch", alignItems: "center", gap: spacing.sm },
  platforms: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.md },
  platform: { width: layout.minTouch, height: layout.minTouch, borderRadius: layout.minTouch / 2, alignItems: "center", justifyContent: "center", backgroundColor: color.panel },
  addLinks: { flexDirection: "row", alignItems: "center", gap: spacing.xs, height: 36, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: layout.controlBorder, borderColor: color.divider, borderStyle: "dashed" },
  editLinks: { width: layout.minTouch, height: layout.minTouch, alignItems: "center", justifyContent: "center" },
  drafts: { paddingTop: spacing.md, paddingBottom: spacing.md, gap: spacing.sm },
  draftsLabel: { paddingHorizontal: layout.gutter },
  draftsRow: { paddingHorizontal: layout.gutter, gap: spacing.sm },
  draft: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: layout.minTouch + 4, paddingLeft: spacing.xs, paddingRight: spacing.md, borderRadius: radius.md, backgroundColor: color.panel, maxWidth: 200 },
  draftThumb: { width: 40, height: 40, borderRadius: radius.sm, overflow: "hidden", backgroundColor: color.panel },
  draftNew: { alignItems: "center", justifyContent: "center", backgroundColor: color.primary },
  draftText: { flexShrink: 1 },
  store: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.sm },
  storeRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md },
  storeIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: color.panel },
  storeText: { flex: 1 },
  empty: { paddingHorizontal: layout.gutter, paddingTop: spacing.lg },
});
