import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { useShopRoutes } from "@/src/components/shop/routes";
import { ListingArt, PlayButton, PressableScale } from "@/src/components/shop/common";
import { AppText } from "@/src/components/ui";
import { priceLabel, TYPE_LABEL } from "@/src/data/shopPricing";
import { useStaggeredEntrance } from "@/src/motion";
import { color, layout, numericStyle, radius, spacing } from "@/src/theme";
import type { Listing } from "@/src/types/shop";


function metaLine(listing: Listing, showProducer: boolean): string {
  const parts: string[] = showProducer ? [listing.producerName] : [];
  if (listing.type === "beat") {
    if (listing.bpm) parts.push(`${listing.bpm} BPM`);
    if (listing.musicalKey) parts.push(listing.musicalKey);
  } else {
    parts.push(TYPE_LABEL[listing.type]);
  }
  return parts.join("  ·  ");
}

/** Compact list row: art, title, producer and meta, price, preview play. Rows stagger in by 30 ms. */
export function ListingRow({ listing, index = 0, rank, showProducer = true }: { listing: Listing; index?: number; rank?: number; showProducer?: boolean }) {
  const router = useRouter();
  const routes = useShopRoutes();
  const enter = useStaggeredEntrance(index);
  const price = priceLabel(listing);
  return (
    <Animated.View style={enter}>
      <PressableScale
        testID={`listing-row-${listing.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${listing.title}, ${TYPE_LABEL[listing.type]} by ${listing.producerName}, ${price}`}
        onPress={() => router.push(routes.listing(listing.id))}
        style={styles.row}
      >
        {rank !== undefined ? <AppText variant="bodyStrong" tone="muted" style={styles.rank}>{rank}</AppText> : null}
        <ListingArt artwork={listing.artwork} type={listing.type} size={52} />
        <View style={styles.text}>
          <AppText variant="bodyStrong" numberOfLines={1}>{listing.title}</AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>{metaLine(listing, showProducer)}</AppText>
          <AppText variant="meta" tone={price === "Free" ? "primary" : "default"} style={styles.price}>{price}</AppText>
        </View>
        {listing.type !== "service" ? <PlayButton listing={listing} /> : null}
      </PressableScale>
    </Animated.View>
  );
}

/** Square tile for horizontal shelves. Leave the producer out where the shelf already names them. */
export function ListingTile({ listing, index = 0, width = 136, showProducer = true }: { listing: Listing; index?: number; width?: number; showProducer?: boolean }) {
  const router = useRouter();
  const routes = useShopRoutes();
  const enter = useStaggeredEntrance(index);
  const price = priceLabel(listing);
  return (
    <Animated.View style={[{ width }, enter]}>
      <PressableScale
        testID={`listing-tile-${listing.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${listing.title}, ${TYPE_LABEL[listing.type]} by ${listing.producerName}, ${price}`}
        onPress={() => router.push(routes.listing(listing.id))}
        style={styles.tile}
      >
        <View>
          <ListingArt artwork={listing.artwork} type={listing.type} size={width} rounded={radius.lg} />
          {listing.type !== "service" ? (
            <View style={styles.tilePlay}>
              <PlayButton listing={listing} size={32} />
            </View>
          ) : null}
        </View>
        <AppText variant="bodyStrong" numberOfLines={1}>{listing.title}</AppText>
        {showProducer ? (
          <AppText variant="meta" tone="secondary" numberOfLines={1}>
            {listing.producerName}  ·  <AppText variant="meta" tone={price === "Free" ? "primary" : "default"}>{price}</AppText>
          </AppText>
        ) : (
          <AppText variant="meta" tone={price === "Free" ? "primary" : "default"} numberOfLines={1}>{price}</AppText>
        )}
      </PressableScale>
    </Animated.View>
  );
}

/** Service card: name, producer, starting price and fastest delivery. */
export function ServiceCard({ listing, index = 0 }: { listing: Listing; index?: number }) {
  const router = useRouter();
  const routes = useShopRoutes();
  const enter = useStaggeredEntrance(index);
  const fastest = Math.min(...(listing.packages ?? []).map((p) => p.deliveryDays));
  return (
    <Animated.View style={enter}>
      <PressableScale
        testID={`service-card-${listing.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${listing.title} by ${listing.producerName}, ${priceLabel(listing)}, delivery in ${fastest} days`}
        onPress={() => router.push(routes.listing(listing.id))}
        style={styles.service}
      >
        <ListingArt artwork={listing.artwork} type={listing.type} size={40} />
        <View style={styles.text}>
          <AppText variant="bodyStrong" numberOfLines={1}>{listing.title}</AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>{listing.producerName}</AppText>
          <AppText variant="meta" numberOfLines={1}>{priceLabel(listing)}  ·  {fastest} {fastest === 1 ? "day" : "days"}</AppText>
        </View>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: layout.gutter, paddingVertical: spacing.sm, minHeight: 68 },
  rank: { width: 16, textAlign: "center" },
  text: { flex: 1, gap: 1 },
  price: { ...numericStyle, marginTop: 1 },
  tile: { gap: spacing.xs },
  tilePlay: { position: "absolute", right: spacing.sm, bottom: spacing.sm },
  service: { width: 232, flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
});
