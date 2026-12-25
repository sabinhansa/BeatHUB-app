import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { haptic, ListingArt, PressableScale } from "@/src/components/shop/common";
import { LiveCheckout } from "@/src/components/shop/LiveCheckout";
import { useShopRoutes } from "@/src/components/shop/routes";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button, EmptyState, Header, FooterBar } from "@/src/components/ui";
import { dealLabel, formatPrice, optionFor, priceCart } from "@/src/data/shopPricing";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing } from "@/src/theme";
import type { CartItem, PaymentMethod } from "@/src/types/shop";
import { useStopPreviewOnBlur } from "@/src/components/shop/preview";

const METHODS: { id: PaymentMethod; label: string; icon: keyof typeof Ionicons.glyphMap; detail: string }[] = [
  { id: "apple_pay", label: "Apple Pay", icon: "logo-apple", detail: "Face ID, simulated" },
  { id: "card", label: "Card", icon: "card-outline", detail: "Demo Visa ending 4242" },
  { id: "paypal", label: "PayPal", icon: "logo-paypal", detail: "Simulated sign-in" },
];

export default function Checkout() {
  const router = useRouter();
  useStopPreviewOnBlur();
  const routes = useShopRoutes();
  const params = useLocalSearchParams<{ listingId?: string; optionId?: string }>();
  const { cart, commerce, listings, getListing, checkout } = useData();
  const { showToast } = useToast();
  const [method, setMethod] = useState<PaymentMethod>("apple_pay");
  const [paying, setPaying] = useState(false);

  // Buy now checks out one item without touching the cart.
  const items: CartItem[] = useMemo(() => {
    const listing = params.listingId ? getListing(String(params.listingId)) : undefined;
    const option = listing && params.optionId ? optionFor(listing, String(params.optionId)) : null;
    if (listing && option) {
      return [{ id: `${listing.id}:${option.id}`, listingId: listing.id, optionId: option.id, optionName: option.name, priceCents: option.priceCents, addedAt: new Date().toISOString() }];
    }
    return cart;
  }, [cart, getListing, params.listingId, params.optionId]);
  const totals = priceCart(items, listings);

  const back = () => (router.canGoBack() ? router.back() : router.dismissTo(routes.home));

  const pay = async () => {
    haptic();
    setPaying(true);
    try {
      await new Promise((r) => setTimeout(r, 900));
      const order = await checkout(items, method);
      router.replace(routes.order(order.id));
    } catch (cause) {
      setPaying(false);
      showToast(cause instanceof Error ? cause.message : "Payment did not go through. Try again.", "error");
    }
  };

  if (items.length === 0) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <Header title="Checkout" onBack={back} />
        <EmptyState fill icon="bag-outline" title="Nothing to check out" message="Add a license or kit to your cart, then come straight back." action={{ label: "Browse the Shop", onPress: () => router.dismissTo(routes.home) }} />
      </SafeAreaView>
    );
  }

  if (commerce) return <LiveCheckout items={items} fromCart={items === cart} onBack={back} />;

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="shop-checkout">
      <Header title="Checkout" onBack={back} />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.group}>
          <AppText variant="heading">Order</AppText>
          {items.map((item, i) => {
            const listing = getListing(item.listingId);
            const line = totals.lines[i];
            if (!listing) return null;
            return (
              <View key={item.id} style={styles.line}>
                <ListingArt artwork={listing.artwork} type={listing.type} size={44} />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" numberOfLines={1}>{listing.title}</AppText>
                  <AppText variant="meta" tone="secondary" numberOfLines={1}>{item.optionName}  ·  {listing.producerName}</AppText>
                </View>
                <AppText variant="bodyStrong" tone={line.bulkFree ? "primary" : "default"}>{line.bulkFree ? "Free" : formatPrice(line.paidCents)}</AppText>
              </View>
            );
          })}
          {totals.discountCents > 0 ? (
            <>
              <Row label="Subtotal" value={formatPrice(totals.subtotalCents)} />
              <Row label={`Bulk deal (${dealLabel({ buy: 2, free: 1 })})`} value={`-${formatPrice(totals.discountCents)}`} accent />
            </>
          ) : null}
          <Row label="Total" value={formatPrice(totals.totalCents)} strong />
        </View>

        <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Payment method">
          <AppText variant="heading">Pay with</AppText>
          {METHODS.map((m) => {
            const on = m.id === method;
            return (
              <PressableScale
                key={m.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${m.label}, ${m.detail}`}
                onPress={() => { haptic(); setMethod(m.id); }}
                style={[styles.method, on && styles.methodOn]}
                testID={`pay-${m.id}`}
              >
                <Ionicons name={m.icon} size={22} color={color.text} />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{m.label}</AppText>
                  <AppText variant="meta" tone="secondary">{m.detail}</AppText>
                </View>
                <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
              </PressableScale>
            );
          })}
        </View>
      </ScrollView>

      <FooterBar style={styles.footer}>
        {method === "apple_pay" ? (
          <PressableScale
            onPress={() => void pay()}
            disabled={paying}
            accessibilityRole="button"
            accessibilityLabel={`Pay ${formatPrice(totals.totalCents)} with Apple Pay, demo`}
            accessibilityState={{ busy: paying }}
            style={styles.applePay}
            testID="checkout-pay"
          >
            {paying ? <ActivityIndicator color={color.white} /> : (
              <>
                <Ionicons name="logo-apple" size={20} color={color.white} />
                <AppText variant="label" style={styles.applePayText}>Pay {formatPrice(totals.totalCents)}</AppText>
              </>
            )}
          </PressableScale>
        ) : (
          <Button
            label={method === "paypal" ? `Continue with PayPal, ${formatPrice(totals.totalCents)}` : `Pay ${formatPrice(totals.totalCents)}`}
            fullWidth
            loading={paying}
            icon="lock-closed"
            onPress={() => void pay()}
            testID="checkout-pay"
          />
        )}
        <AppText variant="meta" tone="muted" align="center">Demo payment. No money moves and no card is charged.</AppText>
      </FooterBar>
    </SafeAreaView>
  );
}

function Row({ label, value, strong, accent }: { label: string; value: string; strong?: boolean; accent?: boolean }) {
  return (
    <View style={styles.row}>
      <AppText variant={strong ? "heading" : "body"} tone={strong ? "default" : "secondary"} style={styles.flex}>{label}</AppText>
      <AppText variant={strong ? "heading" : "bodyStrong"} tone={accent ? "primary" : "default"}>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  flex: { flex: 1 },
  body: { paddingHorizontal: layout.gutter, paddingTop: spacing.md, paddingBottom: layout.scrollEnd, gap: spacing.xl },
  group: { gap: spacing.md },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center" },
  method: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 2, borderColor: color.transparent },
  // The chosen method stands out: a cyan ring on the selected fill, not just a slightly lighter panel.
  methodOn: { backgroundColor: color.selected, borderColor: color.primary },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: color.outline, alignItems: "center", justifyContent: "center" },
  radioOn: { borderColor: color.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.primary },
  footer: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.xs },
  applePay: { height: 48, borderRadius: radius.pill, backgroundColor: color.black, borderWidth: 1, borderColor: color.outline, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs },
  applePayText: { color: color.white },
});
