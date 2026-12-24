import { Ionicons } from "@expo/vector-icons";
import { Href, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { ReportSheet } from "@/src/components/safety/ReportSheet";
import { shareInChatRoute } from "@/src/components/messages/parts";
import { CartSheet } from "@/src/components/shop/CartSheet";
import { CartButton, ListingArt } from "@/src/components/shop/common";
import { ListingTile } from "@/src/components/shop/ListingCards";
import { CompareSheet, LicensePicker, PackagePicker } from "@/src/components/shop/LicensePicker";
import { ListingFiles } from "@/src/components/shop/ListingFiles";
import { FullPlayer } from "@/src/components/shop/FullPlayer";
import { useStopPreviewOnBlur } from "@/src/components/shop/preview";
import { useShopRoutes } from "@/src/components/shop/routes";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button, EmptyState, ErrorState, FadeScroll, IconButton, LoadingState, ModalSheet, FooterBar } from "@/src/components/ui";
import { paymentError } from "@/src/data/commerceText";
import { dealLabel, defaultOptionId, enabledTiers, formatPrice, optionFor, parsePrice, previewWindowFor, previewWindowLabel, TYPE_LABEL } from "@/src/data/shopPricing";
import { useBeatInfo } from "@/src/hooks/useBeatInfo";
import { usePulse } from "@/src/motion";
import { profileRoute, recordRoute, ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";
import type { Listing } from "@/src/types/shop";

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const routes = useShopRoutes();
  const { getListing, listingsByProducer, cart, commerce, media, addToCart, claimFree, loadListing } = useData();
  const { showToast } = useToast();
  const { user } = useApp();
  const listing = getListing(String(id));
  const [lookup, setLookup] = useState<"loading" | "done" | "failed">("loading");
  const look = useCallback(() => {
    setLookup("loading");
    loadListing(String(id)).then(() => setLookup("done"), () => setLookup("failed"));
  }, [id, loadListing]);
  useEffect(look, [look]);
  const [option, setOption] = useState<string>(listing ? defaultOptionId(listing) : "standard");
  const [compare, setCompare] = useState(false);
  const [offer, setOffer] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const cartPulse = usePulse();

  useEffect(() => { if (listing) setOption(defaultOptionId(listing)); }, [listing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useStopPreviewOnBlur();

  const back = () => (router.canGoBack() ? router.back() : router.replace(routes.home));

  if (!listing) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <View style={styles.header}><IconButton icon="chevron-back" size={layout.headerIcon} label="Back" onPress={back} /></View>
        {lookup === "loading" ? <LoadingState label="Loading listing" /> : lookup === "failed" ? (
          <ErrorState title="Couldn't load this listing" message="Check your connection and try again." action={{ label: "Try again", icon: "refresh", onPress: look, testID: "listing-retry" }} />
        ) : (
          <EmptyState fill icon="pricetag-outline" title="This listing is not in the Shop" message="The creator may have taken it down." action={{ label: "Browse the Shop", onPress: () => router.replace(routes.home) }} />
        )}
      </SafeAreaView>
    );
  }

  const win = previewWindowFor(listing);
  // Offline listings share their id with the beat. The server names the beat post, or none.
  const beatId = listing.postId === undefined ? listing.id : listing.postId;
  const picked = optionFor(listing, option);
  const tiers = enabledTiers(listing);
  const more = listingsByProducer(listing.producerId).filter((l) => l.id !== listing.id).slice(0, 8);
  const inCart = cart.some((c) => c.listingId === listing.id && c.optionId === option);
  const exclusivePicked = option === "exclusive";
  // Viewing your own listing manages it; you do not buy it.
  const own = listing.producerId === user?.id;

  const add = async () => {
    if (!picked) return;
    await addToCart(listing, picked.id);
    cartPulse.pulse();
    showToast(listing.type === "beat" ? `${picked.name} added to cart` : `${listing.title} added to cart`, "success");
  };
  const buyNow = () => {
    if (!picked) return;
    router.push(routes.checkoutWith({ listingId: listing.id, optionId: picked.id }));
  };
  const free = async () => {
    try {
      const purchase = await claimFree(listing);
      showToast("Saved to your purchases", "success");
      router.push(routes.purchase(purchase.id));
    } catch (cause) {
      showToast(commerce ? paymentError(cause) : cause instanceof Error ? cause.message : "Could not download. Try again.", "error");
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="shop-listing">
      <View style={styles.header}>
        <IconButton icon="chevron-back" size={layout.headerIcon} label="Back" onPress={back} testID="listing-back" />
        <View style={styles.flex} />
        <IconButton
          icon={listing.type === "service" ? "chatbubble-ellipses-outline" : "arrow-redo-outline"}
          size={layout.headerIcon}
          label={listing.type === "service" ? `Request ${picked?.name ?? "this package"} in chat` : "Send in chat"}
          onPress={() => router.push(listing.type === "service" ? shareInChatRoute("service", listing.id, option) : shareInChatRoute("listing", listing.id))}
          testID="listing-send-chat"
        />
        <Animated.View style={cartPulse.style}>
          <CartButton count={cart.length} onPress={() => setCartOpen(true)} />
        </Animated.View>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} scrollEnabled={!scrubbing}>
        <View style={styles.hero}>
          <ListingArt artwork={listing.artwork} type={listing.type} size={96} rounded={radius.lg} />
          <View style={styles.heroText}>
            <AppText variant="title" numberOfLines={3} accessibilityLabel={listing.title}>{listing.title}</AppText>
            <Pressable onPress={() => router.push(profileRoute(listing.producerId) as Href)} accessibilityRole="link" accessibilityLabel={`Open ${listing.producerName}'s profile`} style={styles.producer} testID="listing-producer">
              <AppText variant="bodyStrong" tone="primary">{listing.producerName}</AppText>
              <Ionicons name="chevron-forward" size={14} color={color.primary} />
            </Pressable>
            <AppText variant="meta" tone="secondary" numberOfLines={1}>{specLine(listing)}</AppText>
            {win ? <AppText variant="meta" tone="muted" numberOfLines={1} testID="listing-window">{previewWindowLabel(win.startSec, win.lengthSec)}</AppText> : null}
          </View>
        </View>

        {win ? (
          <View style={styles.gutter}>
            <FullPlayer listing={listing} onScrubbingChange={setScrubbing} testID="listing-player" />
          </View>
        ) : null}

        {listing.type === "beat" && !own && beatId ? <RecordOver beatId={beatId} /> : null}

        {listing.bulkDeal ? (
          <View style={styles.deal}>
            <Ionicons name="pricetag-outline" size={16} color={color.primary} />
            <AppText variant="meta" style={styles.flex}>{dealLabel(listing.bulkDeal)} on everything from {listing.producerName}</AppText>
          </View>
        ) : null}

        <View style={styles.section}>
          {listing.type === "beat" ? (
            <>
              <View style={styles.sectionHead}>
                <AppText variant="heading" style={styles.flex}>Choose a license</AppText>
                <Pressable onPress={() => setCompare(true)} accessibilityRole="button" style={styles.link} hitSlop={8} testID="listing-compare">
                  <AppText variant="meta" tone="primary">Compare</AppText>
                </Pressable>
              </View>
              <LicensePicker tiers={tiers} value={option} onChange={setOption} />
              {exclusivePicked && listing.offersEnabled ? (
                <Button label="Make an offer" variant="secondary" icon="chatbubble-ellipses-outline" onPress={() => setOffer(true)} testID="listing-offer" />
              ) : null}
            </>
          ) : listing.type === "service" ? (
            <>
              <AppText variant="heading">Pick a package</AppText>
              <PackagePicker packages={listing.packages ?? []} value={option} onChange={setOption} />
            </>
          ) : listing.contents?.length ? (
            <>
              <AppText variant="heading">What you get</AppText>
              {listing.contents.map((c) => (
                <View key={c} style={styles.contentLine}>
                  <Ionicons name="checkmark" size={16} color={color.primary} />
                  <AppText variant="body">{c}</AppText>
                </View>
              ))}
              <AppText variant="meta" tone="muted">Royalty free for your releases. One price, one license.</AppText>
            </>
          ) : null}
        </View>

        {own && commerce && media ? <ListingFiles listing={listing} /> : null}

        {listing.freeDownload ? (
          <View style={styles.freeRow}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Free download</AppText>
              <AppText variant="meta" tone="secondary">{listing.type === "beat" ? "Tagged MP3 for writing. Buy a license to release." : "The creator shares this one for free."}</AppText>
            </View>
            <Button label="Download" size="sm" variant="secondary" icon="download-outline" onPress={() => void free()} testID="listing-free" />
          </View>
        ) : null}

        {listing.description || listing.tags.length || aboutLine(listing) ? (
        <View style={styles.section}>
          <AppText variant="heading">About</AppText>
          {aboutLine(listing) ? <AppText variant="meta" tone="secondary">{aboutLine(listing)}</AppText> : null}
          {listing.description ? <AppText variant="body" tone="secondary">{listing.description}</AppText> : null}
          {listing.tags.length ? (
            <View style={styles.tags}>
              {listing.tags.map((t) => <AppText key={t} variant="meta" tone="secondary" style={styles.tag}>#{t.replace(/^#/, "")}</AppText>)}
            </View>
          ) : null}
        </View>
        ) : null}

        {own ? null : (
          <Button label="Report this listing" variant="link" size="sm" onPress={() => setReporting(true)} testID="listing-report" />
        )}

        {more.length ? (
          <View style={styles.moreBlock}>
            <View style={[styles.sectionHead, styles.gutter]}>
              <AppText variant="heading" style={styles.flex}>More from {listing.producerName}</AppText>
              <Pressable onPress={() => router.push(routes.store(listing.producerId))} accessibilityRole="link" style={styles.link} hitSlop={8}>
                <AppText variant="meta" tone="secondary">Shop</AppText>
              </Pressable>
            </View>
            <FadeScroll contentContainerStyle={styles.shelf}>
              {more.map((l, i) => <ListingTile key={l.id} listing={l} index={i} width={120} showProducer={false} />)}
            </FadeScroll>
          </View>
        ) : null}
      </ScrollView>

      {own ? (
        <FooterBar style={styles.footer}>
          <View style={styles.footerPrice}>
            <AppText variant="meta" tone="secondary" numberOfLines={1}>Your listing</AppText>
            <AppText variant="title">{picked ? formatPrice(picked.priceCents) : ""}</AppText>
          </View>
          {commerce ? <Button label="Payouts" variant="secondary" onPress={() => router.push(ROUTES.payouts as Href)} testID="listing-own-payouts" /> : null}
          <Button label="View your store" icon="storefront-outline" onPress={() => router.push(routes.store(listing.producerId))} testID="listing-own-store" />
        </FooterBar>
      ) : picked ? (
        <FooterBar style={styles.footer}>
          <View style={styles.footerPrice}>
            <AppText variant="meta" tone="secondary" numberOfLines={1}>{picked.name}</AppText>
            <AppText variant="title">{formatPrice(picked.priceCents)}</AppText>
          </View>
          {picked.priceCents > 0 ? (
            <>
              <Button label={inCart ? "In cart" : "Add to cart"} variant="secondary" icon={inCart ? "checkmark" : "bag-add-outline"} disabled={inCart} onPress={() => void add()} testID="listing-add" />
              <Button label="Buy now" onPress={buyNow} testID="listing-buy" />
            </>
          ) : (
            <Button label="Get it free now" icon="download-outline" onPress={() => void free()} testID="listing-get-free" />
          )}
        </FooterBar>
      ) : null}

      <CompareSheet visible={compare} tiers={tiers} onClose={() => setCompare(false)} onPick={setOption} />
      <OfferSheet visible={offer} listing={listing} onClose={() => setOffer(false)} onSent={(amount) => { setOffer(false); showToast(`Offer of ${formatPrice(amount)} sent to ${listing.producerName}`, "success"); }} />
      <CartSheet visible={cartOpen} onClose={() => setCartOpen(false)} />
      <ReportSheet
        subject={{ type: "listing", id: listing.id, person: { id: listing.producerId, handle: listing.producerHandle.replace(/^@/, ""), displayName: listing.producerName } }}
        visible={reporting}
        onClose={() => setReporting(false)}
        onBlocked={back}
      />
    </SafeAreaView>
  );
}

/** Try the beat before paying for it: shown when the recorder can open this listing's beat. */
function RecordOver({ beatId }: { beatId: string }) {
  const router = useRouter();
  const { load } = useBeatInfo(beatId);
  if (load.status !== "ready") return null;
  return (
    <View style={styles.gutter}>
      <Button label="Record over it first" variant="secondary" icon="mic" fullWidth accessibilityHint="Opens the recorder with this beat. No license needed for a demo." onPress={() => router.push(recordRoute(load.beat.id) as Href)} testID="listing-record" />
    </View>
  );
}

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

/** One quiet spec line under the title: type, then tempo and key where they apply. */
function specLine(listing: Listing): string {
  const parts: string[] = [TYPE_LABEL[listing.type]];
  if (listing.bpm) parts.push(`${listing.bpm} BPM`);
  if (listing.musicalKey) parts.push(listing.musicalKey);
  return parts.join("  ·  ");
}

/** Genre, mood and reach, shown with the description instead of a row of pills. */
function aboutLine(listing: Listing): string {
  const parts: string[] = [];
  if (listing.genre && !/^any/i.test(listing.genre) && listing.genre !== "Other") parts.push(listing.genre);
  parts.push(...listing.moods.slice(0, 2));
  if (listing.type !== "service" && listing.plays > 0) parts.push(`${compact(listing.plays)} plays`);
  return parts.join("  ·  ");
}

function OfferSheet({ visible, listing, onClose, onSent }: { visible: boolean; listing: Listing; onClose: () => void; onSent: (cents: number) => void }) {
  const [text, setText] = useState("");
  const cents = parsePrice(text);
  const ask = listing.licenses?.find((t) => t.id === "exclusive")?.priceCents ?? 0;
  return (
    <ModalSheet visible={visible} onRequestClose={onClose} label="Make an offer" testID="shop-offer-sheet">
      <View style={styles.offer}>
        <AppText variant="heading">Make an offer</AppText>
        <AppText variant="body" tone="secondary">Exclusive rights to {listing.title}. {listing.producerName} asks {formatPrice(ask)} and replies in the app.</AppText>
        <View style={styles.offerInput}>
          <AppText variant="title" tone="secondary">$</AppText>
          <TextInput value={text} onChangeText={setText} keyboardType="decimal-pad" inputMode="decimal" placeholder={String(Math.round((ask * 0.8) / 100))} placeholderTextColor={color.outline} style={styles.offerText} accessibilityLabel="Your offer in dollars" autoFocus />
        </View>
        <Button label={cents ? `Send ${formatPrice(cents)} offer` : "Enter an amount"} fullWidth disabled={!cents} onPress={() => cents && onSent(cents)} />
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", paddingLeft: spacing.xs, paddingRight: spacing.sm, minHeight: layout.headerHeight },
  body: { paddingBottom: layout.scrollEnd, gap: spacing.lg },
  gutter: { paddingHorizontal: layout.gutter },
  hero: { flexDirection: "row", gap: spacing.lg, paddingHorizontal: layout.gutter, alignItems: "center" },
  heroText: { flex: 1, gap: 2 },
  producer: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: layout.minTouch, alignSelf: "flex-start" },
  deal: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginHorizontal: layout.gutter },
  section: { gap: spacing.md, paddingHorizontal: layout.gutter },
  sectionHead: { flexDirection: "row", alignItems: "center" },
  link: { minHeight: layout.minTouch, justifyContent: "center", paddingLeft: spacing.md },
  contentLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  freeRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginHorizontal: layout.gutter, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  tag: { paddingVertical: 2 },
  moreBlock: { gap: spacing.xs },
  shelf: { gap: spacing.md, paddingHorizontal: layout.gutter },
  footer: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: layout.gutter, paddingVertical: spacing.sm },
  footerPrice: { flex: 1 },
  offer: { paddingHorizontal: layout.gutter, gap: spacing.md, paddingBottom: spacing.md },
  offerInput: { flexDirection: "row", alignItems: "center", gap: spacing.xs, height: 52, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  offerText: { ...textStyles.title, flex: 1, color: color.text, paddingVertical: 0 },
});
