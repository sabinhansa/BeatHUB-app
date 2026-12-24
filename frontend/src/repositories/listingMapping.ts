// Maps Shop listings between the server's shape (one list of options) and the shape the screens use
// (license tiers for beats, packages for services, one price for everything else).
import type { ListingInput, ListingOption, ListingRecord } from "@/src/contracts/catalog";
import { LICENSE_ORDER } from "@/src/data/shopPricing";
import type { LicenseTier, LicenseTierId, Listing, ServicePackage, ServicePackageId } from "@/src/types/shop";

/** What a listing offers, as the server stores it. */
export function listingOptions(listing: Pick<Listing, "type" | "licenses" | "packages" | "priceCents">): ListingInput["options"] {
  if (listing.type === "beat") return (listing.licenses ?? []).map(({ id, name, enabled, priceCents, files, terms }) => ({ id, name, enabled, priceCents, files, terms }));
  if (listing.type === "service") return (listing.packages ?? []).map(({ id, name, priceCents, deliveryDays, revisions, includes }) => ({ id, name, priceCents, deliveryDays, revisions, includes }));
  return [{ id: "standard", name: "Royalty free license", priceCents: listing.priceCents ?? 0 }];
}

const isTier = (option: ListingOption): option is ListingOption & { id: LicenseTierId; terms: NonNullable<ListingOption["terms"]> } =>
  option.terms !== null && LICENSE_ORDER.includes(option.id as LicenseTierId);

const toTier = (option: ListingOption): LicenseTier[] =>
  isTier(option) ? [{ id: option.id, name: option.name, enabled: option.enabled, priceCents: option.priceCents, files: option.files, terms: option.terms }] : [];

const toPackage = (option: ListingOption): ServicePackage => ({
  id: option.id as ServicePackageId,
  name: option.name,
  priceCents: option.priceCents,
  deliveryDays: option.deliveryDays ?? 1,
  revisions: option.revisions ?? 0,
  includes: option.includes,
});

/** A server listing as the Shop screens show it. */
export function toListing(record: ListingRecord): Listing {
  const shared: Listing = {
    id: record.id,
    type: record.type,
    status: record.status,
    title: record.title,
    producerId: record.seller.id,
    producerName: record.seller.displayName,
    producerHandle: `@${record.seller.handle}`,
    artwork: record.artwork,
    previewSec: record.preview?.durationSec ?? record.previewLengthSec,
    bpm: record.bpm,
    musicalKey: record.musicalKey,
    genre: record.genre,
    moods: record.moods,
    tags: record.tags,
    plays: record.counts.plays,
    likes: record.counts.likes,
    description: record.description,
    createdAt: record.createdAt,
    contents: record.contents.length ? record.contents : undefined,
    freeDownload: record.freeDownload,
    offersEnabled: record.offersEnabled,
    exclusiveAvailable: record.exclusiveAvailable,
    bulkDeal: record.bulkDeal,
    preview: record.preview,
    postId: record.postId,
    previewStartSec: record.previewStartSec,
    previewLengthSec: record.previewLengthSec,
  };
  if (record.type === "beat") return { ...shared, licenses: record.options.flatMap(toTier) };
  if (record.type === "service") return { ...shared, packages: record.options.map(toPackage) };
  return { ...shared, priceCents: record.options[0]?.priceCents ?? 0 };
}

/** A listing built from the Post to Shop form, as `save_listing_v1` takes it. */
export function toListingInput(listing: Listing, id: string): ListingInput {
  return {
    id,
    type: listing.type,
    title: listing.title,
    description: listing.description,
    genre: listing.genre,
    moods: listing.moods,
    tags: listing.tags,
    contents: listing.contents ?? [],
    bpm: listing.bpm,
    musicalKey: listing.musicalKey,
    artwork: listing.artwork,
    audioPath: listing.preview?.path ?? null,
    postId: listing.postId ?? null,
    previewStartSec: listing.previewStartSec ?? 0,
    previewLengthSec: listing.previewLengthSec ?? 30,
    freeDownload: listing.freeDownload,
    offersEnabled: listing.offersEnabled,
    bulkDeal: listing.bulkDeal,
    options: listingOptions(listing),
  };
}
