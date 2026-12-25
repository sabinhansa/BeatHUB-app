import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { haptic, ListingArt } from "@/src/components/shop/common";
import { useShopRoutes } from "@/src/components/shop/routes";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button, ErrorState, FooterBar, Header, IconButton, LoadingState } from "@/src/components/ui";
import type { CartQuote } from "@/src/contracts/commerce";
import { paymentError, problemText } from "@/src/data/commerceText";
import { formatPrice } from "@/src/data/shopPricing";
import { CommerceError } from "@/src/repositories/sandboxRepository";
import { PaymentPage, reservePaymentPage } from "@/src/services/paymentPage";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { toLine } from "@/src/store/useLiveCommerce";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";
import type { CartItem } from "@/src/types/shop";
import { uuid } from "@/src/utils/uuid";

/**
 * Checkout on a live session. The server prices the order and says what can't be bought, and the
 * card is entered on Stripe's page, never here.
 */
export function LiveCheckout({ items, fromCart, onBack }: { items: CartItem[]; fromCart: boolean; onBack: () => void }) {
  const router = useRouter();
  const routes = useShopRoutes();
  const { user } = useApp();
  const { commerce, getListing, removeFromCart, startCheckout, confirmOrder } = useData();
  const { showToast } = useToast();
  const [quote, setQuote] = useState<CartQuote | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [name, setName] = useState(user?.name ?? "");
  const [paying, setPaying] = useState(false);
  // One key per attempt, so a retry after a lost answer opens the same payment instead of a second one.
  const attempt = useRef(uuid());

  const readQuote = commerce?.quote;
  const load = useCallback(async () => {
    if (!readQuote) return;
    setFailure(null);
    try {
      setQuote(await readQuote(items.map(toLine)));
    } catch (cause) {
      setQuote(null);
      setFailure(paymentError(cause));
    }
  }, [items, readQuote]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const pay = async () => {
    if (!quote || paying) return;
    haptic();
    let page: PaymentPage | null = null;
    setPaying(true);
    try {
      page = quote.totalCents > 0 ? reservePaymentPage() : null;
      const { orderId, url } = await startCheckout(items, { licensee: name.trim(), expectedCents: quote.totalCents, clientKey: attempt.current });
      if (!url) page?.discard();
      const outcome = url && page ? await page.open(url) : "finished";
      if (outcome === "opened") {
        // The order screen follows the payment from here.
        router.replace(routes.order(orderId, "opened"));
        return;
      }
      const order = await confirmOrder(orderId, outcome === "left");
      attempt.current = uuid();
      if (order.status !== "canceled") {
        router.replace(routes.order(orderId));
        return;
      }
      showToast("Payment canceled. Nothing was charged.", "info");
    } catch (cause) {
      page?.discard();
      if (cause instanceof CommerceError) attempt.current = uuid();
      showToast(paymentError(cause), "error");
    }
    setPaying(false);
    void load();
  };

  const onlyServices = items.every((item) => getListing(item.listingId)?.type === "service");
  const blocked = quote?.lines.some((line) => line.problem) ?? false;
  const closed = quote && quote.totalCents > 0 && quote.checkout !== "open" ? quote.checkout : null;

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="shop-checkout">
      <Header title="Checkout" onBack={onBack} />
      {failure ? (
        <ErrorState title="Couldn't load your order" message={failure} action={{ label: "Try again", onPress: () => void load() }} />
      ) : !quote ? (
        <LoadingState label="Checking prices…" />
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.group}>
              <AppText variant="heading">Order</AppText>
              {items.map((item, i) => {
                const listing = getListing(item.listingId);
                const line = quote.lines[i];
                if (!line) return null;
                const title = listing?.title ?? "Unavailable";
                return (
                  <View key={item.id} style={styles.line} testID={`checkout-line-${item.listingId}`}>
                    {listing ? <ListingArt artwork={listing.artwork} type={listing.type} size={44} /> : null}
                    <View style={styles.flex}>
                      <AppText variant="bodyStrong" numberOfLines={1}>{title}</AppText>
                      <AppText variant="meta" tone="secondary" numberOfLines={1}>{listing ? `${item.optionName}  ·  ${listing.producerName}` : item.optionName}</AppText>
                      {line.problem ? <AppText variant="meta" tone="error">{problemText(line.problem)}</AppText> : null}
                    </View>
                    {line.problem ? (
                      fromCart ? <IconButton icon="close" size={20} label={`Remove ${title}`} onPress={() => void removeFromCart(item.id)} /> : null
                    ) : (
                      <AppText variant="bodyStrong" tone={line.bulkFree ? "primary" : "default"}>{formatPrice(line.paidCents)}</AppText>
                    )}
                  </View>
                );
              })}
              {quote.discountCents > 0 ? (
                <>
                  <Row label="Subtotal" value={formatPrice(quote.subtotalCents)} />
                  <Row label="Discount" value={`-${formatPrice(quote.discountCents)}`} accent />
                </>
              ) : null}
              <Row label="Total" value={formatPrice(quote.totalCents)} strong />
            </View>
            <View style={styles.group}>
              <AppText variant="heading">Name on the license</AppText>
              <TextInput
                value={name}
                onChangeText={setName}
                maxLength={200}
                autoCapitalize="words"
                autoComplete="name"
                accessibilityLabel="Name on the license"
                placeholder="Your legal or artist name"
                placeholderTextColor={color.outline}
                style={styles.input}
                editable={!paying}
                testID="checkout-licensee"
              />
            </View>
          </ScrollView>
          <FooterBar style={styles.footer}>
            <Button
              label={quote.totalCents > 0 ? `Pay ${formatPrice(quote.totalCents)}` : "Get it free"}
              variant="money"
              icon={quote.totalCents > 0 ? "lock-closed" : "download-outline"}
              fullWidth
              loading={paying}
              disabled={blocked || Boolean(closed) || !name.trim()}
              onPress={() => void pay()}
              testID="checkout-pay"
            />
            <AppText variant="meta" tone={closed ? "error" : "muted"} align="center">
              {closed ? problemText(closed === "closed" ? "checkout_closed" : "web_only") : quote.totalCents > 0 ? onlyServices ? "You pay on Stripe's secure page. If the creator is late, you can cancel." : "You pay on Stripe's secure page. You can cancel until you download a file." : "Your license and files land in Purchases."}
            </AppText>
          </FooterBar>
        </>
      )}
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
  input: { ...textStyles.body, minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel, color: color.text },
  footer: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.xs },
});
