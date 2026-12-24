// Messages (lane M): one-to-one chat between profiles. Everyone has the same profile type, so a
// thread never assumes artist or producer roles. Money is integer cents, times are ISO strings.
import type { OfferAnswer, OfferStatus } from "@/src/contracts/messages";
import type { LicenseTierId, ListingArtwork, ListingType, ServicePackageId } from "@/src/types/shop";

/** Anyone you can message: a feed profile or a Shop storefront, one directory for both. */
export interface ChatProfile {
  id: string;
  name: string;
  /** With the leading @. */
  handle: string;
  /** Flat avatar fill. */
  color: string;
  /** Profile photo (live accounts). Without one the initials show. */
  avatarUri?: string;
}

export type OfferState = OfferStatus;
export type { OfferAnswer };

/** Set on offers and requests between real accounts. The fixture demo leaves it out. */
interface OfferParties {
  offerId?: string;
  buyerId?: string;
}

/** A rich item shared in a bubble. Titles and prices are snapshots so a thread reads the same later. */
export type MessageAttachment =
  | { kind: "beat"; beatId: string; title: string; byline: string; artwork: ListingArtwork }
  | {
      kind: "listing";
      listingId: string;
      listingType: ListingType;
      title: string;
      byline: string;
      artwork: ListingArtwork;
      /** "From $29.99", "$24.99" or "Free". */
      priceLabel: string;
    }
  | { kind: "demo"; demoId: string; title: string; beatTitle: string; byline: string; artwork: ListingArtwork }
  | OfferParties & {
      kind: "offer";
      listingId: string;
      title: string;
      artwork: ListingArtwork;
      tierId: LicenseTierId;
      tierName: string;
      priceCents: number;
      /** The tier's list price, so the card can show the discount. */
      listCents: number;
      state: OfferState;
    }
  | OfferParties & {
      kind: "service_request";
      listingId: string;
      title: string;
      artwork: ListingArtwork;
      packageId: ServicePackageId;
      packageName: string;
      priceCents: number;
      deliveryDays: number;
      /** Only a real request can be answered. */
      state?: OfferState;
    };

export type AttachmentKind = MessageAttachment["kind"];

/** Own messages only: sending (optimistic), sent, delivered, read. `failed` keeps the bubble with a retry. */
export type MessageStatus = "sending" | "sent" | "delivered" | "read" | "failed";

export interface ChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  text: string | null;
  attachment?: MessageAttachment;
  createdAt: string;
  status: MessageStatus;
  /** Taken down by moderation: the bubble says so instead of showing text. */
  removed?: boolean;
}

export interface ChatThread {
  id: string;
  /** The other profile in this 1:1 thread. */
  peerId: string;
  /** Oldest first. */
  messages: ChatMessage[];
  muted: boolean;
  /** The viewer read everything up to this time. */
  lastReadAt: string | null;
}

/** One inbox row. */
export interface ThreadSummary {
  thread: ChatThread;
  peer: ChatProfile;
  last: ChatMessage | null;
  /** "You: Beat: Last Train Out". */
  preview: string;
  unread: number;
}

/** What a composer or the attach sheet sends. */
export interface MessagePayload {
  text?: string;
  attachment?: MessageAttachment;
}

/** Whether a conversation's messages are here yet. `missing` means it can't be opened any more. */
export type ThreadStatus = "loading" | "ready" | "error" | "missing";

/** One row of the notifications list. */
export interface AppNotification {
  id: string;
  kind: string;
  /** Who did it, or null for news from BeatHUB and the Shop. */
  actor: ChatProfile | null;
  /** How many people did this. `actor` is the latest. */
  actorCount: number;
  targetType: string | null;
  targetId: string | null;
  /** The title, price or first words of what it is about. */
  preview: string | null;
  createdAt: string;
  read: boolean;
}
