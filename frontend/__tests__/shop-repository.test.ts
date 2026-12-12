import { MOCK_BEATS } from "@/src/data/mockBeats";
import { FIXTURE_BEATS } from "@/src/data/sandboxFixtures";
import { SHOP_LISTINGS } from "@/src/data/shopFixtures";
import { defaultLicenseTiers, defaultServicePackages } from "@/src/data/shopPricing";
import { matchesQuery, ShopRepository, sortListings } from "@/src/repositories/shopRepository";
import type { ListingDraft } from "@/src/types/shop";

class MemoryStorage {
  values = new Map<string, unknown>();
  async getItem<Value>(key: string, fallback: Value): Promise<Value> { return (this.values.has(key) ? this.values.get(key) : fallback) as Value; }
  async setItem<Value>(key: string, value: Value): Promise<boolean> { this.values.set(key, value); return true; }
}

const user = { id: "producer_kaiyo", name: "Demo User", handle: "@demo" };
const draft = (overrides: Partial<ListingDraft> = {}): ListingDraft => ({
  type: "beat", title: "  Harbor Nights  ", fileName: "harbor.wav", tags: "#dark, 808s night", bpm: "140 bpm", musicalKey: "F minor",
  genre: "Trap", mood: "Dark", description: "Fresh one.", artwork: { color: "#2B1F3D", ink: "#CCFF00", motif: 1 }, previewStart: 30,
  licenses: defaultLicenseTiers(), price: "", packages: defaultServicePackages(), freeDownload: false, offersEnabled: true,
  bulkDeal: true, exclusiveAvailable: false, ...overrides,
});

describe("shop catalog", () => {
  test("every feed beat and mock beat resolves to a beat listing with the same id", async () => {
    const repo = new ShopRepository(new MemoryStorage());
    for (const beat of [...FIXTURE_BEATS, ...MOCK_BEATS]) {
      const found = await repo.getListing(beat.id);
      expect(found?.type).toBe("beat");
      expect(found?.title).toBe(beat.title);
    }
  });

  test("covers every product type with unique ids", () => {
    const types = new Set(SHOP_LISTINGS.map((l) => l.type));
    expect([...types].sort()).toEqual(["acapella", "beat", "drum_kit", "loop", "midi_kit", "preset", "sample_pack", "service"]);
    expect(new Set(SHOP_LISTINGS.map((l) => l.id)).size).toBe(SHOP_LISTINGS.length);
    for (const l of SHOP_LISTINGS) expect(`${l.title} ${l.description}`).not.toMatch(/—/);
  });

  test("search forgives case, hyphens, plurals and near BPM", () => {
    const kit = SHOP_LISTINGS.find((l) => l.id === "kit_low_end_theory")!;
    expect(matchesQuery(kit, "LOW-END")).toBe(true);
    expect(matchesQuery(kit, "drum kits")).toBe(true);
    expect(matchesQuery(kit, "lowfield 808")).toBe(true);
    expect(matchesQuery(kit, "afrobeat")).toBe(false);
    const neon = SHOP_LISTINGS.find((l) => l.id === "beat_fx_01")!;
    expect(matchesQuery(neon, "141")).toBe(true);
    expect(matchesQuery(SHOP_LISTINGS.find((l) => l.id === "beat_fx_02")!, "lofi")).toBe(true);
  });

  test("sorts by price and recency", () => {
    const price = (l: { priceCents?: number }) => l.priceCents ?? 0;
    const items = SHOP_LISTINGS.filter((l) => l.priceCents !== undefined);
    const low = sortListings(items, "price_low", price);
    expect(price(low[0])).toBeLessThanOrEqual(price(low[low.length - 1]));
    const newest = sortListings(items, "newest", price);
    expect(newest[0].createdAt >= newest[1].createdAt).toBe(true);
  });
});

describe("posting", () => {
  test("publishes a beat that persists and leads the catalog", async () => {
    const store = new MemoryStorage();
    const repo = new ShopRepository(store);
    const listing = repo.buildListing(user, draft());
    expect(listing).toMatchObject({ title: "Harbor Nights", producerName: "Kaiyo", bpm: 140, tags: ["dark", "808s", "night"], bulkDeal: { buy: 2, free: 1 }, offersEnabled: false, local: true });
    await repo.publishListing(listing);
    const fresh = new ShopRepository(store);
    expect((await fresh.listListings())[0].id).toBe(listing.id);
  });

  test("kits take one price; free downloads cost nothing", () => {
    const repo = new ShopRepository(new MemoryStorage());
    expect(repo.buildListing(user, draft({ type: "drum_kit", price: "$24.99" })).priceCents).toBe(2499);
    expect(repo.buildListing(user, draft({ type: "drum_kit", price: "24.99", freeDownload: true })).priceCents).toBe(0);
    const service = repo.buildListing(user, draft({ type: "service" }));
    expect(service.packages).toHaveLength(3);
    expect(service.licenses).toBeUndefined();
  });
});

describe("cart and checkout", () => {
  test("cart keeps one line per listing and persists per user", async () => {
    const store = new MemoryStorage();
    const repo = new ShopRepository(store);
    const beat = (await repo.getListing("beat_fx_01"))!;
    await repo.addToCart("u1", beat, "basic");
    const cart = await repo.addToCart("u1", beat, "premium");
    expect(cart).toHaveLength(1);
    expect(cart[0].optionId).toBe("premium");
    expect((await repo.load("u2")).cart).toEqual([]);
    await expect(repo.addToCart("u1", beat, "standard")).rejects.toThrow("Unknown option");
    expect(await repo.removeFromCart("u1", cart[0].id)).toEqual([]);
  });

  test("checkout applies the bulk deal, records purchases with files and empties the cart", async () => {
    const store = new MemoryStorage();
    const repo = new ShopRepository(store);
    const ids = ["kit_low_end_theory", "midi_cinematic_keys", "preset_serum_night"];
    for (const id of ids) await repo.addToCart("u1", (await repo.getListing(id))!, "standard");
    const beat = (await repo.getListing("beat_fx_04"))!;
    await repo.addToCart("u1", beat, "trackout");
    const { cart } = await repo.load("u1");
    const order = await repo.checkout("u1", cart, "apple_pay");
    expect(order.discountCents).toBe(2499);
    expect(order.purchases).toHaveLength(4);
    const beatPurchase = order.purchases.find((p) => p.listingId === "beat_fx_04")!;
    expect(beatPurchase.terms?.stems).toBe(true);
    expect(beatPurchase.files.map((f) => f.format)).toEqual(["MP3", "WAV", "ZIP (stems)", "PDF"]);
    const snapshot = await repo.load("u1");
    expect(snapshot.cart).toEqual([]);
    expect(snapshot.purchases).toHaveLength(4);
    await expect(repo.checkout("u1", [], "card")).rejects.toThrow("empty");
  });

  test("free downloads land in the library without payment", async () => {
    const repo = new ShopRepository(new MemoryStorage());
    const kit = (await repo.getListing("kit_club_tools"))!;
    const purchase = await repo.claimFree("u1", kit);
    expect(purchase).toMatchObject({ paidCents: 0, paymentMethod: "free", listingId: "kit_club_tools" });
    expect((await repo.load("u1")).purchases).toHaveLength(1);
  });
});
