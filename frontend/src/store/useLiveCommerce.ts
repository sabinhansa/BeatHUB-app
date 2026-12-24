// Payments on a live session: what was bought and sold, and the calls that change it. The server owns
// every price and state. useShopState reads purchases from here instead of the device.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";

import type { CartQuote, CheckoutInput, CheckoutLine, FileKind, ListingFile, OrderRecord, PayoutSummary, PurchaseRecord, SaleRecord, SalePlatform } from "@/src/contracts/commerce";
import type { Page, PageOptions } from "@/src/contracts/m1";
import { enabledTiers } from "@/src/data/shopPricing";
import { SandboxCommerce, toRepoError } from "@/src/repositories/sandboxRepository";
import type { CartItem, Listing, Purchase } from "@/src/types/shop";

const PAGE = 50;
const MAX_PAGES = 10;
export const SALE_PLATFORM: SalePlatform = Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web";

export interface LiveCommerceSource {
  commerce: SandboxCommerce;
  profileId: string | null;
  run: <Value>(task: () => Promise<Value>) => Promise<Value>;
}

export interface LiveCommerce {
  purchases: Purchase[];
  /** The first read finished, whether or not it worked. */
  purchasesReady: boolean;
  purchasesFailed: boolean;
  refreshPurchases: () => Promise<void>;
  quote: (items: CheckoutLine[]) => Promise<CartQuote>;
  checkout: (input: Omit<CheckoutInput, "platform">) => Promise<{ orderId: string; url: string | null }>;
  /** Checks the payment with the server and keeps what was bought. */
  confirm: (orderId: string, leave?: boolean) => Promise<OrderRecord>;
  download: (itemId: string, file: string | "licence") => Promise<string>;
  cancelPurchase: (itemId: string) => Promise<void>;
  acceptDelivery: (itemId: string) => Promise<void>;
  listSales: (options?: PageOptions) => Promise<Page<SaleRecord>>;
  deliverService: (itemId: string, note: string) => Promise<SaleRecord>;
  refundSale: (itemId: string) => Promise<SaleRecord>;
  listFiles: (listingId: string) => Promise<ListingFile[]>;
  attachFile: (listingId: string, kind: FileKind, file: { path: string; name: string }) => Promise<ListingFile[]>;
  payouts: () => Promise<PayoutSummary>;
  payoutSetup: (returnTo: string) => Promise<string>;
}

export const toLine = (item: CartItem): CheckoutLine => ({
  listingId: item.listingId, optionId: item.optionId, ...(item.offerId && { offerId: item.offerId }),
});

const FORMAT = { MP3: "MP3", WAV: "WAV", Stems: "ZIP (stems)", Tagged: "MP3 (tagged)", Package: "ZIP" } as const;

/** The files a listing needs before anybody can buy every option it offers. */
export function neededFiles(listing: Listing): FileKind[] {
  if (listing.type === "service") return [];
  if (listing.type !== "beat") return ["Package"];
  const sold = new Set(enabledTiers(listing).flatMap((tier) => tier.files));
  return [...(["MP3", "WAV", "Stems"] as const).filter((kind) => sold.has(kind)), ...(listing.freeDownload ? ["Tagged" as const] : [])];
}

/** Which of a listing's files an upload can be. Null when it fits none. */
export function fileKindFor(listing: Pick<Listing, "type">, contentType: string): FileKind | null {
  if (listing.type === "service") return null;
  if (listing.type !== "beat") return "Package";
  return contentType === "audio/mpeg" ? "MP3" : contentType === "audio/wav" ? "WAV" : contentType === "application/zip" ? "Stems" : null;
}

export function toPurchase(record: PurchaseRecord): Purchase {
  return {
    id: record.id, orderId: record.orderId, listingId: record.listingId ?? "", listingTitle: record.listingTitle, listingType: record.listingType,
    producerId: record.seller.id ?? "", producerName: record.seller.displayName, optionId: record.optionId, optionName: record.optionName,
    paidCents: record.paidCents, listCents: record.listCents, terms: record.terms ?? undefined, deliveryDays: record.deliveryDays ?? undefined,
    files: record.files.map((file) => ({ id: file.id, name: file.name, format: FORMAT[file.kind], sizeMb: Math.max(0.1, Math.round(file.bytes / 104_857.6) / 10) })),
    paymentMethod: record.paidCents > 0 ? "online" : "free", purchasedAt: record.purchasedAt, record,
  };
}

const newestFirst = (a: Purchase, b: Purchase) => (a.purchasedAt < b.purchasedAt ? 1 : a.purchasedAt > b.purchasedAt ? -1 : a.id < b.id ? 1 : -1);

export function useLiveCommerce(source: LiveCommerceSource | null): LiveCommerce | null {
  const commerce = source?.commerce ?? null;
  const profileId = source?.profileId ?? null;
  const run = source?.run;
  const [byId, setById] = useState<Record<string, Purchase>>({});
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  // Bumped on every account change: a reply that belongs to the previous account is dropped.
  const generation = useRef(0);

  const keep = useCallback((started: number, records: PurchaseRecord[]) => {
    if (started === generation.current) setById((current) => ({ ...current, ...Object.fromEntries(records.map((record) => [record.id, toPurchase(record)])) }));
  }, []);

  const refreshPurchases = useCallback(async () => {
    if (!commerce || !profileId) return;
    const started = generation.current;
    try {
      let cursor: string | null = null;
      for (let pages = 0; pages < MAX_PAGES; pages += 1) {
        const page: Page<PurchaseRecord> = await run!(() => commerce.listPurchases({ cursor, limit: PAGE }));
        keep(started, page.items);
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      if (started === generation.current) setFailed(false);
    } catch (cause) {
      if (started !== generation.current) return;
      console.warn("[shop] Purchases could not be loaded", toRepoError(cause).code);
      setFailed(true);
    }
    if (started === generation.current) setReady(true);
  }, [commerce, keep, profileId, run]);

  useEffect(() => {
    generation.current += 1;
    setById({});
    setFailed(false);
    setReady(false);
    void refreshPurchases();
  }, [refreshPurchases]);

  const purchases = useMemo(() => Object.values(byId).sort(newestFirst), [byId]);

  // Stable while purchases change: screens list these in effect dependencies.
  const actions = useMemo(() => {
    if (!commerce || !run) return null;
    const change = async (task: () => Promise<PurchaseRecord>) => {
      const started = generation.current;
      keep(started, [await run(task)]);
    };
    const calls: Omit<LiveCommerce, "purchases" | "purchasesReady" | "purchasesFailed"> = {
      refreshPurchases,
      quote: (items) => run(() => commerce.quote(items, SALE_PLATFORM)),
      checkout: (input) => run(() => commerce.checkout({ ...input, platform: SALE_PLATFORM })),
      confirm: async (orderId, leave = false) => {
        const started = generation.current;
        const order = await run(() => commerce.confirm(orderId, leave));
        if (order.status === "paid") keep(started, order.items);
        return order;
      },
      download: async (itemId, file) => {
        const url = await run(() => commerce.download(itemId, file));
        // Asking for a file ends the right to cancel.
        if (file !== "licence") void refreshPurchases();
        return url;
      },
      cancelPurchase: (itemId) => change(() => commerce.cancelPurchase(itemId)),
      acceptDelivery: (itemId) => change(() => commerce.acceptDelivery(itemId)),
      listSales: (options) => run(() => commerce.listSales(options)),
      deliverService: (itemId, note) => run(() => commerce.deliverService(itemId, note)),
      refundSale: (itemId) => run(() => commerce.refundSale(itemId)),
      listFiles: (listingId) => run(() => commerce.listFiles(listingId)),
      attachFile: (listingId, kind, file) => run(() => commerce.attachFile(listingId, kind, file)),
      payouts: () => run(() => commerce.payouts()),
      payoutSetup: (returnTo) => run(() => commerce.payoutSetup(returnTo)),
    };
    return calls;
  }, [commerce, keep, refreshPurchases, run]);

  return useMemo(() => actions && { ...actions, purchases, purchasesReady: ready, purchasesFailed: failed }, [actions, failed, purchases, ready]);
}
