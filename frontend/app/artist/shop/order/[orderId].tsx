import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { ListingArt, PressableScale } from "@/src/components/shop/common";
import { LiveOrderStatus } from "@/src/components/shop/LiveOrderStatus";
import { RecordOver } from "@/src/components/shop/RecordOver";
import { useShopRoutes } from "@/src/components/shop/routes";
import { AppText, Button, EmptyState, IconButton } from "@/src/components/ui";
import { formatPrice } from "@/src/data/shopPricing";
import { EntranceProvider, stagger, usePulse, useStaggeredEntrance } from "@/src/motion";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing } from "@/src/theme";
import type { Purchase } from "@/src/types/shop";

const METHOD_LABEL = { apple_pay: "Apple Pay (demo)", card: "Demo card ending 4242", paypal: "PayPal (demo)", online: "", free: "Free" } as const;

/** Order confirmation: a success pulse, then the details settle in one by one. */
export default function Order() {
  return <EntranceProvider value><OrderConfirmation /></EntranceProvider>;
}

function OrderConfirmation() {
  const { orderId, payment } = useLocalSearchParams<{ orderId: string; payment?: string }>();
  const router = useRouter();
  const routes = useShopRoutes();
  const { commerce, getOrder, getListing } = useData();
  const order = getOrder(String(orderId));
  const pulse = usePulse(1.18);
  const step = { step: stagger.detail, distance: 12 };
  const s0 = useStaggeredEntrance(2, step);
  const s1 = useStaggeredEntrance(4, step);
  const s2 = useStaggeredEntrance(6, step);

  useEffect(() => {
    if (!order) return;
    const t = setTimeout(() => {
      pulse.pulse();
      if (Platform.OS !== "web") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    }, 120);
    return () => clearTimeout(t);
  }, [order?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!order && commerce) return <LiveOrderStatus orderId={String(orderId)} opened={payment === "opened"} />;
  if (!order) {
    return (
      <SafeAreaView style={styles.root}>
        <EmptyState fill icon="receipt-outline" title="Order not found" message="Your purchases are always in your library." action={{ label: "Open purchases", onPress: () => router.replace(routes.purchases) }} />
      </SafeAreaView>
    );
  }

  // Paid for, but gone by then: somebody else's exclusive came first. That line is refunded.
  const missed = order.purchases.filter((p) => p.record && p.record.status !== "paid").length;
  const none = missed === order.purchases.length;
  // One thing bought: go straight to it. Several: the library has them all.
  const only = order.purchases.length === 1 && !none ? order.purchases[0] : null;
  const onlyListing = only ? getListing(only.listingId) : undefined;
  const paid = order.paymentMethod === "online" ? `Paid ${formatPrice(order.totalCents)}.` : `Paid ${formatPrice(order.totalCents)} with ${METHOD_LABEL[order.paymentMethod]}.`;
  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]} testID="shop-order">
      <View style={styles.header}>
        <View style={styles.flex} />
        <IconButton icon="close" size={24} label="Close" onPress={() => router.dismissTo(routes.home)} />
      </View>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Animated.View style={[styles.badge, pulse.style]} accessibilityElementsHidden>
          <Ionicons name={none ? "arrow-undo" : "checkmark"} size={40} color={color.onPrimary} />
        </Animated.View>
        <Animated.View style={[styles.center, s0]}>
          <AppText variant="title" align="center" accessibilityLiveRegion="polite">{none ? "This order was refunded" : order.purchases.every((p) => p.record?.service) ? "Your order is in" : "You own it"}</AppText>
          <AppText variant="body" tone="secondary" align="center">
            {none ? "Your money is on its way back." : order.totalCents > 0 ? paid : "Free order."}
            {missed > 0 && !none ? " One or more items were already gone, and you get that money back." : ""}
            {order.discountCents > 0 && !none ? ` You saved ${formatPrice(order.discountCents)} with a bulk deal.` : ""}
          </AppText>
        </Animated.View>
        <Animated.View style={[styles.list, s1]}>
          {order.purchases.map((p, i) => <OrderLine key={p.id} purchase={p} index={i} art={getListing(p.listingId)} onOpen={() => router.push(routes.purchase(p.id))} />)}
        </Animated.View>
        <Animated.View style={[styles.actions, s2]}>
          {only ? (
            <Button label={only.record?.service || !only.files.length ? "See your order" : "Get your files"} fullWidth icon={only.record?.service || !only.files.length ? "receipt-outline" : "download-outline"} onPress={() => router.replace(routes.purchase(only.id))} testID="order-open" />
          ) : (
            <Button label="Open purchases" fullWidth icon="library-outline" onPress={() => router.replace(routes.purchases)} testID="order-purchases" />
          )}
          {onlyListing ? <RecordOver listing={onlyListing} testID="order-record" /> : null}
          <Button label="Keep shopping" variant="ghost" fullWidth onPress={() => router.dismissTo(routes.home)} />
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}

function OrderLine({ purchase, index, art, onOpen }: { purchase: Purchase; index: number; art: ReturnType<ReturnType<typeof useData>["getListing"]>; onOpen: () => void }) {
  const enter = useStaggeredEntrance(index + 5, { step: stagger.detail });
  return (
    <Animated.View style={enter}>
      <PressableScale onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${purchase.listingTitle}, ${purchase.optionName}`} style={styles.line} testID={`order-line-${purchase.id}`}>
        {art ? <ListingArt artwork={art.artwork} type={art.type} size={44} /> : null}
        <View style={styles.flex}>
          <AppText variant="bodyStrong" numberOfLines={1}>{purchase.listingTitle}</AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>{purchase.optionName}  ·  {purchase.record && purchase.record.status !== "paid" ? "Refunded" : purchase.record?.service ? "In progress" : `${purchase.files.length} ${purchase.files.length === 1 ? "file" : "files"} ready`}</AppText>
        </View>
        <Ionicons name="chevron-forward" size={16} color={color.outline} />
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  flex: { flex: 1 },
  header: { flexDirection: "row", paddingHorizontal: spacing.xs, minHeight: layout.headerHeight },
  body: { paddingHorizontal: layout.gutter, paddingTop: spacing.xl, paddingBottom: layout.scrollEnd, gap: spacing.xl, alignItems: "stretch" },
  badge: { alignSelf: "center", width: 80, height: 80, borderRadius: 40, backgroundColor: color.primary, alignItems: "center", justifyContent: "center" },
  center: { gap: spacing.xs, alignItems: "center" },
  list: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 52 },
  actions: { gap: spacing.sm },
});
