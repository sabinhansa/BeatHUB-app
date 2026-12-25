import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useRef } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { ListingArt, PressableScale } from "@/src/components/shop/common";
import { useShopRoutes } from "@/src/components/shop/routes";
import { AppText, EmptyState, ErrorState, Header, LoadingState } from "@/src/components/ui";
import { formatPrice, TYPE_LABEL } from "@/src/data/shopPricing";
import { useStaggeredEntrance } from "@/src/motion";
import { useData } from "@/src/store/DataContext";
import { color, layout, spacing } from "@/src/theme";
import type { Purchase } from "@/src/types/shop";
import { useStopPreviewOnBlur } from "@/src/components/shop/preview";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Purchases library: everything bought or downloaded free, newest first. */
export default function Purchases() {
  const router = useRouter();
  useStopPreviewOnBlur();
  const routes = useShopRoutes();
  const { commerce, purchases } = useData();
  const refresh = commerce?.refreshPurchases;
  const latest = useRef(refresh);
  latest.current = refresh;
  // Deliveries and refunds happen elsewhere, so coming back reads them again.
  useFocusEffect(useCallback(() => { void latest.current?.(); }, []));
  const back = () => (router.canGoBack() ? router.back() : router.dismissTo(routes.home));
  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="shop-purchases">
      <Header title="Purchases" onBack={back} />
      <FlatList
        data={purchases}
        keyExtractor={(p) => p.id}
        contentContainerStyle={purchases.length ? styles.list : styles.fill}
        renderItem={({ item, index }) => <PurchaseRow purchase={item} index={index} />}
        ListEmptyComponent={
          commerce && !commerce.purchasesReady ? <LoadingState label="Loading your purchases…" />
          : commerce?.purchasesFailed ? <ErrorState title="Couldn't load your purchases" message="Check your connection and try again." action={{ label: "Try again", onPress: () => void commerce.refreshPurchases() }} />
          : <EmptyState fill icon="library-outline" title="No purchases yet" message="Grab a license, kit or service and its files land here right away." action={{ label: "Browse the Shop", onPress: () => router.dismissTo(routes.home) }} />
        }
      />
    </SafeAreaView>
  );
}

function PurchaseRow({ purchase, index }: { purchase: Purchase; index: number }) {
  const router = useRouter();
  const routes = useShopRoutes();
  const { getListing } = useData();
  const listing = getListing(purchase.listingId);
  const enter = useStaggeredEntrance(index);
  return (
    <Animated.View style={enter}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${purchase.listingTitle}, ${purchase.optionName}, bought ${day(purchase.purchasedAt)}`}
        onPress={() => router.push(routes.purchase(purchase.id))}
        style={styles.row}
        testID={`purchase-${purchase.id}`}
      >
        {listing ? <ListingArt artwork={listing.artwork} type={listing.type} size={52} /> : <View style={styles.artFallback} />}
        <View style={styles.text}>
          <AppText variant="bodyStrong" numberOfLines={1}>{purchase.listingTitle}</AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>{purchase.optionName}</AppText>
          <AppText variant="meta" tone="muted" numberOfLines={1}>{TYPE_LABEL[purchase.listingType]}  ·  {purchase.producerName}  ·  {day(purchase.purchasedAt)}</AppText>
        </View>
        <AppText variant="meta" tone={purchase.paidCents ? "default" : "primary"}>{purchase.record && purchase.record.status !== "paid" ? "Refunded" : formatPrice(purchase.paidCents)}</AppText>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  list: { paddingBottom: layout.scrollEnd },
  fill: { flexGrow: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: layout.gutter, paddingVertical: spacing.sm, minHeight: 72 },
  text: { flex: 1, gap: 1 },
  artFallback: { width: 52, height: 52, borderRadius: 8, backgroundColor: color.panel },
});
