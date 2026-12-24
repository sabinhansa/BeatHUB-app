// Messages and notifications contract, as the `*_v1` functions in docs/messages.md return them.
// Nothing here depends on React or the phone, so another client can share it.
import type { Page, PageOptions, Profile } from "@/src/contracts/m1";
import type { ListingArtwork, ListingType } from "@/src/types/shop";

export type Person = Pick<Profile, "id" | "handle" | "displayName" | "avatar">;

export type OfferStatus = "pending" | "accepted" | "declined" | "withdrawn" | "expired" | "paid";
export type OfferAnswer = "accepted" | "declined" | "withdrawn";

/** The live part of an offer or a service request. */
export interface OfferTerms {
  offerId: string;
  buyerId: string;
  sellerId: string;
  state: OfferStatus;
  expiresAt: string;
}

/** A shared item. The server builds it from ids, so titles and prices can't be forged. */
export type MessageCard =
  | { kind: "beat"; id: string; title: string; byline: string }
  | { kind: "demo"; id: string; title: string; byline: string; beatId: string; beatTitle: string }
  | { kind: "listing"; listingId: string; listingType: ListingType; title: string; byline: string; artwork: ListingArtwork; fromCents: number; manyPrices: boolean }
  | ({ kind: "offer"; listingId: string; title: string; byline: string; artwork: ListingArtwork; optionKey: string; optionName: string; priceCents: number; listCents: number } & OfferTerms)
  | ({ kind: "service_request"; listingId: string; title: string; byline: string; artwork: ListingArtwork; optionKey: string; optionName: string; priceCents: number; deliveryDays: number } & OfferTerms);

/** What a client sends to attach something. */
export type CardInput =
  | { kind: "beat" | "demo"; id: string }
  | { kind: "listing"; listingId: string }
  | { kind: "offer"; listingId: string; optionKey: string; priceCents: number }
  | { kind: "service_request"; listingId: string; optionKey: string };

export interface MessageRecord {
  id: string;
  conversationId: string;
  /** Position in the conversation, starting at 1. Never reused. */
  seq: number;
  senderId: string;
  /** The id the sender chose, so a repeated send is recognised. Null on the other person's messages. */
  clientId: string | null;
  text: string | null;
  card: MessageCard | null;
  createdAt: string;
  /** Taken down by moderation: text and card are gone. */
  removed: boolean;
}

export interface ConversationRecord {
  id: string;
  peer: Person;
  muted: boolean;
  readSeq: number;
  lastSeq: number;
  peerReadSeq: number;
  peerDeliveredSeq: number;
  lastMessage: MessageRecord | null;
  unread: number;
  lastMessageAt: string | null;
}

export type NotificationKind =
  | "like" | "comment" | "reply" | "comment_like" | "follow" | "demo"
  | "offer_received" | "offer_accepted" | "offer_declined" | "service_request"
  | "sale" | "order_paid" | "order_refunded" | "order_delivered" | "moderation";

export interface NotificationRecord {
  id: string;
  /** Usually a `NotificationKind`. A newer server can send one this app does not know yet. */
  kind: NotificationKind | (string & {});
  actor: Person | null;
  /** How many people did this. The actor is the latest. */
  actorCount: number;
  targetType: string | null;
  targetId: string | null;
  preview: string | null;
  createdAt: string;
  read: boolean;
}

/** Which notifications also reach the phone's lock screen. The list in the app shows all of them. */
export interface NotificationPreferences {
  messages: boolean;
  offers: boolean;
  activity: boolean;
  sales: boolean;
}

export interface InboxCounts {
  messages: number;
  notifications: number;
}

export interface OutgoingMessage {
  conversationId: string;
  /** Chosen by the client. Sending the same id again returns the stored message. */
  clientId: string;
  text: string | null;
  card: CardInput | null;
}

/** Hints only: they carry ids, and the client reads the rest through the API. */
export interface InboxEvents {
  /** The connection is up, first time or again. Anything may have been missed before it. */
  onReady(): void;
  /** The connection dropped. It comes back by itself. */
  onDown(): void;
  onMessage(event: { conversationId: string; seq: number }): void;
  onOffer(event: { conversationId: string; seq: number }): void;
  onReceipt(event: { conversationId: string }): void;
  onNotification(): void;
}

export interface TypingChannel {
  /** Tells the other person you are typing. */
  send(): void;
  close(): void;
}

export interface SandboxMessaging {
  listConversations(options?: PageOptions): Promise<Page<ConversationRecord>>;
  getConversation(id: string): Promise<ConversationRecord>;
  /** Finds the conversation with a person, or starts it. */
  openConversation(profileId: string): Promise<ConversationRecord>;
  /** Oldest first. `before` pages back, `after` fills a gap. `more` means there is more in that direction. */
  listMessages(conversationId: string, range?: { before?: number; after?: number; limit?: number }): Promise<{ items: MessageRecord[]; more: boolean }>;
  /** Safe to repeat with the same `clientId`. Rejects with `MessagingError` when the server refuses it. */
  send(message: OutgoingMessage): Promise<MessageRecord>;
  /** Moves the delivered position, and the read position too when `opened`. */
  markConversation(id: string, upTo: number, opened: boolean): Promise<void>;
  setMuted(id: string, muted: boolean): Promise<void>;
  /** Empties the conversation for the signed-in person only. */
  clearConversation(id: string): Promise<void>;
  answerOffer(offerId: string, answer: OfferAnswer): Promise<MessageRecord>;
  listPeople(search: string, limit?: number): Promise<Person[]>;
  counts(): Promise<InboxCounts>;
  listNotifications(options?: PageOptions): Promise<Page<NotificationRecord>>;
  /** Everything up to this time, so one that arrives later stays unread. */
  markNotificationsRead(upTo: string): Promise<void>;
  preferences(): Promise<NotificationPreferences>;
  savePreferences(next: NotificationPreferences): Promise<NotificationPreferences>;
  registerPushToken(token: string, platform: "ios" | "android"): Promise<void>;
  unregisterPushToken(token: string): Promise<void>;
  /** Listens to the signed-in person's own inbox. Returns the way to stop. */
  listen(profileId: string, events: InboxEvents): () => void;
  /** `profileId` is the signed-in person, so typing on their other phone is not shown as the peer's. */
  joinTyping(conversationId: string, profileId: string, onTyping: () => void): TypingChannel;
}

export type MessagingRejection = "invalid_message" | "message_too_long" | "invalid_attachment" | "invalid_offer" | "invalid_answer" | "offer_closed" | "invalid_token";

/** The server refused this one message or answer. Trying the same thing again never helps. */
export class MessagingError extends Error {
  constructor(readonly reason: MessagingRejection) {
    super(`messaging rejected: ${reason}`);
    this.name = "MessagingError";
  }
}
