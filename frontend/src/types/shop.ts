// Shop (marketplace) domain types. Lane D owns this file. Money is always integer cents.
import type { ListingStatus } from "@/src/contracts/catalog";
import type { PurchaseRecord } from "@/src/contracts/commerce";
import type { MediaRef } from "@/src/contracts/m1";

export type ListingType =
  | "beat"
  | "acapella"
  | "loop"
  | "sample_pack"
  | "drum_kit"
  | "midi_kit"
  | "preset"
  | "service";

export type LicenseTierId = "basic" | "premium" | "trackout" | "unlimited" | "exclusive";
export type DeliveryFormat = "MP3" | "WAV" | "Stems";

/** `null` in a numeric term means unlimited. */
export interface LicenseTerms {
  streams: number | null;
  /** Distribution copies (sales and downloads). */
  copies: number | null;
  musicVideos: number | null;
  /** Radio broadcasting rights. */
  radio: boolean;
  /** Paid live performances. */
  performances: number | null;
  stems: boolean;
  creditRequired: boolean;
}

export interface LicenseTier {
  id: LicenseTierId;
  name: string;
  enabled: boolean;
  priceCents: number;
  files: DeliveryFormat[];
  terms: LicenseTerms;
}

export type ServicePackageId = "basic" | "standard" | "premium";

export interface ServicePackage {
  id: ServicePackageId;
  name: string;
  priceCents: number;
  deliveryDays: number;
  revisions: number;
  includes: string[];
}

export interface BulkDeal {
  buy: number;
  free: number;
}

export interface ListingArtwork {
  /** Flat fill for the tile. */
  color: string;
  /** Ink colour for the motif drawn on the tile. */
  ink: string;
  /** Motif pattern index (0..3). */
  motif: number;
}

export interface ShopProducer {
  id: string;
  name: string;
  handle: string;
  bio: string;
  location: string;
  followers: number;
  color: string;
}

export interface Listing {
  id: string;
  type: ListingType;
  title: string;
  producerId: string;
  producerName: string;
  producerHandle: string;
  artwork: ListingArtwork;
  previewSec: number;
  bpm: number | null;
  musicalKey: string | null;
  genre: string;
  moods: string[];
  tags: string[];
  plays: number;
  likes: number;
  description: string;
  createdAt: string;
  /** Beats only: the license tiers the producer offers. */
  licenses?: LicenseTier[];
  /** Kits, packs, loops, acapellas and presets: one price. */
  priceCents?: number;
  /** Services only. */
  packages?: ServicePackage[];
  /** What ships in a kit or pack, such as "24 808s". */
  contents?: string[];
  freeDownload: boolean;
  offersEnabled: boolean;
  exclusiveAvailable: boolean;
  bulkDeal: BulkDeal | null;
  /** Posted from this device (Post to Shop). */
  local?: boolean;
  /** Bundled audio (`AUDIO` in src/media/catalog.ts) that plays for this listing. Services have none. */
  audioId?: string;
  /** Live listings: the signed preview audio, or null when none was uploaded. Fixtures leave it out. */
  preview?: MediaRef | null;
  /** The beat post this listing sells (server listings only). Null when it has none. */
  postId?: string | null;
  /** Set while posting: the private full file a buyer gets. The server never sends it back. */
  masterPath?: string;
  /** Live listings only. */
  status?: ListingStatus;
  /** Where the Shop preview window starts in the track, in seconds. */
  previewStartSec?: number;
  /** How long the Shop preview window lasts, in seconds (15, 30, 45 or 60). */
  previewLengthSec?: number;
}

export interface CartItem {
  /** Line id. One line per listing and option. */
  id: string;
  listingId: string;
  /** Tier id, package id or "standard" for single-price items. */
  optionId: string;
  optionName: string;
  priceCents: number;
  addedAt: string;
  /** Live sessions: the accepted offer behind an agreed price. */
  offerId?: string;
}

/** A price agreed in Messages. Live sessions also need the accepted offer, which checkout verifies. */
export interface AgreedPrice {
  priceCents: number;
  offerId?: string;
}

export type PaymentMethod = "apple_pay" | "card" | "paypal";

export interface PurchaseFile {
  /** Live purchases only: what to ask the server for. */
  id?: string;
  name: string;
  format: string;
  sizeMb: number;
}

export interface Purchase {
  id: string;
  orderId: string;
  listingId: string;
  listingTitle: string;
  listingType: ListingType;
  producerId: string;
  producerName: string;
  optionId: string;
  optionName: string;
  /** What was actually paid for this line (0 for a bulk freebie or a free download). */
  paidCents: number;
  listCents: number;
  terms?: LicenseTerms;
  /** Services: delivery promise. */
  deliveryDays?: number;
  files: PurchaseFile[];
  /** `online`: paid on the payment page of a live session. */
  paymentMethod: PaymentMethod | "online" | "free";
  purchasedAt: string;
  /** Live purchases only: the server's record, with refunds, deliveries and the licence number. */
  record?: PurchaseRecord;
}

export interface Order {
  id: string;
  purchases: Purchase[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  paymentMethod: Purchase["paymentMethod"];
  createdAt: string;
}

/** Input for Post to Shop. */
export interface ListingDraft {
  type: ListingType;
  title: string;
  fileName: string | null;
  tags: string;
  bpm: string;
  musicalKey: string;
  genre: string;
  mood: string;
  description: string;
  artwork: ListingArtwork;
  previewStart: number;
  /** Preview window length in seconds. Defaults to 30. */
  previewLengthSec?: number;
  /** Bundled audio standing in for the picked file (the picker is simulated). */
  audioId?: string | null;
  /** Live sessions: the uploaded full file and the preview cut from it. A ZIP has no preview. */
  upload?: { master: MediaRef; preview?: MediaRef };
  /** The beat post that this listing sells. */
  postId?: string;
  licenses: LicenseTier[];
  price: string;
  packages: ServicePackage[];
  freeDownload: boolean;
  offersEnabled: boolean;
  bulkDeal: boolean;
  exclusiveAvailable: boolean;
}

export type ShopSort = "popular" | "newest" | "price_low" | "price_high";

export interface ShopFilters {
  types: ListingType[];
  genres: string[];
  bpm: [number, number];
  keys: string[];
  moods: string[];
  price: [number, number];
  /** Only listings that offer this tier. */
  licenses: LicenseTierId[];
  freeOnly: boolean;
}
