import { isOnDevice } from "@/src/media/deviceFiles";
import { avatarTones } from "@/src/theme/palette";
// Shop repository (lane D). Fixture catalog plus everything posted, carted and bought on this
// device, persisted through the same storage the mock repository uses. Works offline. A live
// backend can replace this class behind DataContext without touching screens.
import { artworkFor, SHOP_LISTINGS, SHOP_PRODUCERS } from "@/src/data/shopFixtures";
import { DEFAULT_PREVIEW_LENGTH, optionFor, parsePrice, priceCart, TYPE_LABEL } from "@/src/data/shopPricing";
import type {
  AgreedPrice,
  CartItem,
  Listing,
  ListingDraft,
  Order,
  PaymentMethod,
  Purchase,
  PurchaseFile,
  ShopProducer,
  ShopSort,
} from "@/src/types/shop";
import type { SessionUser } from "@/src/types";
import { storage } from "@/src/utils/storage";

interface StorageLike {
  getItem<Value>(key: string, fallback: Value): Promise<Value>;
  setItem<Value>(key: string, value: Value): Promise<boolean>;
}

export interface ShopSnapshot {
  listings: Listing[];
  cart: CartItem[];
  purchases: Purchase[];
}

const KEYS = {
  posted: "bh.v2.shop.posted",
  cart: (userId: string) => `bh.v2.users.${userId}.shop.cart`,
  purchases: (userId: string) => `bh.v2.users.${userId}.shop.purchases`,
};

const localId = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export function shopIdentity(user: Pick<SessionUser, "id" | "name" | "handle">): ShopProducer {
  const known = SHOP_PRODUCERS.find((p) => p.id === user.id);
  if (known) return known;
  return { id: user.id, name: user.name, handle: user.handle, bio: "Independent creator on BeatHUB.", location: "", followers: 0, color: avatarTones[0] };
}

/** Lowercase, accent-free and punctuation-free, so "lofi", "Lo-Fi" and "lo fi" all match. */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9#♭]+/g, " ")
    .trim();
}

const squash = (text: string) => normalizeSearch(text).replace(/\s+/g, "");

/**
 * Forgiving search: every word must appear somewhere in the title, producer, genre, moods, tags or
 * type, ignoring case, spaces, hyphens and accents. "120" also matches a BPM within 3.
 */
export function matchesQuery(listing: Listing, query: string): boolean {
  const words = normalizeSearch(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [listing.title, listing.producerName, listing.producerHandle, listing.genre, ...listing.moods, ...listing.tags, TYPE_LABEL[listing.type], listing.musicalKey ?? ""].join(" ");
  const spaced = normalizeSearch(haystack);
  const tight = squash(haystack);
  return words.every((word) => {
    if (/^\d{2,3}$/.test(word) && listing.bpm !== null && Math.abs(listing.bpm - Number(word)) <= 3) return true;
    const stem = word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word;
    return spaced.includes(stem) || tight.includes(stem);
  });
}

export function sortListings(listings: Listing[], sort: ShopSort, price: (l: Listing) => number): Listing[] {
  const list = [...listings];
  switch (sort) {
    case "newest":
      return list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    case "price_low":
      return list.sort((a, b) => price(a) - price(b));
    case "price_high":
      return list.sort((a, b) => price(b) - price(a));
    default:
      return list.sort((a, b) => b.plays - a.plays);
  }
}

const FILES: Record<Listing["type"], (title: string) => PurchaseFile[]> = {
  beat: () => [],
  acapella: (t) => [{ name: `${t} (dry vocals)`, format: "WAV", sizeMb: 86 }, { name: `${t} (harmonies)`, format: "ZIP", sizeMb: 140 }],
  loop: (t) => [{ name: t, format: "WAV", sizeMb: 12 }],
  sample_pack: (t) => [{ name: t, format: "ZIP", sizeMb: 420 }],
  drum_kit: (t) => [{ name: t, format: "ZIP", sizeMb: 260 }],
  midi_kit: (t) => [{ name: t, format: "ZIP (MIDI)", sizeMb: 2 }],
  preset: (t) => [{ name: t, format: "ZIP (presets)", sizeMb: 18 }],
  service: (t) => [{ name: `${t} brief and upload link`, format: "PDF", sizeMb: 1 }],
};

/** Simulated deliverables for a purchased option. */
export function filesFor(listing: Listing, optionId: string): PurchaseFile[] {
  if (listing.type !== "beat") return FILES[listing.type](listing.title);
  const tier = listing.licenses?.find((t) => t.id === optionId);
  const files: PurchaseFile[] = [];
  for (const format of tier?.files ?? ["MP3"]) {
    if (format === "MP3") files.push({ name: `${listing.title} (untagged)`, format: "MP3", sizeMb: 8 });
    if (format === "WAV") files.push({ name: `${listing.title} (untagged)`, format: "WAV", sizeMb: 52 });
    if (format === "Stems") files.push({ name: `${listing.title} trackouts`, format: "ZIP (stems)", sizeMb: 310 });
  }
  files.push({ name: "License agreement", format: "PDF", sizeMb: 1 });
  return files;
}

export class ShopRepository {
  constructor(private readonly store: StorageLike = storage) {}

  private async posted(): Promise<Listing[]> {
    return this.store.getItem<Listing[]>(KEYS.posted, []);
  }

  /** Catalog: listings posted on this device first, then the fixture catalog. */
  async listListings(): Promise<Listing[]> {
    const posted = await this.posted();
    const ids = new Set(posted.map((l) => l.id));
    return [...posted, ...SHOP_LISTINGS.filter((l) => !ids.has(l.id))];
  }

  async getListing(id: string): Promise<Listing | null> {
    return (await this.listListings()).find((l) => l.id === id) ?? null;
  }

  async load(userId: string): Promise<ShopSnapshot> {
    const [listings, cart, purchases] = await Promise.all([
      this.listListings(),
      this.store.getItem<CartItem[]>(KEYS.cart(userId), []),
      this.store.getItem<Purchase[]>(KEYS.purchases(userId), []),
    ]);
    return { listings, cart, purchases };
  }

  /** Builds a listing from a Post to Shop draft. Pure, so the UI can show it before it is stored. */
  buildListing(user: Pick<SessionUser, "id" | "name" | "handle">, draft: ListingDraft, now = new Date()): Listing {
    const identity = shopIdentity(user);
    const bpm = Number(draft.bpm.replace(/[^0-9.]/g, ""));
    const isBeat = draft.type === "beat";
    const isService = draft.type === "service";
    const price = parsePrice(draft.price);
    return {
      id: localId("lst"),
      type: draft.type,
      title: draft.title.trim() || `Untitled ${TYPE_LABEL[draft.type].toLowerCase()}`,
      producerId: identity.id,
      producerName: identity.name,
      producerHandle: identity.handle,
      artwork: draft.artwork ?? artworkFor(0),
      previewSec: draft.previewLengthSec ?? DEFAULT_PREVIEW_LENGTH,
      bpm: Number.isFinite(bpm) && bpm > 0 ? Math.round(bpm) : null,
      musicalKey: draft.musicalKey.trim() || null,
      genre: draft.genre || "Other",
      moods: draft.mood ? [draft.mood] : [],
      tags: draft.tags.split(/[\s,#]+/).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 8),
      plays: 0,
      likes: 0,
      description: draft.description.trim(),
      createdAt: now.toISOString(),
      licenses: isBeat ? draft.licenses : undefined,
      priceCents: !isBeat && !isService ? (draft.freeDownload ? 0 : price ?? 0) : undefined,
      packages: isService ? draft.packages : undefined,
      freeDownload: draft.freeDownload,
      offersEnabled: isBeat && draft.offersEnabled && draft.exclusiveAvailable,
      exclusiveAvailable: isBeat && draft.exclusiveAvailable,
      bulkDeal: draft.bulkDeal ? { buy: 2, free: 1 } : null,
      local: true,
      ...(isService ? {} : {
        audioId: draft.audioId ?? undefined,
        // The server cuts an uploaded preview to the chosen window. A file kept on this device is whole.
        previewStartSec: draft.upload && !isOnDevice(draft.upload.preview?.url) ? 0 : Math.max(0, draft.previewStart),
        previewLengthSec: draft.previewLengthSec ?? DEFAULT_PREVIEW_LENGTH,
      }),
      ...(draft.upload ? { preview: draft.upload.preview ?? null, masterPath: draft.upload.master.path } : {}),
      ...(draft.postId ? { postId: draft.postId } : {}),
    };
  }

  async publishListing(listing: Listing): Promise<Listing> {
    const posted = await this.posted();
    await this.store.setItem(KEYS.posted, [listing, ...posted.filter((l) => l.id !== listing.id)]);
    return listing;
  }

  async setCart(userId: string, cart: CartItem[]): Promise<CartItem[]> {
    await this.store.setItem(KEYS.cart(userId), cart);
    return cart;
  }

  /** Adds one line per listing and option. Picking another option for the same listing replaces it. */
  /** `agreed` comes from an accepted offer in Messages and replaces the list price on this line. */
  async addToCart(userId: string, listing: Listing, optionId: string, now = new Date(), agreed?: AgreedPrice): Promise<CartItem[]> {
    const option = optionFor(listing, optionId);
    if (!option) throw new Error(`Unknown option ${optionId} for ${listing.id}`);
    const cart = await this.store.getItem<CartItem[]>(KEYS.cart(userId), []);
    const priceCents = agreed && agreed.priceCents >= 0 ? Math.round(agreed.priceCents) : option.priceCents;
    const line: CartItem = { id: `${listing.id}:${option.id}`, listingId: listing.id, optionId: option.id, optionName: option.name, priceCents, addedAt: now.toISOString(), ...(agreed?.offerId && { offerId: agreed.offerId }) };
    return this.setCart(userId, [...cart.filter((i) => i.listingId !== listing.id), line]);
  }

  async removeFromCart(userId: string, lineId: string): Promise<CartItem[]> {
    const cart = await this.store.getItem<CartItem[]>(KEYS.cart(userId), []);
    return this.setCart(userId, cart.filter((i) => i.id !== lineId));
  }

  /**
   * Simulated checkout. Prices the lines (bulk deals included), records one purchase per line in
   * the buyer's library and empties the cart. No payment is taken.
   */
  async checkout(userId: string, items: CartItem[], paymentMethod: PaymentMethod | "free", now = new Date()): Promise<Order> {
    if (items.length === 0) throw new Error("The cart is empty.");
    const listings = await this.listListings();
    const totals = priceCart(items, listings);
    const orderId = localId("ord");
    const method = totals.totalCents === 0 ? "free" : paymentMethod;
    const purchases: Purchase[] = items.map((item, index) => {
      const listing = listings.find((l) => l.id === item.listingId);
      if (!listing) throw new Error(`Listing ${item.listingId} is no longer available.`);
      const line = totals.lines[index];
      const tier = listing.licenses?.find((t) => t.id === item.optionId);
      const pkgDays = listing.packages?.find((p) => p.id === item.optionId)?.deliveryDays;
      return {
        id: `${orderId}_${index}`,
        orderId,
        listingId: listing.id,
        listingTitle: listing.title,
        listingType: listing.type,
        producerId: listing.producerId,
        producerName: listing.producerName,
        optionId: item.optionId,
        optionName: item.optionName,
        paidCents: line.paidCents,
        listCents: line.listCents,
        terms: tier?.terms,
        deliveryDays: pkgDays,
        files: filesFor(listing, item.optionId),
        paymentMethod: method,
        purchasedAt: now.toISOString(),
      };
    });
    const existing = await this.store.getItem<Purchase[]>(KEYS.purchases(userId), []);
    await this.store.setItem(KEYS.purchases(userId), [...purchases, ...existing]);
    const bought = new Set(items.map((i) => i.id));
    const cart = await this.store.getItem<CartItem[]>(KEYS.cart(userId), []);
    await this.setCart(userId, cart.filter((i) => !bought.has(i.id)));
    return { id: orderId, purchases, subtotalCents: totals.subtotalCents, discountCents: totals.discountCents, totalCents: totals.totalCents, paymentMethod: method, createdAt: now.toISOString() };
  }

  /** A producer's free download: recorded in the library like a purchase, without the cart. */
  async claimFree(userId: string, listing: Listing, now = new Date()): Promise<Purchase> {
    const optionId = listing.type === "beat" ? "basic" : "standard";
    const purchase: Purchase = {
      id: localId("free"),
      orderId: localId("ord"),
      listingId: listing.id,
      listingTitle: listing.title,
      listingType: listing.type,
      producerId: listing.producerId,
      producerName: listing.producerName,
      optionId,
      optionName: listing.type === "beat" ? "Free download (tagged MP3)" : "Free download",
      paidCents: 0,
      listCents: 0,
      terms: listing.type === "beat" ? { streams: 0, copies: 0, musicVideos: 0, radio: false, performances: 0, stems: false, creditRequired: true } : undefined,
      files: listing.type === "beat" ? [{ name: `${listing.title} (tagged)`, format: "MP3", sizeMb: 8 }] : filesFor(listing, optionId),
      paymentMethod: "free",
      purchasedAt: now.toISOString(),
    };
    const existing = await this.store.getItem<Purchase[]>(KEYS.purchases(userId), []);
    await this.store.setItem(KEYS.purchases(userId), [purchase, ...existing]);
    return purchase;
  }
}

export const shopRepository = new ShopRepository();
