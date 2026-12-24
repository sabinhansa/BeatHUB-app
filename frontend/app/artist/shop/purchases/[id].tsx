import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { haptic, ListingArt, PlayButton, PressableScale } from "@/src/components/shop/common";
import { LivePurchase } from "@/src/components/shop/LivePurchase";
import { RecordOver } from "@/src/components/shop/RecordOver";
import { useStopPreviewOnBlur } from "@/src/components/shop/preview";
import { useShopRoutes } from "@/src/components/shop/routes";
import { AppText, EmptyState, Header, LoadingState } from "@/src/components/ui";
import { formatPrice, isLimit, termsSummary } from "@/src/data/shopPricing";
import { easing, useCrossfade, usePulse } from "@/src/motion";
import { useData } from "@/src/store/DataContext";
import { codeStyle, color, layout, radius, spacing } from "@/src/theme";
import type { Href } from "expo-router";
import type { PurchaseFile } from "@/src/types/shop";

/** One purchase: its files first, then what the license allows. */
export default function PurchaseDetail() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const router = useRouter();
  const routes = useShopRoutes();
  const { commerce, purchases, getListing } = useData();
  const purchase = purchases.find((p) => p.id === String(id));
  useStopPreviewOnBlur();
  // Opened from Profile > Purchases: Back returns to that tab, not to the Shop stack underneath.
  const back = () => {
    if (from === "profile") router.navigate("/artist/profile" as Href);
    else if (router.canGoBack()) router.back();
    else router.replace(routes.purchases);
  };

  if (!purchase && commerce && !commerce.purchasesReady) return <LoadingState label="Loading your purchase…" />;
  if (!purchase) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <Header title="Purchase" onBack={back} />
        <EmptyState fill icon="receipt-outline" title="Purchase not found" action={{ label: "Open purchases", onPress: () => router.replace(routes.purchases) }} />
      </SafeAreaView>
    );
  }
  const listing = getListing(purchase.listingId);
  const date = new Date(purchase.purchasedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  const record = listing ? <RecordOver listing={listing} testID="purchase-record" /> : null;
  const summary = (
    <View style={styles.card}>
      <AppText variant="bodyStrong">{purchase.optionName}</AppText>
      <AppText variant="meta" tone="secondary">
        {purchase.paidCents ? `Paid ${formatPrice(purchase.paidCents)}` : purchase.listCents ? `Free with a bulk deal (list ${formatPrice(purchase.listCents)})` : "Free download"} on {date}
      </AppText>
      {purchase.terms ? (
        <View style={styles.terms}>
          {termsSummary(purchase.terms).map((line) => {
            const no = isLimit(line);
            return (
              <View key={line} style={styles.termLine}>
                <Ionicons name={no ? "remove" : "checkmark"} size={14} color={no ? color.outline : color.primary} />
                <AppText variant="meta" tone={no ? "muted" : "secondary"}>{line}</AppText>
              </View>
            );
          })}
        </View>
      ) : purchase.record?.service ? null : purchase.deliveryDays ? (
        <AppText variant="meta" tone="secondary">Delivery in {purchase.deliveryDays} days. {purchase.producerName} will message you to start.</AppText>
      ) : (
        <AppText variant="meta" tone="secondary">Royalty free for your releases. Do not resell or share the files as they are.</AppText>
      )}
      {purchase.terms?.creditRequired ? (
        <AppText variant="meta" tone="muted">Credit as: Prod. by {purchase.producerName}</AppText>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="shop-purchase">
      <Header title="Purchase" onBack={back} />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <PressableScale
            onPress={() => listing && router.push(routes.listing(listing.id))}
            disabled={!listing}
            accessibilityRole={listing ? "button" : "text"}
            accessibilityLabel={`${purchase.listingTitle} by ${purchase.producerName}`}
            accessibilityHint={listing ? "Opens it in the Shop" : undefined}
            style={[styles.hero, styles.flex]}
            testID="purchase-listing"
          >
            {listing ? <ListingArt artwork={listing.artwork} type={listing.type} size={64} /> : null}
            <View style={styles.flex}>
              <AppText variant="heading" numberOfLines={2}>{purchase.listingTitle}</AppText>
              <AppText variant="meta" tone="secondary">by {purchase.producerName}</AppText>
            </View>
          </PressableScale>
          {listing ? <PlayButton listing={listing} size={44} testID="purchase-play" /> : null}
        </View>

        {purchase.record ? <LivePurchase purchase={purchase} record={purchase.record} action={record}>{summary}</LivePurchase> : (
          <>
            <View style={styles.group}>
              <AppText variant="heading">Files</AppText>
              {purchase.files.map((f) => <FileRow key={`${f.name}-${f.format}`} file={f} />)}
            </View>
            {record}
            {summary}
            <AppText variant="meta" tone="muted">Order <AppText variant="meta" tone="secondary" style={codeStyle}>{purchase.orderId.replace(/[^a-z0-9]/gi, "").slice(-6).toUpperCase()}</AppText>. Demo files, nothing is downloaded to your device.</AppText>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function FileRow({ file }: { file: PurchaseFile }) {
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const progress = useSharedValue(0);
  const fade = useCrossfade(state === "done");
  const pulse = usePulse();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const ms = Math.min(1400, 500 + file.sizeMb * 3);
  const bar = useAnimatedStyle(() => ({ width: `${progress.value * 100}%`, opacity: progress.value > 0 && progress.value < 1 ? 1 : 0 }));

  const start = () => {
    if (state !== "idle") return;
    haptic();
    setState("loading");
    progress.value = withTiming(1, { duration: ms, easing: easing.move });
    timer.current = setTimeout(() => { setState("done"); pulse.pulse(); }, ms);
  };

  return (
    <PressableScale
      onPress={start}
      accessibilityRole="button"
      accessibilityLabel={state === "done" ? `${file.name} saved` : `Download ${file.name}, ${file.format}, ${file.sizeMb} MB`}
      accessibilityState={{ busy: state === "loading" }}
      style={styles.file}
    >
      <View style={styles.flex}>
        <AppText variant="bodyStrong" numberOfLines={1}>{file.name}</AppText>
        <AppText variant="meta" tone="secondary">{file.format}  ·  {file.sizeMb} MB{state === "done" ? "  ·  Saved" : state === "loading" ? "  ·  Downloading" : ""}</AppText>
        <View style={styles.fileTrack}><Animated.View style={[styles.fileFill, bar]} /></View>
      </View>
      <Animated.View style={[styles.fileIcon, pulse.style]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.offStyle]}>
          <Ionicons name="download-outline" size={22} color={color.text} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.onStyle]}>
          <Ionicons name="checkmark-circle" size={22} color={color.primary} />
        </Animated.View>
      </Animated.View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  flex: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  body: { paddingHorizontal: layout.gutter, paddingBottom: layout.scrollEnd, gap: spacing.lg },
  hero: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  card: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  terms: { gap: 4, marginTop: spacing.xs },
  termLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  group: { gap: spacing.sm },
  file: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.lg, backgroundColor: color.panel },
  fileTrack: { height: 2, marginTop: 6, borderRadius: 1, overflow: "hidden" },
  fileFill: { height: 2, backgroundColor: color.primary },
  fileIcon: { width: layout.minTouch, height: layout.minTouch },
});
