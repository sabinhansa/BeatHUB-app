import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { ListingArt } from "@/src/components/shop/common";
import { useShopRoutes } from "@/src/components/shop/routes";
import { AppText, Button, IconButton, ModalSheet } from "@/src/components/ui";
import { formatPrice, priceCart } from "@/src/data/shopPricing";
import { useStaggeredEntrance } from "@/src/motion";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing } from "@/src/theme";
import type { CartItem, Listing } from "@/src/types/shop";

/** The cart as a sheet: lines, bulk deal savings and one Checkout action. */
export function CartSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const routes = useShopRoutes();
  const { cart, listings, removeFromCart, getListing } = useData();
  const totals = priceCart(cart, listings);

  return (
    <ModalSheet visible={visible} onRequestClose={onClose} label="Cart" testID="shop-cart-sheet">
      <View style={styles.head}>
        <AppText variant="heading">Cart</AppText>
        <AppText variant="meta" tone="secondary">{cart.length} {cart.length === 1 ? "item" : "items"}</AppText>
      </View>
      {cart.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="bag-outline" size={28} color={color.outline} />
          <AppText variant="body" tone="secondary" align="center">Your cart is empty. Pick a license on any beat or kit to add it here.</AppText>
        </View>
      ) : (
        <>
          <ScrollView style={styles.list} contentContainerStyle={styles.listBody}>
            {cart.map((item, i) => {
              const listing = getListing(item.listingId);
              const line = totals.lines[i];
              return listing ? <CartLine key={item.id} index={i} item={item} listing={listing} paid={line.paidCents} free={line.bulkFree} onRemove={() => void removeFromCart(item.id)} /> : null;
            })}
            {totals.dealHints.map((h) => (
              <View key={h.producerId} style={styles.hint}>
                <Ionicons name="pricetag-outline" size={16} color={color.primary} />
                <AppText variant="meta" tone="secondary" style={styles.flex}>
                  Add {h.needed} more from {h.producerName} and one is free.
                </AppText>
              </View>
            ))}
          </ScrollView>
          <View style={styles.totals}>
            {totals.discountCents > 0 ? (
              <>
                <Row label="Subtotal" value={formatPrice(totals.subtotalCents)} />
                <Row label="Bulk deal" value={`-${formatPrice(totals.discountCents)}`} accent />
              </>
            ) : null}
            <Row label="Total" value={formatPrice(totals.totalCents)} strong />
            <Button
              label="Check out now"
              fullWidth
              icon="lock-closed"
              onPress={() => { onClose(); router.push(routes.checkout); }}
              testID="cart-checkout"
            />
          </View>
        </>
      )}
    </ModalSheet>
  );
}

function CartLine({ item, listing, paid, free, onRemove, index }: { item: CartItem; listing: Listing; paid: number; free: boolean; onRemove: () => void; index: number }) {
  const enter = useStaggeredEntrance(index);
  return (
    <Animated.View style={[styles.line, enter]}>
      <ListingArt artwork={listing.artwork} type={listing.type} size={44} />
      <View style={styles.flex}>
        <AppText variant="bodyStrong" numberOfLines={1}>{listing.title}</AppText>
        <AppText variant="meta" tone="secondary" numberOfLines={1}>{item.optionName}</AppText>
      </View>
      <View style={styles.price}>
        {free ? <AppText variant="meta" tone="muted" style={styles.strike}>{formatPrice(item.priceCents)}</AppText> : null}
        <AppText variant="bodyStrong" tone={free ? "primary" : "default"}>{free ? "Free" : formatPrice(paid)}</AppText>
      </View>
      <IconButton icon="close" size={20} tone="secondary" label={`Remove ${listing.title}`} onPress={onRemove} />
    </Animated.View>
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
  flex: { flex: 1 },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  empty: { alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing["2xl"], paddingVertical: spacing["2xl"] },
  list: { flexGrow: 0, maxHeight: 360 },
  listBody: { paddingHorizontal: layout.gutter, gap: spacing.xs },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56 },
  price: { alignItems: "flex-end" },
  strike: { textDecorationLine: "line-through" },
  hint: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start", padding: spacing.md, borderRadius: radius.md, backgroundColor: color.panel, marginTop: spacing.sm },
  totals: { paddingHorizontal: layout.gutter, paddingTop: spacing.md, gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider, marginTop: spacing.sm },
  row: { flexDirection: "row", alignItems: "center" },
});
