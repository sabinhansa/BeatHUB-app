import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { ListingArt } from "@/src/components/shop/common";
import { Button, PressableScale } from "@/src/components/ui";
import { serviceShortName } from "@/src/data/messageFixtures";
import { formatPrice, TYPE_LABEL } from "@/src/data/shopPricing";
import { color, radius, spacing, textStyles, weight } from "@/src/theme";
import type { MessageAttachment } from "@/src/types/messages";
import type { ListingType } from "@/src/types/shop";

export interface AttachmentCardProps {
  attachment: MessageAttachment;
  /** Own cards sit on the volt bubble and use onPrimary ink. */
  own: boolean;
  onOpen: () => void;
  /** Offers you received and have not answered yet. */
  onAccept?: () => void;
  onDecline?: () => void;
  /** An accepted offer you are buying: adds it to the cart. */
  onAddToCart?: () => void;
  testID?: string;
}

function artType(a: MessageAttachment): ListingType {
  switch (a.kind) {
    case "listing":
      return a.listingType;
    case "demo":
      return "acapella";
    case "service_request":
      return "service";
    default:
      return "beat";
  }
}

function lines(a: MessageAttachment): { kicker: string; title: string; meta: string } {
  switch (a.kind) {
    case "beat":
      return { kicker: "Beat", title: a.title, meta: a.byline };
    case "listing":
      return { kicker: TYPE_LABEL[a.listingType], title: a.title, meta: `${a.byline}  ·  ${a.priceLabel}` };
    case "demo":
      return { kicker: "Demo", title: a.title, meta: `${a.byline} on ${a.beatTitle}` };
    case "offer":
      return { kicker: "License offer", title: a.title, meta: a.tierName };
    case "service_request":
      return { kicker: "Service request", title: `${serviceShortName(a.title)}, ${a.packageName} package`, meta: `${formatPrice(a.priceCents)}  ·  ${a.deliveryDays} day delivery` };
  }
}

const OFFER_STATE = { pending: "Waiting for a reply", accepted: "Accepted", declined: "Declined" } as const;

/**
 * A shared item inside a bubble: artwork, type, title and price or tier. Tapping opens the beat,
 * listing or demo. Offers add the price (with the list price struck through) and, for the
 * recipient, Accept and Decline.
 */
export function AttachmentCard({ attachment: a, own, onOpen, onAccept, onDecline, onAddToCart, testID }: AttachmentCardProps) {
  const { kicker, title, meta } = lines(a);
  const ink = own ? color.onPrimary : color.text;
  const sub = own ? color.onPrimary : color.textSecondary;
  const offer = a.kind === "offer" ? a : null;
  return (
    <View style={styles.wrap} testID={testID}>
      <PressableScale onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${kicker}: ${title}. ${meta}`} accessibilityHint="Opens it" style={styles.row}>
        <ListingArt artwork={a.artwork} type={artType(a)} size={56} rounded={radius.md} />
        <View style={styles.text}>
          <Text style={[styles.kicker, { color: sub }]} numberOfLines={1}>{kicker}</Text>
          <Text style={[styles.title, { color: ink }]} numberOfLines={2}>{title}</Text>
          <Text style={[styles.meta, { color: sub }]} numberOfLines={1}>{meta}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={sub} />
      </PressableScale>
      {offer ? (
        <View style={[styles.offer, { borderTopColor: own ? "rgba(15,10,26,0.18)" : color.divider }]}>
          <View style={styles.priceLine}>
            <Text style={[styles.price, { color: ink }]}>{formatPrice(offer.priceCents)}</Text>
            {offer.listCents > offer.priceCents ? <Text style={[styles.list, { color: sub }]}>{formatPrice(offer.listCents)}</Text> : null}
            <View style={styles.flex} />
            {offer.state !== "pending" || !onAccept ? (
              <View style={styles.state} testID={`${testID}-state`}>
                <Ionicons name={offer.state === "accepted" ? "checkmark-circle" : offer.state === "declined" ? "close-circle-outline" : "time-outline"} size={15} color={offer.state === "accepted" && !own ? color.primary : sub} />
                <Text style={[styles.stateText, { color: sub }]}>{OFFER_STATE[offer.state]}</Text>
              </View>
            ) : null}
          </View>
          {offer.state === "pending" && onAccept && onDecline ? (
            <View style={styles.actions}>
              <Button label="Decline" variant="secondary" size="sm" onPress={onDecline} style={styles.flex} testID={`${testID}-decline`} />
              <Button label="Accept" size="sm" icon="checkmark" onPress={onAccept} style={styles.flex} testID={`${testID}-accept`} />
            </View>
          ) : null}
          {offer.state === "accepted" && onAddToCart ? (
            own ? (
              // On the volt bubble the action inverts: canvas fill with volt ink keeps full contrast.
              <PressableScale onPress={onAddToCart} haptics="light" accessibilityRole="button" accessibilityLabel="Add to cart" style={styles.inkButton} testID={`${testID}-cart`}>
                <Ionicons name="bag-add-outline" size={16} color={color.primary} />
                <Text style={styles.inkLabel}>Add to cart</Text>
              </PressableScale>
            ) : (
              <Button label="Add to cart" size="sm" icon="bag-add-outline" onPress={onAddToCart} testID={`${testID}-cart`} />
            )
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56 },
  text: { flex: 1, gap: 1 },
  kicker: { ...textStyles.count },
  title: { ...textStyles.bodyStrong, ...weight.semibold },
  meta: { ...textStyles.meta },
  offer: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, gap: spacing.md },
  priceLine: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  price: { ...textStyles.title },
  list: { ...textStyles.meta, textDecorationLine: "line-through" },
  flex: { flex: 1 },
  state: { flexDirection: "row", alignItems: "center", gap: 4 },
  stateText: { ...textStyles.meta },
  actions: { flexDirection: "row", gap: spacing.sm },
  inkButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, minHeight: 36, borderRadius: radius.pill, backgroundColor: color.onPrimary },
  inkLabel: { ...textStyles.label, color: color.primary },
});
