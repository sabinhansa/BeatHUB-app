// Profiles and the Shop on a live session: DataContext reads them from the server slices, never the fixtures.
import { act, renderHook, waitFor } from "@testing-library/react-native";
import React from "react";

import { createFakeLive } from "@/__tests__/support/fakeLive";
import type { ListingInput, ListingRecord, ProfileCard } from "@/src/contracts/catalog";
import { defaultLicenseTiers, defaultServicePackages, previewWindowFor } from "@/src/data/shopPricing";
import { toListing, toListingInput } from "@/src/repositories/listingMapping";
import { ListingInputError, SandboxProfiles, SandboxRepositoryError, SandboxShop } from "@/src/repositories/sandboxRepository";
import { AppProvider, useApp } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";
import { PAYMENTS_UNAVAILABLE } from "@/src/store/useShopState";
import type { ListingDraft } from "@/src/types/shop";

const record = (id: string, over: Partial<ListingRecord> = {}): ListingRecord => ({
  id, type: "loop", status: "published", title: `Loop ${id}`, description: "",
  seller: { id: "profile_dex", handle: "dex", displayName: "Dex", avatar: null },
  artwork: { color: "#111111", ink: "#eeeeee", motif: 0 },
  preview: null, cover: null, previewStartSec: 0, previewLengthSec: 30, bpm: 120, musicalKey: null, genre: "Trap",
  moods: [], tags: [], contents: [], postId: null, currency: "usd", createdAt: `2026-12-0${id.length}T00:00:00.000000Z`,
  freeDownload: false, offersEnabled: false, exclusiveAvailable: false, bulkDeal: null,
  options: [{ id: "standard", name: "Royalty free license", enabled: true, priceCents: 1200, files: [], terms: null, deliveryDays: null, revisions: null, includes: [] }],
  counts: { plays: 0, likes: 0 }, ...over,
});

const card = (id: string, over: Partial<ProfileCard> = {}): ProfileCard => ({
  id, handle: "dex", displayName: "Dex", avatar: null, role: "producer", bio: "Server bio", location: "Cluj", links: {},
  createdAt: "2026-12-01T00:00:00.000000Z", counts: { posts: 0, listings: 1, followers: 7, following: 2, plays: 3 }, ...over,
});

function setup() {
  const fake = createFakeLive({ "cy@example.com": { profileId: "profile_cy" } }, { startSignedInAs: "cy@example.com" });
  const store = new Map([["l1", record("l1")], ["l22", record("l22")]]);
  const page = (items: ListingRecord[]) => ({ items, nextCursor: null });
  const shop: jest.Mocked<SandboxShop> = {
    listListings: jest.fn(async ({ sellerId } = {}) => page([...store.values()].filter((l) => l.status === "published" && (!sellerId || l.seller.id === sellerId)))),
    listMyListings: jest.fn(async () => page([])),
    getListing: jest.fn(async (id) => { const l = store.get(id); if (!l) throw new SandboxRepositoryError("not_found"); return l; }),
    saveListing: jest.fn(async (input: ListingInput, _publish: boolean) => {
      const saved = record(input.id, { title: input.title, type: input.type, seller: { id: "profile_cy", handle: "cy", displayName: "Cy", avatar: null } });
      store.set(input.id, saved);
      return saved;
    }),
    setListingStatus: jest.fn(async (id, _status) => store.get(id)!),
  };
  let own = card("profile_cy", { handle: "cy", displayName: "Cy", bio: "Mine" });
  const profiles: jest.Mocked<SandboxProfiles> = {
    getProfile: jest.fn(async (id) => {
      if (id === "profile_cy") return own;
      if (id === "profile_dex") return card(id);
      throw new SandboxRepositoryError("not_found");
    }),
    listProfilePosts: jest.fn(async (_id, _options) => ({ items: [], nextCursor: null })),
    updateDetails: jest.fn(async (input) => { own = { ...own, ...input }; return own; }),
  };
  const repository = { ...fake.repository, shop, profiles };
  const wrapper = ({ children }: { children: React.ReactNode }) => <AppProvider><DataProvider sandbox={repository}>{children}</DataProvider></AppProvider>;
  const view = renderHook(() => ({ data: useData(), app: useApp() }), { wrapper });
  return { fake, store, shop, profiles, view };
}

async function signedIn() {
  const kit = setup();
  await waitFor(() => expect(kit.view.result.current.data.sandboxSession?.status).toBe("signed_in"));
  await act(async () => { kit.view.result.current.app.loginAs({ id: "profile_cy", email: "", name: "Cy", handle: "@cy" }, "producer"); });
  await waitFor(() => expect(kit.view.result.current.data.shopReady).toBe(true));
  return kit;
}

const draft = (over: Partial<ListingDraft> = {}): ListingDraft => ({
  type: "loop", title: "Night loop", fileName: "a.wav", description: "", bpm: "120", musicalKey: "", genre: "Trap", mood: "", tags: "",
  artwork: { color: "#111111", ink: "#eeeeee", motif: 0 }, previewStart: 0, previewLengthSec: 15, audioId: null,
  licenses: defaultLicenseTiers(), price: "12", packages: defaultServicePackages(), freeDownload: false, offersEnabled: false,
  exclusiveAvailable: false, bulkDeal: false, ...over,
} as ListingDraft);

test("the Shop holds the server's listings and none of the fixtures", async () => {
  const { view } = await signedIn();
  expect(view.result.current.data.listings.map((l) => l.id).sort()).toEqual(["l1", "l22"]);
  expect(view.result.current.data.shopFailed).toBe(false);
});

test("a failed catalog read is reported and refreshShop recovers", async () => {
  const kit = setup();
  kit.shop.listListings.mockRejectedValue(new SandboxRepositoryError("network"));
  await waitFor(() => expect(kit.view.result.current.data.shopFailed).toBe(true));
  expect(kit.view.result.current.data.listings).toEqual([]);
  kit.shop.listListings.mockResolvedValue({ items: [record("l1")], nextCursor: null });
  await act(async () => { await kit.view.result.current.data.refreshShop(true); });
  expect(kit.view.result.current.data.shopFailed).toBe(false);
  expect(kit.view.result.current.data.listings).toHaveLength(1);
});

test("a listing outside the loaded pages opens, stays out of the Shop when sold, and goes when removed", async () => {
  const { view, store } = await signedIn();
  store.set("late", record("late", { status: "sold" }));
  await act(async () => { await view.result.current.data.loadListing("late"); });
  expect(view.result.current.data.getListing("late")?.status).toBe("sold");
  expect(view.result.current.data.listings.map((l) => l.id)).not.toContain("late");
  store.delete("late");
  let found: unknown;
  await act(async () => { found = await view.result.current.data.loadListing("late"); });
  expect(found).toBeNull();
  expect(view.result.current.data.getListing("late")).toBeUndefined();
});

test("publishing saves to the server, and the same draft keeps its id on a second try", async () => {
  const { view, shop } = await signedIn();
  const form = draft();
  shop.saveListing.mockRejectedValueOnce(new ListingInputError("invalid_price"));
  await act(async () => { await expect(view.result.current.data.publishListing(form)).rejects.toMatchObject({ reason: "invalid_price" }); });
  expect(shop.saveListing).toHaveBeenCalledTimes(1); // a refusal is not retried
  await act(async () => { await view.result.current.data.publishListing(form); });
  const [first, second] = shop.saveListing.mock.calls.map(([input]) => input);
  expect(second.id).toBe(first.id);
  expect(second.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(second).toMatchObject({ title: "Night loop", options: [{ id: "standard", priceCents: 1200 }] });
  expect(view.result.current.data.getListing(second.id)?.title).toBe("Night loop");
});

test("no pretend purchase is made on a live session", async () => {
  const { view } = await signedIn();
  const { data } = view.result.current;
  const listing = data.getListing("l1")!;
  await act(async () => { await data.addToCart(listing, "standard"); });
  const { cart } = view.result.current.data;
  expect(cart).toHaveLength(1);
  await expect(view.result.current.data.checkout(cart, "card")).rejects.toThrow(PAYMENTS_UNAVAILABLE);
  await expect(view.result.current.data.claimFree(listing)).rejects.toThrow("not available yet");
  expect(view.result.current.data.purchases).toEqual([]);
});

test("someone's profile loads from the server; an unknown one is missing; a failure can be retried", async () => {
  const { view, profiles } = await signedIn();
  expect(view.result.current.data.profileStatus("profile_dex")).toBe("loading");
  expect(view.result.current.data.getProfile("profile_dex")).toBeNull();
  await act(async () => { await view.result.current.data.loadProfile("profile_dex"); });
  expect(view.result.current.data.getProfile("profile_dex")).toMatchObject({ displayName: "Dex", bio: "Server bio", followers: 7 });
  expect(view.result.current.data.getShopProducer("profile_dex")).toMatchObject({ bio: "Server bio", location: "Cluj", followers: 7 });

  await act(async () => { await view.result.current.data.loadProfile("nobody"); });
  expect(view.result.current.data.profileStatus("nobody")).toBe("missing");

  profiles.getProfile.mockRejectedValue(new SandboxRepositoryError("network"));
  await act(async () => { await view.result.current.data.loadProfile("profile_bo"); });
  expect(view.result.current.data.profileStatus("profile_bo")).toBe("error");
  // One that is already on screen stays there.
  await act(async () => { await view.result.current.data.loadProfile("profile_dex"); });
  expect(view.result.current.data.profileStatus("profile_dex")).toBe("ready");
});

test("bio and links are saved on the server and shown on the viewer's header", async () => {
  const { view, profiles } = await signedIn();
  await waitFor(() => expect(view.result.current.data.viewerProfile.bio).toBe("Mine"));
  await act(async () => { await view.result.current.data.saveProfileLinks({ spotify: "https://open.spotify.com/artist/1", youtube: " " }); });
  expect(profiles.updateDetails).toHaveBeenLastCalledWith({ links: { spotify: "https://open.spotify.com/artist/1" } });
  expect(view.result.current.data.viewerProfile.links).toEqual({ spotify: "https://open.spotify.com/artist/1" });
  const session = view.result.current.data.sandboxSession;
  if (session?.status !== "signed_in") throw new Error("expected a session");
  const { displayName, handle } = session.profile; // unchanged, so only the bio is written
  await act(async () => { await view.result.current.data.saveProfileDetails({ displayName, handle, bio: " New bio ", avatarUri: null }); });
  expect(profiles.updateDetails).toHaveBeenLastCalledWith({ bio: "New bio" });
  expect(view.result.current.data.viewerProfile.bio).toBe("New bio");
});

test("signing out forgets the server's profiles and listings", async () => {
  const { view } = await signedIn();
  await act(async () => { await view.result.current.data.loadProfile("profile_dex"); });
  await act(async () => { await view.result.current.data.sandboxAuth!.signOut(); });
  expect(view.result.current.data.listings).toEqual([]);
  expect(view.result.current.data.getProfile("profile_dex")).toBeNull();
});

test("a server listing plays its own preview or nothing, never a bundled beat", () => {
  const listing = { id: "l1", type: "beat" as const, previewStartSec: 10, previewLengthSec: 30 };
  expect(previewWindowFor({ ...listing, preview: null })).toBeNull();
  const window = previewWindowFor({ ...listing, preview: { path: "a.mp3", url: "/x", contentType: "audio/mpeg", bytes: 1, durationSec: 25 } });
  expect(window).toMatchObject({ audio: { remoteId: "l1" }, durationSec: 25, startSec: 0, endSec: 25 });
  expect(previewWindowFor(listing)?.audio.remoteId).toBeUndefined(); // fixtures keep their bundled audio
});

test("a server listing keeps the id of the beat it sells, separate from its own", () => {
  expect(toListing(record("l1", { type: "beat", postId: "b1" })).postId).toBe("b1");
  expect(toListing(record("l1", { type: "beat" })).postId).toBeNull();
  expect(toListingInput(toListing(record("l1", { postId: "b1" })), "l1").postId).toBe("b1");
});
