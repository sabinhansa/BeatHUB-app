import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { postArtwork, postAttachment, SharedPost } from "@/src/components/messages/postAttachment";
import { ListingArt } from "@/src/components/shop/common";
import { AppText, Button, Chip, IconButton, ModalSheet, PressableScale, SheetRow, StaggerItem, SearchField } from "@/src/components/ui";
import { beatAttachment, demoAttachment, listingAttachment, offerAttachment, serviceRequestAttachment } from "@/src/data/messageFixtures";
import { enabledTiers, formatPrice, parsePrice, priceLabel, TYPE_LABEL } from "@/src/data/shopPricing";
import { duration, easing, exit } from "@/src/motion";
import { matchesQuery } from "@/src/repositories/shopRepository";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing, textStyles, weight } from "@/src/theme";
import type { MessageAttachment } from "@/src/types/messages";
import type { LicenseTierId, Listing, ListingArtwork, ServicePackageId } from "@/src/types/shop";

type Step = "menu" | "beat" | "listing" | "demo" | "offer" | "service";

const IN = FadeIn.duration(duration.base).easing(easing.enter);
const OUT = FadeOut.duration(exit(duration.base)).easing(easing.exit);

export interface AttachSheetProps {
  visible: boolean;
  onClose: () => void;
  /** The other profile, so offers and services list their items first. */
  peerId: string;
  peerName: string;
  viewerId: string | null;
  onSend: (attachment: MessageAttachment) => void;
}

/**
 * Attach (+) in a conversation. Five things to share, each one step deep: a beat from the feed,
 * a Shop listing, your demo, a license offer (listing, tier and price) or a service request
 * (service and package). Steps crossfade inside one sheet.
 */
export function AttachSheet({ visible, onClose, peerId, peerName, viewerId, onSend }: AttachSheetProps) {
  const { listings, demos, sandboxAuth, loadProfile, profilePosts, savedPosts } = useData();
  const live = sandboxAuth !== null;
  const { height } = useWindowDimensions();
  const [step, setStep] = useState<Step>("menu");
  const reset = () => setStep("menu");
  const send = (a: MessageAttachment | null) => {
    if (!a) return;
    onSend(a);
    onClose();
  };

  const ownerFirst = (list: Listing[]) => {
    const rank = (l: Listing) => (l.producerId === peerId ? 0 : l.producerId === viewerId ? 1 : 2);
    return [...list].sort((a, b) => rank(a) - rank(b));
  };
  // Live: beats and demos are posts on the server. Both people's posts load when the sheet opens.
  useEffect(() => {
    if (!live || !visible) return;
    void loadProfile(peerId);
    if (viewerId) void loadProfile(viewerId);
  }, [live, loadProfile, peerId, viewerId, visible]);
  const posts = useMemo(() => {
    if (!live || !visible) return { beats: [], demos: [] };
    const of = (id: string | null, byline: string) => (id ? profilePosts(id).map((post) => ({ ...post, byline })) : []);
    const mine = of(viewerId, "You");
    const saved = savedPosts.map((post) => ({ id: post.id, kind: post.kind, title: post.title, byline: post.author.displayName }));
    const seen = new Set<string>();
    const beatsOnce = [...of(peerId, peerName), ...mine, ...saved].filter((post) => post.kind === "beat" && !seen.has(post.id) && seen.add(post.id));
    return { beats: beatsOnce, demos: mine.filter((post) => post.kind === "demo") };
  }, [live, peerId, peerName, profilePosts, savedPosts, viewerId, visible]);
  const beats = useMemo(() => listings.filter((l) => l.type === "beat" && l.id.startsWith("beat_fx_")).reverse(), [listings]);
  // Offers and requests are about their beats and services, or yours; everything when neither of you sells any.
  const between = (list: Listing[]) => {
    const ours = list.filter((l) => l.producerId === peerId || l.producerId === viewerId);
    if (live) return ownerFirst(ours);
    return ownerFirst(ours.length > 0 ? ours : list);
  };
  // The server takes an offer on their beat only where they allow offers. Your own you can always offer.
  const offerable = between(listings.filter((l) => l.type === "beat" && enabledTiers(l).some((t) => t.priceCents > 0) && (!live || l.producerId === viewerId || l.offersEnabled)));
  const services = ownerFirst(listings.filter((l) => l.type === "service" && (!live || l.producerId === peerId)));

  const titles: Record<Step, string> = {
    menu: "Share in chat",
    beat: "Send a beat",
    listing: "Send a Shop listing",
    demo: "Send your demo",
    offer: "Make a license offer",
    service: "Request a service",
  };

  return (
    <ModalSheet visible={visible} onRequestClose={onClose} onDismissed={reset} label={titles[step]} testID="attach-sheet">
      <View style={styles.head}>
        {step !== "menu" ? <IconButton icon="chevron-back" size={layout.headerIcon} label="Back" onPress={reset} testID="attach-back" style={styles.back} /> : null}
        <AppText variant="heading" style={styles.flex}>{titles[step]}</AppText>
      </View>
      <Animated.View key={step} entering={IN} exiting={OUT}>
        {step === "menu" ? (
          <View>
            <SheetRow icon="musical-notes-outline" label="Beat" onPress={() => setStep("beat")} testID="attach-beat" />
            <SheetRow icon="bag-handle-outline" label="Shop listing" onPress={() => setStep("listing")} testID="attach-listing" />
            <SheetRow icon="mic-outline" label="Your demo" onPress={() => setStep("demo")} testID="attach-demo" />
            <SheetRow icon="pricetag-outline" label="License offer" onPress={() => setStep("offer")} testID="attach-offer" />
            <SheetRow icon="construct-outline" label="Service request" onPress={() => setStep("service")} testID="attach-service" />
          </View>
        ) : live && (step === "beat" || step === "demo") ? (
          <PostList kind={step} posts={step === "beat" ? posts.beats : posts.demos} maxHeight={height * 0.6} onPick={(post) => send(postAttachment(post))} />
        ) : step === "beat" ? (
          <ItemList maxHeight={height * 0.6} items={beats} meta={(l) => `${l.producerName}  ·  ${l.bpm ?? ""} BPM`} onPick={(l) => send(beatAttachment(l.id, l))} testID="attach-beats" />
        ) : step === "listing" ? (
          <ItemList maxHeight={height * 0.6} items={ownerFirst(listings.filter((l) => live || l.type !== "beat" || l.id.startsWith("beat_fx_")))} meta={(l) => `${TYPE_LABEL[l.type]}  ·  ${priceLabel(l)}`} onPick={(l) => send(listingAttachment(l))} testID="attach-listings" />
        ) : step === "demo" ? (
          demos.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="mic-outline" size={26} color={color.outline} />
              <AppText variant="body" tone="secondary" align="center">Record a demo on any beat and it shows up here.</AppText>
            </View>
          ) : (
            <ScrollView style={{ maxHeight: height * 0.6 }}>
              {demos.map((d, i) => {
                const beat = listings.find((l) => l.id === d.beatId);
                const title = d.notes.split("\n")[0] || `Demo on ${d.beatTitle}`;
                return (
                  <PickRow key={d.id} index={i} listing={beat} icon="acapella" title={title} meta={`On ${d.beatTitle}  ·  ${d.durationLabel}`} onPress={() => send(demoAttachment({ id: d.id, title, beatId: d.beatId, beatTitle: d.beatTitle, byline: "You" }, beat))} testID={`attach-demo-${d.id}`} />
                );
              })}
            </ScrollView>
          )
        ) : step === "offer" ? (
          <OfferForm empty={live ? `Neither you nor ${peerName} has a beat open to offers.` : undefined} listings={offerable} maxHeight={height * 0.62} onSend={(l, tier, cents) => send(offerAttachment(l, tier, cents))} />
        ) : (
          <ServiceForm empty={live ? `${peerName} doesn't offer any services yet.` : undefined} services={services} maxHeight={height * 0.62} onSend={(l, pkg) => send(serviceRequestAttachment(l, pkg))} />
        )}
      </Animated.View>
    </ModalSheet>
  );
}

function ItemList({ items, meta, onPick, maxHeight, testID, empty }: { empty?: string; items: Listing[]; meta: (l: Listing) => string; onPick: (l: Listing) => void; maxHeight: number; testID: string }) {
  const [query, setQuery] = useState("");
  const shown = items.filter((l) => matchesQuery(l, query));
  return (
    <View>
      <View style={styles.searchRow}>
        <SearchField value={query} onChange={setQuery} placeholder="Search by title, genre or BPM" label="Search" testID={`${testID}-search`} />
      </View>
      <ScrollView style={{ maxHeight }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {shown.length === 0 ? <AppText variant="body" tone="secondary" align="center" style={styles.none}>{items.length === 0 && empty ? empty : "Nothing matches."}</AppText> : null}
        {shown.map((l, i) => (
          <PickRow key={l.id} index={i} listing={l} title={l.title} meta={meta(l)} onPress={() => onPick(l)} testID={`${testID}-${l.id}`} />
        ))}
      </ScrollView>
    </View>
  );
}

/** Live posts: theirs first, then yours and the beats you saved. */
function PostList({ kind, posts, onPick, maxHeight }: { kind: "beat" | "demo"; posts: SharedPost[]; onPick: (post: SharedPost) => void; maxHeight: number }) {
  if (posts.length === 0) {
    return (
      <View style={styles.empty}>
        <Ionicons name={kind === "beat" ? "musical-notes-outline" : "mic-outline"} size={26} color={color.outline} />
        <AppText variant="body" tone="secondary" align="center">
          {kind === "beat" ? "Beats you post or save show up here." : "Post a demo on any beat and it shows up here."}
        </AppText>
      </View>
    );
  }
  return (
    <ScrollView style={{ maxHeight }} showsVerticalScrollIndicator={false}>
      {posts.map((post, i) => (
        <PickRow key={post.id} index={i} artwork={postArtwork(post)} icon={kind === "beat" ? "beat" : "acapella"} title={post.title} meta={post.byline ?? ""} onPress={() => onPick(post)} testID={`attach-${kind}-${post.id}`} />
      ))}
    </ScrollView>
  );
}

function PickRow({ listing, artwork = listing?.artwork, icon, title, meta, onPress, index, selected, testID }: { listing?: Listing; artwork?: ListingArtwork; icon?: Listing["type"]; title: string; meta: string; onPress: () => void; index: number; selected?: boolean; testID?: string }) {
  return (
    <StaggerItem index={index}>
      <PressableScale onPress={onPress} haptics="selection" accessibilityRole="button" accessibilityLabel={`${title}, ${meta}`} accessibilityState={selected === undefined ? undefined : { selected }} style={[styles.pick, selected && styles.pickOn]} testID={testID}>
        {artwork ? <ListingArt artwork={artwork} type={icon ?? listing?.type ?? "beat"} size={44} /> : <View style={styles.artStub} />}
        <View style={styles.flex}>
          <Text style={styles.pickTitle} numberOfLines={1}>{title}</Text>
          <Text style={styles.pickMeta} numberOfLines={1}>{meta}</Text>
        </View>
        {selected ? <Ionicons name="checkmark-circle" size={20} color={color.primary} /> : null}
      </PressableScale>
    </StaggerItem>
  );
}

/** Cents as an editable dollar amount: 63999 -> "639.99", 4000 -> "40". */
const dollars = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));

function OfferForm({ listings, onSend, maxHeight, empty }: { empty?: string; listings: Listing[]; onSend: (l: Listing, tier: LicenseTierId, cents: number) => void; maxHeight: number }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const tiers = listing ? enabledTiers(listing) : [];
  const [tierId, setTierId] = useState<LicenseTierId | null>(null);
  const tier = tiers.find((t) => t.id === tierId) ?? null;
  const [price, setPrice] = useState("");
  const cents = parsePrice(price);
  const choose = (l: Listing) => {
    setListing(l);
    const first = enabledTiers(l).find((t) => t.id === "exclusive") ?? enabledTiers(l)[0];
    setTierId(first?.id ?? null);
    setPrice(first ? dollars(first.priceCents) : "");
  };
  if (!listing) {
    return <ItemList empty={empty} maxHeight={maxHeight} items={listings} meta={(l) => `${l.producerName}  ·  ${priceLabel(l)}`} onPick={choose} testID="offer-listings" />;
  }
  return (
    <View style={styles.form}>
      <PickRow index={0} listing={listing} title={listing.title} meta={`${listing.producerName}  ·  Change`} onPress={() => setListing(null)} testID="offer-change" />
      <View style={styles.field}>
        <Text style={styles.label}>License</Text>
        <View style={styles.chips}>
          {tiers.map((t) => (
            <Chip key={t.id} label={t.name.replace(/ (lease|rights|with stems)$/i, "")} role="radio" selected={t.id === tierId} onPress={() => { setTierId(t.id); setPrice(dollars(t.priceCents)); }} testID={`offer-tier-${t.id}`} />
          ))}
        </View>
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>Your price</Text>
        <View style={styles.priceBox}>
          <Text style={styles.dollar}>$</Text>
          <TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" style={styles.priceInput} placeholder="0" placeholderTextColor={color.outline} accessibilityLabel="Offer price in dollars" testID="offer-price" />
        </View>
        {tier ? <Text style={styles.listed}>{tier.name} is listed at {formatPrice(tier.priceCents)}</Text> : null}
      </View>
      <Button label={cents && tier ? `Send offer for ${formatPrice(cents)}` : "Enter a price"} icon="paper-plane-outline" disabled={!cents || !tier} onPress={() => tier && cents && onSend(listing, tier.id, cents)} testID="offer-send" style={styles.action} />
    </View>
  );
}

function ServiceForm({ services, onSend, maxHeight, empty }: { empty?: string; services: Listing[]; onSend: (l: Listing, pkg: ServicePackageId) => void; maxHeight: number }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [pkg, setPkg] = useState<ServicePackageId>("standard");
  if (!listing) {
    return <ItemList empty={empty} maxHeight={maxHeight} items={services} meta={(l) => `${l.producerName}  ·  ${priceLabel(l)}`} onPick={(l) => { setListing(l); setPkg("standard"); }} testID="service-listings" />;
  }
  const chosen = listing.packages?.find((p) => p.id === pkg);
  return (
    <View style={styles.form}>
      <PickRow index={0} listing={listing} title={listing.title} meta={`${listing.producerName}  ·  Change`} onPress={() => setListing(null)} testID="service-change" />
      <View style={styles.field}>
        <Text style={styles.label}>Package</Text>
        <View style={styles.chips}>
          {(listing.packages ?? []).map((p) => (
            <Chip key={p.id} label={`${p.name}  ${formatPrice(p.priceCents)}`} role="radio" selected={p.id === pkg} onPress={() => setPkg(p.id)} testID={`service-pkg-${p.id}`} />
          ))}
        </View>
        {chosen ? <Text style={styles.listed}>{chosen.deliveryDays} day delivery, {chosen.revisions} revisions</Text> : null}
      </View>
      <Button label="Send request" icon="paper-plane-outline" onPress={() => onSend(listing, pkg)} testID="service-send" style={styles.action} />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", minHeight: layout.minTouch, paddingHorizontal: layout.gutter },
  back: { marginLeft: -spacing.md },
  flex: { flex: 1 },
  searchRow: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  none: { paddingVertical: spacing.xl },
  empty: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl, paddingHorizontal: layout.gutter },
  pick: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingHorizontal: layout.gutter, paddingVertical: spacing.xs },
  pickOn: { backgroundColor: color.panel },
  pickTitle: { ...textStyles.row, ...weight.medium, color: color.text },
  pickMeta: { ...textStyles.meta, color: color.textSecondary },
  artStub: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: color.panel },
  form: { gap: spacing.lg, paddingBottom: spacing.sm },
  field: { gap: spacing.sm, paddingHorizontal: layout.gutter },
  label: { ...textStyles.meta, color: color.textSecondary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  action: { marginHorizontal: layout.gutter },
  priceBox: { flexDirection: "row", alignItems: "center", gap: spacing.xs, height: 48, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  dollar: { ...textStyles.title, color: color.textSecondary },
  priceInput: { ...textStyles.title, color: color.text, flex: 1, paddingVertical: 0, height: "100%" },
  listed: { ...textStyles.meta, color: color.textSecondary },
});
