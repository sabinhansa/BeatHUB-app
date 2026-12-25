// What a notification says and where it leads. Shared by the list and by taps on a push.
import type { Href } from "expo-router";

import { threadRoute } from "@/src/components/messages/parts";
import { SHOP_ROUTES } from "@/src/components/shop/routes";
import type { IconName } from "@/src/components/ui/IconButton";
import { postRoute, profileRoute, ROUTES } from "@/src/navigation/routes";
import { color } from "@/src/theme";
import type { AppNotification } from "@/src/types/messages";

export const NOTIFICATIONS = ROUTES.notifications as Href;

/** "Ada", "Ada and 1 other", "Ada and 13 others". */
export function whoDidIt({ actor, actorCount }: Pick<AppNotification, "actor" | "actorCount">): string {
  const name = actor?.name ?? "Someone";
  const others = actorCount - 1;
  return others < 1 ? name : `${name} and ${others} ${others === 1 ? "other" : "others"}`;
}

/** The part after the name. For news without a person, the whole sentence. */
export function whatHappened({ kind, preview }: Pick<AppNotification, "kind" | "preview">): string {
  switch (kind) {
    case "like":
      return `liked ${preview ?? "your post"}`;
    case "comment":
      return preview ? `commented: ${preview}` : "commented on your post";
    case "reply":
      return preview ? `replied: ${preview}` : "replied to your comment";
    case "comment_like":
      return "liked your comment";
    case "follow":
      return "started following you";
    case "demo":
      return `recorded a demo on ${preview ?? "your beat"}`;
    case "offer_received":
      return preview ? `sent an offer: ${preview}` : "sent you an offer";
    case "offer_accepted":
      return preview ? `accepted your offer: ${preview}` : "accepted your offer";
    case "offer_declined":
      return preview ? `declined your offer: ${preview}` : "declined your offer";
    case "service_request":
      return preview ? `sent a request: ${preview}` : "sent you a request";
    case "sale":
      return preview ? `You made a sale: ${preview}` : "You made a sale";
    case "order_paid":
      return preview ? `Purchase complete: ${preview}` : "Purchase complete";
    case "order_refunded":
      return preview ? `Order refunded: ${preview}` : "Order refunded";
    case "order_delivered":
      return preview ? `Your order was delivered: ${preview}` : "Your order was delivered";
    default:
      return preview ?? "There is an update on your account";
  }
}

/** News from the Shop or BeatHUB reads as a sentence of its own, without a name in front. */
const IMPERSONAL = ["sale", "order_paid", "order_refunded", "order_delivered", "moderation"];
export const hasActor = (item: Pick<AppNotification, "kind" | "actor">): boolean => item.actor !== null && !IMPERSONAL.includes(item.kind);

export function notificationIcon(kind: string): IconName {
  switch (kind) {
    case "like":
    case "comment_like":
      return "heart";
    case "comment":
    case "reply":
      return "chatbubble";
    case "follow":
      return "person-add";
    case "demo":
      return "mic";
    case "offer_received":
    case "offer_accepted":
    case "offer_declined":
      return "pricetag";
    case "service_request":
      return "construct";
    case "sale":
    case "order_paid":
    case "order_refunded":
    case "order_delivered":
      return "bag-handle";
    default:
      return "information-circle";
  }
}

/** Each kind of news in the colour its action has everywhere else. */
export function notificationTint(kind: string): string {
  switch (kind) {
    case "like":
    case "comment_like":
      return color.like;
    case "demo":
      return color.record;
    case "offer_received":
    case "offer_accepted":
    case "offer_declined":
    case "service_request":
      return color.keep;
    case "sale":
    case "order_paid":
    case "order_refunded":
    case "order_delivered":
      return color.money;
    default:
      return color.primary;
  }
}

/** Where a tap leads, or null when there is nothing to open. */
export function notificationTarget({ kind, targetType, targetId }: { kind?: string; targetType: string | null; targetId: string | null }): Href | null {
  if (kind === "moderation") return ROUTES.decisions as Href;
  if (!targetId) return null;
  switch (targetType) {
    case "post":
      return postRoute(targetId) as Href;
    case "conversation":
      return threadRoute(targetId);
    case "profile":
      return profileRoute(targetId) as Href;
    case "listing":
      return SHOP_ROUTES.listing(targetId);
    case "order":
      return kind === "sale" ? (ROUTES.payouts as Href) : SHOP_ROUTES.purchases;
    default:
      return null;
  }
}
