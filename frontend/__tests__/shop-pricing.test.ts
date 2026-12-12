import { SHOP_LISTINGS } from "@/src/data/shopFixtures";
import {
  defaultLicenseTiers,
  defaultOptionId,
  enabledTiers,
  formatPrice,
  optionFor,
  parsePrice,
  priceCart,
  priceLabel,
  startingPrice,
  termsSummary,
  termValue,
  validateTiers,
} from "@/src/data/shopPricing";
import type { CartItem, Listing } from "@/src/types/shop";

const listing = (id: string) => SHOP_LISTINGS.find((l) => l.id === id)!;
const line = (l: Listing, optionId: string): CartItem => {
  const option = optionFor(l, optionId)!;
  return { id: `${l.id}:${optionId}`, listingId: l.id, optionId, optionName: option.name, priceCents: option.priceCents, addedAt: "2026-12-01T00:00:00.000Z" };
};

describe("license defaults", () => {
  test("tiers widen their terms and rise in price", () => {
    const tiers = defaultLicenseTiers();
    expect(tiers.map((t) => t.id)).toEqual(["basic", "premium", "trackout", "unlimited", "exclusive"]);
    expect(tiers.find((t) => t.id === "exclusive")!.enabled).toBe(false);
    expect(validateTiers(tiers)).toEqual([]);
    expect(tiers[0].terms.stems).toBe(false);
    expect(tiers[2].terms.stems).toBe(true);
    expect(tiers[3].terms.streams).toBeNull();
  });

  test("validation explains missing prices, no tiers and inverted prices", () => {
    const tiers = defaultLicenseTiers();
    expect(validateTiers(tiers.map((t) => ({ ...t, enabled: false })))).toEqual(["Turn on at least one license."]);
    const zero = tiers.map((t) => (t.id === "basic" ? { ...t, priceCents: 0 } : t));
    expect(validateTiers(zero)).toContain("Set a price for Basic MP3 lease.");
    const inverted = tiers.map((t) => (t.id === "premium" ? { ...t, priceCents: 999 } : t));
    expect(validateTiers(inverted)).toContain("Premium WAV lease costs less than Basic MP3 lease.");
  });

  test("terms read as plain language", () => {
    const [basic, , , unlimited] = defaultLicenseTiers();
    expect(termsSummary(basic.terms)).toEqual([
      "50,000 streams", "2,500 distribution copies", "1 music video", "No radio", "No paid performances", "No stems", "Credit the creator",
    ]);
    expect(termValue(unlimited.terms, "streams")).toBe("Unlimited");
    expect(termValue(basic.terms, "streams")).toBe("50k");
    expect(termValue(basic.terms, "copies")).toBe("2.5k");
    expect(termValue(basic.terms, "radio")).toBe("No");
  });
});

describe("prices", () => {
  test("formats and parses forgivingly", () => {
    expect(formatPrice(2999)).toBe("$29.99");
    expect(formatPrice(3000)).toBe("$30");
    expect(formatPrice(0)).toBe("Free");
    expect(parsePrice("$29.99")).toBe(2999);
    expect(parsePrice(" 30 ")).toBe(3000);
    expect(parsePrice("29,5")).toBe(2950);
    expect(parsePrice("abc")).toBeNull();
  });

  test("starting price and label per listing type", () => {
    const beat = SHOP_LISTINGS.find((l) => l.type === "beat")!;
    expect(startingPrice(beat)).toBe(Math.min(...enabledTiers(beat).map((t) => t.priceCents)));
    expect(priceLabel(beat)).toMatch(/^From \$/);
    expect(priceLabel(listing("kit_low_end_theory"))).toBe("$29.99");
    expect(priceLabel(listing("kit_club_tools"))).toBe("Free");
    expect(priceLabel(listing("svc_mix_master"))).toMatch(/^From \$/);
  });

  test("options resolve by listing type and reject unknown ones", () => {
    const beat = listing("beat_fx_01");
    expect(defaultOptionId(beat)).toBe("premium");
    expect(optionFor(beat, "premium")!.name).toBe("Premium WAV lease");
    expect(optionFor(listing("kit_low_end_theory"), "standard")!.priceCents).toBe(2999);
    expect(optionFor(listing("kit_low_end_theory"), "premium")).toBeNull();
    expect(optionFor(listing("svc_mix_master"), "standard")!.name).toBe("Standard package");
  });
});

describe("cart pricing", () => {
  test("buy 2 get 1 free makes the cheapest of three free", () => {
    // Lowfield runs Buy 2 get 1 free on the drum kit, MIDI kit and Serum bank.
    const items = [line(listing("kit_low_end_theory"), "standard"), line(listing("midi_cinematic_keys"), "standard"), line(listing("preset_serum_night"), "standard")];
    const totals = priceCart(items, SHOP_LISTINGS);
    expect(totals.subtotalCents).toBe(2999 + 2499 + 2999);
    expect(totals.discountCents).toBe(2499);
    expect(totals.totalCents).toBe(2999 * 2);
    expect(totals.lines.find((l) => l.lineId.startsWith("midi_cinematic_keys"))!.bulkFree).toBe(true);
    expect(totals.dealHints).toEqual([]);
  });

  test("a partial deal returns a hint and no discount", () => {
    const totals = priceCart([line(listing("kit_low_end_theory"), "standard")], SHOP_LISTINGS);
    expect(totals.discountCents).toBe(0);
    expect(totals.dealHints).toEqual([expect.objectContaining({ producerName: "Lowfield", needed: 2 })]);
  });

  test("producers without a deal and exclusive rights never discount", () => {
    const noDeal = [line(listing("vox_after_hours"), "standard"), line(listing("vox_hook_pack"), "standard"), line(listing("svc_feature_verse"), "basic")];
    expect(priceCart(noDeal, SHOP_LISTINGS).discountCents).toBe(0);
    const dealBeats = SHOP_LISTINGS.filter((l) => l.producerId === "profile_eli" && l.bulkDeal && l.type === "beat" && enabledTiers(l).some((t) => t.id === "exclusive"));
    expect(dealBeats.length).toBeGreaterThanOrEqual(3);
    const exclusives = dealBeats.slice(0, 3).map((l) => line(l, "exclusive"));
    expect(priceCart(exclusives, SHOP_LISTINGS).discountCents).toBe(0);
  });
});
