// Orders, purchases, sales and payouts, as the server returns them (docs/payments.md). Money is
// integer US cents. The app never sends a price it expects to be charged, only the one it showed.
import type { DeliveryFormat, LicenseTerms, ListingType } from "@/src/types/shop";

/** One thing to buy. `optionId` "free" is a beat's tagged free download. */
export interface CheckoutLine {
  listingId: string;
  optionId: string;
  /** An accepted offer, which has its own price. */
  offerId?: string;
}

export type SalePlatform = "ios" | "android" | "web";

/** Why the server refuses a line, a checkout or a change to an order. */
export type CommerceProblem =
  | "listing_sold"
  | "listing_reserved"
  | "own_listing"
  | "option_unavailable"
  | "offer_invalid"
  | "seller_not_ready"
  | "files_missing"
  | "cart_invalid"
  | "price_changed"
  | "checkout_closed"
  | "checkout_expired"
  | "web_only"
  | "not_configured"
  | "email_required"
  | "not_cancelable"
  | "not_refundable"
  | "already_accepted"
  | "invalid_note"
  | "disputed"
  | "invalid_file";

export interface QuoteLine extends CheckoutLine {
  listCents: number;
  paidCents: number;
  bulkFree: boolean;
  problem: CommerceProblem | "not_found" | null;
}

export interface CartQuote {
  lines: QuoteLine[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  /** `web_only`: this app may not sell here. `closed`: nobody can pay right now. */
  checkout: "open" | "web_only" | "closed";
}

export interface CheckoutInput {
  items: CheckoutLine[];
  /** One id per attempt. Repeating it returns the same checkout. */
  clientKey: string;
  /** The name on the licence. */
  licensee: string;
  platform: SalePlatform;
  /** The total on screen. The server refuses a different one instead of charging it. */
  expectedCents: number;
  /** Where the payment page returns to: the app's own address. */
  returnTo: string;
}

export type ItemStatus = "pending" | "paid" | "refunding" | "refunded";
export type RefundReason =
  | "buyer_canceled"
  | "seller_refunded"
  | "service_overdue"
  | "sold_out"
  | "offer_used"
  | "listing_removed"
  | "seller_left"
  | "buyer_left"
  | "dispute"
  | "support";

export interface ServiceProgress {
  dueAt: string | null;
  deliveredAt: string | null;
  acceptedAt: string | null;
  note: string | null;
}

interface OrderItem {
  id: string;
  orderId: string;
  status: ItemStatus;
  /** Null when the listing is gone. */
  listingId: string | null;
  listingTitle: string;
  listingType: ListingType;
  optionId: string;
  optionName: string;
  terms: LicenseTerms | null;
  listCents: number;
  paidCents: number;
  deliveryDays: number | null;
  purchasedAt: string;
  refundReason: RefundReason | null;
  /** Services only. */
  service: ServiceProgress | null;
}

/** Beats sell MP3, WAV and Stems, and give away Tagged. Everything else is one Package. */
export type FileKind = DeliveryFormat | "Tagged" | "Package";

/** A full file behind the seller's own listing. */
export interface ListingFile {
  kind: FileKind;
  name: string;
  bytes: number;
}

export interface PurchasedFile {
  id: string;
  kind: FileKind;
  name: string;
  bytes: number;
}

/** What a buyer sees. */
export interface PurchaseRecord extends OrderItem {
  /** `id` is null when the seller deleted their account. */
  seller: { id: string | null; handle: string; displayName: string };
  canCancel: boolean;
  files: PurchasedFile[];
  licence: { number: string; voided: boolean } | null;
}

/** What a seller sees. */
export interface SaleRecord extends OrderItem {
  buyer: { id: string; handle: string; displayName: string } | null;
  feeCents: number;
  shareCents: number;
  payout: "pending" | "on_hold" | "succeeded" | "reversed" | "canceled" | null;
  payoutDueAt: string | null;
}

export interface OrderRecord {
  id: string;
  status: "pending" | "paid" | "canceled";
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  /** What the card was charged, tax included. Null until paid. */
  chargedCents: number | null;
  createdAt: string;
  items: PurchaseRecord[];
}

export interface PayoutSummary {
  /** `none`: never set up. `incomplete`: Stripe still needs something. */
  state: "none" | "incomplete" | "ready";
  /** BeatHUB's share in basis points. */
  feeBps: number;
  pendingCents: number;
  sentCents: number;
}
