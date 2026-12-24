// Core catalog contract: public profile details and Shop listings, as the `*_v1` functions in
// docs/core-catalog.md return them. Table row types are generated in database.ts.
import type { MediaRef, Profile } from "@/src/contracts/m1";
import type { ProfileLinks } from "@/src/types";
import type { BulkDeal, DeliveryFormat, LicenseTerms, ListingArtwork, ListingType } from "@/src/types/shop";

export type { ProfileLinks };

/** Anyone's public profile (`get_profile_v1`). */
export interface ProfileCard extends Profile {
  bio: string;
  location: string;
  links: ProfileLinks;
  createdAt: string;
  counts: { posts: number; listings: number; followers: number; following: number; plays: number };
  /** How the caller and this person follow each other. Only `get_person_v1` and the search functions send it. */
  viewer?: { following: boolean; followedBy: boolean };
}

/** The part of a profile its owner edits outside sign-up. Omitted fields keep their value. */
export type ProfileDetailsInput = Partial<Pick<ProfileCard, "bio" | "location" | "links">>;

/** `sold` is set by checkout when an exclusive license is bought. Sellers cannot set or leave it. */
export type ListingStatus = "draft" | "published" | "sold" | "archived";

/** Beats use the five license tiers, services the three packages, everything else `standard`. */
export type ListingOptionId = "basic" | "premium" | "trackout" | "unlimited" | "exclusive" | "standard";

/** One thing a buyer can pick, with its price. */
export interface ListingOption {
  id: ListingOptionId;
  name: string;
  /** Only the seller sees disabled options. */
  enabled: boolean;
  priceCents: number;
  files: DeliveryFormat[];
  terms: LicenseTerms | null;
  deliveryDays: number | null;
  revisions: number | null;
  includes: string[];
}

/** A Shop listing as the server returns it (`get_listing_v1` and the listing pages). */
export interface ListingRecord {
  id: string;
  type: ListingType;
  status: ListingStatus;
  title: string;
  description: string;
  seller: Pick<Profile, "id" | "handle" | "displayName" | "avatar">;
  artwork: ListingArtwork;
  /** Signed preview audio. Never the paid files. */
  preview: MediaRef | null;
  cover: MediaRef | null;
  previewStartSec: number;
  previewLengthSec: number;
  bpm: number | null;
  musicalKey: string | null;
  genre: string;
  moods: string[];
  tags: string[];
  contents: string[];
  /** The beat post this listing sells. */
  postId: string | null;
  currency: "usd";
  createdAt: string;
  freeDownload: boolean;
  offersEnabled: boolean;
  exclusiveAvailable: boolean;
  bulkDeal: BulkDeal | null;
  options: ListingOption[];
  counts: { plays: number; likes: number };
}

/** What `save_listing_v1` takes. The same `id` updates the listing, so a retry never duplicates it. */
export interface ListingInput {
  id: string;
  type: ListingType;
  title: string;
  description?: string;
  genre?: string;
  moods?: string[];
  tags?: string[];
  contents?: string[];
  bpm?: number | null;
  musicalKey?: string | null;
  artwork: ListingArtwork;
  /** Paths returned by the upload service. The files must belong to the seller. */
  audioPath?: string | null;
  coverPath?: string | null;
  previewStartSec?: number;
  previewLengthSec?: number;
  postId?: string | null;
  freeDownload?: boolean;
  offersEnabled?: boolean;
  bulkDeal?: BulkDeal | null;
  options: (Pick<ListingOption, "id" | "name" | "priceCents"> & Partial<ListingOption>)[];
}

/** Why the server refused a listing. Retrying the same input never helps. */
export type ListingRejection =
  | "invalid_listing"
  | "invalid_option"
  | "missing_option"
  | "invalid_price"
  | "invalid_media"
  | "invalid_post"
  | "listing_sold";
