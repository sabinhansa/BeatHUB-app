// Buying, purchases and payouts on a live session. The server is a fake that keeps one order, so
// these tests cover what the app sends, shows and refuses. The money rules are tested in the database.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as WebBrowser from "expo-web-browser";
import React from "react";
import { Linking } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { createFakeLive } from "@/__tests__/support/fakeLive";
import Checkout from "@/app/artist/shop/checkout";
import OrderScreen from "@/app/artist/shop/order/[orderId]";
import PurchaseScreen from "@/app/artist/shop/purchases/[id]";
import { PayoutsScreen } from "@/src/components/account/PayoutsScreen";
import { ToastProvider } from "@/src/components/ToastProvider";
import type { ListingRecord } from "@/src/contracts/catalog";
import type { CartQuote, OrderRecord, PurchaseRecord, SaleRecord } from "@/src/contracts/commerce";
import { CommerceError, SandboxCommerce, SandboxRepositoryError, SandboxShop } from "@/src/repositories/sandboxRepository";
import { AppProvider, useApp } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";
import { neededFiles } from "@/src/store/useLiveCommerce";
import type { Listing } from "@/src/types/shop";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), canGoBack: jest.fn(() => false) };
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return { useRouter: () => mockRouter, useLocalSearchParams: () => mockParams, useFocusEffect: (run: () => void) => useEffect(run, [run]) };
});
jest.mock("expo-web-browser", () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock("react-native-reanimated", () => {
  const actual = jest.requireActual("react-native-reanimated");
  return { __esModule: true, ...actual, default: actual.default, useFrameCallback: () => ({ setActive: () => undefined, isActive: false, callbackId: -1 }) };
});
const openPage = WebBrowser.openAuthSessionAsync as jest.Mock;

const listing: ListingRecord = {
  id: "l1", type: "beat", status: "published", title: "Night Drive", description: "",
  seller: { id: "profile_dex", handle: "dex", displayName: "Dex", avatar: null },
  artwork: { color: "#111111", ink: "#eeeeee", motif: 0 },
  preview: null, cover: null, previewStartSec: 0, previewLengthSec: 30, bpm: 120, musicalKey: null, genre: "Trap",
  moods: [], tags: [], contents: [], postId: null, currency: "usd", createdAt: "2026-12-01T00:00:00.000000Z",
  freeDownload: true, offersEnabled: false, exclusiveAvailable: false, bulkDeal: null,
  options: [{ id: "basic", name: "Basic lease", enabled: true, priceCents: 2999, files: ["MP3"], terms: { streams: 50000, copies: 2500, musicVideos: 1, radio: false, performances: 0, stems: false, creditRequired: true }, deliveryDays: null, revisions: null, includes: [] }],
  counts: { plays: 0, likes: 0 },
};
const bought: PurchaseRecord = {
  id: "i1", orderId: "o1", status: "paid", listingId: "l1", listingTitle: "Night Drive", listingType: "beat", optionId: "basic", optionName: "Basic lease",
  terms: null, listCents: 2999, paidCents: 2999, deliveryDays: null, purchasedAt: "2026-12-24T10:00:00.000000Z", refundReason: null, service: null,
  seller: { id: "profile_dex", handle: "dex", displayName: "Dex" }, canCancel: true,
  files: [{ id: "f1", kind: "MP3", name: "night-drive.mp3", bytes: 8_388_608 }], licence: { number: "BH-2026-1", voided: false },
};
const sold: SaleRecord = {
  ...bought, id: "s1", listingType: "service", listingTitle: "Mixing", service: { dueAt: "2026-12-30T10:00:00.000000Z", deliveredAt: null, acceptedAt: null, note: null },
  buyer: { id: "b", handle: "bee", displayName: "Bee" }, feeCents: 300, shareCents: 2699, payout: null, payoutDueAt: null,
};
const order = (status: OrderRecord["status"], items = [bought]): OrderRecord => ({
  id: "o1", status, subtotalCents: 2999, discountCents: 0, totalCents: 2999, chargedCents: null, createdAt: bought.purchasedAt, items,
});
const quote = (over: Partial<CartQuote> = {}): CartQuote => ({
  lines: [{ listingId: "l1", optionId: "basic", listCents: 2999, paidCents: 2999, bulkFree: false, problem: null }],
  subtotalCents: 2999, discountCents: 0, totalCents: 2999, checkout: "open", ...over,
});

let data: ReturnType<typeof useData>;
function Session({ children }: { children: React.ReactNode }) {
  const { loginAs, user } = useApp();
  data = useData();
  React.useEffect(() => { loginAs({ id: "profile_cy", email: "", name: "Cy", handle: "@cy" }, "artist"); }, [loginAs]);
  return user && data.shopReady ? <>{children}</> : null;
}

async function mount(node: React.ReactNode, over: Partial<SandboxCommerce> = {}) {
  const fake = createFakeLive({ "cy@example.com": { profileId: "profile_cy" } }, { startSignedInAs: "cy@example.com" });
  const page = <Item,>(items: Item[]) => ({ items, nextCursor: null });
  const commerce = {
    quote: jest.fn(async (_items, _platform) => quote()),
    checkout: jest.fn(async (_input) => ({ orderId: "o1", url: "https://checkout.stripe.com/c/pay/1" })),
    confirm: jest.fn(async (_id, leave) => order(leave ? "canceled" : "paid")),
    getOrder: jest.fn(async (_id) => order("paid")),
    listPurchases: jest.fn(async (_options) => page<PurchaseRecord>([])),
    listSales: jest.fn(async (_options) => page([sold])),
    download: jest.fn(async (_item, _file) => "https://project.test/storage/v1/file"),
    cancelPurchase: jest.fn(async (_id) => ({ ...bought, status: "refunding" as const, refundReason: "buyer_canceled" as const, canCancel: false })),
    acceptDelivery: jest.fn(async (_id) => bought),
    deliverService: jest.fn(async (_id, note) => ({ ...sold, service: { ...sold.service!, deliveredAt: "2026-12-24T10:00:00.000000Z", note } })),
    refundSale: jest.fn(async (_id) => ({ ...sold, status: "refunding" as const })),
    listFiles: jest.fn(async (_id) => []),
    attachFile: jest.fn(async (_id, _kind, _file) => []),
    payouts: jest.fn(async () => ({ state: "none" as const, feeBps: 1000, pendingCents: 2699, sentCents: 0 })),
    payoutSetup: jest.fn(async (_to) => "https://connect.stripe.com/setup/1"),
    ...over,
  } as jest.Mocked<SandboxCommerce>;
  const shop = {
    listListings: async () => page([listing]), listMyListings: async () => page([]), getListing: async () => listing,
    saveListing: async () => listing, setListingStatus: async () => listing,
  } as SandboxShop;
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <AppProvider>
        <DataProvider sandbox={{ ...fake.repository, shop, commerce }}>
          <ToastProvider><Session>{node}</Session></ToastProvider>
        </DataProvider>
      </AppProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(data.shopReady).toBe(true));
  await act(async () => {});
  return commerce;
}
const press = async (testID: string) => { await act(async () => { fireEvent.press(screen.getByTestId(testID)); }); };

beforeEach(() => {
  mockParams = { listingId: "l1", optionId: "basic" };
  jest.clearAllMocks();
  openPage.mockResolvedValue({ type: "success", url: "beathub://artist/shop/order/o1?result=paid" });
  jest.spyOn(Linking, "openURL").mockResolvedValue(true);
});

test("paying sends ids and the shown total, opens Stripe, and lands on the order", async () => {
  const commerce = await mount(<Checkout />);
  fireEvent.changeText(screen.getByTestId("checkout-licensee"), "Cy Lane");
  await press("checkout-pay");
  expect(commerce.checkout).toHaveBeenCalledWith({
    items: [{ listingId: "l1", optionId: "basic" }], licensee: "Cy Lane", expectedCents: 2999, clientKey: expect.any(String), platform: "ios", returnTo: "beathub://",
  });
  expect(openPage).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/1", "beathub://");
  expect(commerce.confirm).toHaveBeenCalledWith("o1", false);
  expect(mockRouter.replace).toHaveBeenCalledTimes(1);
  expect(data.purchases.map(({ id }) => id)).toEqual(["i1"]);
});

test("closing the payment page buys nothing and keeps the cart", async () => {
  openPage.mockResolvedValue({ type: "cancel" });
  const commerce = await mount(<Checkout />);
  await press("checkout-pay");
  expect(commerce.confirm).toHaveBeenCalledWith("o1", true);
  expect(mockRouter.replace).not.toHaveBeenCalled();
  expect(screen.getByText("Payment canceled. Nothing was charged.")).toBeTruthy();
  await press("checkout-pay");
  const [first, second] = commerce.checkout.mock.calls.map(([input]) => input.clientKey);
  expect(second).not.toBe(first);
});

test("a lost answer is retried with the same key, so it cannot become a second payment", async () => {
  const checkout = jest.fn(async (_input) => { throw new SandboxRepositoryError("network"); });
  await mount(<Checkout />, { checkout });
  await press("checkout-pay");
  await press("checkout-pay");
  expect(checkout.mock.calls.length).toBeGreaterThan(1);
  expect(new Set(checkout.mock.calls.map(([input]) => input.clientKey)).size).toBe(1);
  expect(openPage).not.toHaveBeenCalled();
});

test("a beat that was just sold blocks the payment and says why", async () => {
  await mount(<Checkout />, { quote: jest.fn(async () => quote({ lines: [{ ...quote().lines[0], problem: "listing_sold" }] })) });
  expect(screen.getByText("Someone bought this exclusively.")).toBeTruthy();
  expect(screen.getByTestId("checkout-pay")).toBeDisabled();
});

test("where the app may not sell, checkout says so instead of taking money", async () => {
  await mount(<Checkout />, { quote: jest.fn(async () => quote({ checkout: "web_only" })) });
  expect(screen.getByText("You can't buy this inside the app.")).toBeTruthy();
  expect(screen.getByTestId("checkout-pay")).toBeDisabled();
});

test("a refusal by the server is explained and the prices are read again", async () => {
  const commerce = await mount(<Checkout />, { checkout: jest.fn(async () => { throw new CommerceError("price_changed"); }) });
  await press("checkout-pay");
  expect(screen.getByText("The price just changed. Check the new total.")).toBeTruthy();
  expect(commerce.checkout).toHaveBeenCalledTimes(1);
  expect(commerce.quote).toHaveBeenCalledTimes(2);
});

test("the cart is emptied only once the order is paid", async () => {
  mockParams = {};
  await mount(<Checkout />);
  await act(async () => { await data.addToCart(data.getListing("l1")!, "basic"); });
  await act(async () => { await data.confirmOrder("o1", true); });
  expect(data.cart).toHaveLength(1);
  await act(async () => { await data.confirmOrder("o1"); });
  expect(data.cart).toHaveLength(0);
});

test("a slow payment is checked again until the server says it is paid", async () => {
  jest.useFakeTimers();
  mockParams = { orderId: "o1", result: "paid" };
  let checks = 0;
  await mount(<OrderScreen />, { confirm: jest.fn(async () => order((checks += 1) < 3 ? "pending" : "paid")) });
  expect(screen.getByText("Confirming your payment…")).toBeTruthy();
  await act(async () => { await jest.advanceTimersByTimeAsync(6000); });
  expect(screen.getByText("You own it")).toBeTruthy();
  expect(checks).toBe(3);
  await press("order-open"); // one thing bought: its files are one tap away
  expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: "/artist/shop/purchases/[id]", params: { id: "i1" } });
  jest.useRealTimers();
});

test("an order whose beat was sold first says the money is coming back", async () => {
  mockParams = { orderId: "o1" };
  await mount(<OrderScreen />, { confirm: jest.fn(async () => order("paid", [{ ...bought, status: "refunding", refundReason: "sold_out", licence: null, files: [] }])) });
  await waitFor(() => expect(screen.getByText("This order was refunded")).toBeTruthy());
  expect(screen.queryByText("You own it")).toBeNull();
});

test("files and the license open as links, and canceling asks first", async () => {
  mockParams = { id: "i1" };
  const commerce = await mount(<PurchaseScreen />, { listPurchases: jest.fn(async () => ({ items: [bought], nextCursor: null })) });
  await press("purchase-licence");
  expect(commerce.download).toHaveBeenLastCalledWith("i1", "licence");
  await act(async () => { fireEvent.press(screen.getByLabelText("Download night-drive.mp3")); });
  expect(commerce.download).toHaveBeenLastCalledWith("i1", "f1");
  expect(Linking.openURL).toHaveBeenCalledTimes(2);
  await press("purchase-cancel");
  expect(commerce.cancelPurchase).not.toHaveBeenCalled();
  await press("purchase-cancel-confirm");
  expect(screen.getByTestId("purchase-refunded")).toBeTruthy();
  expect(screen.queryByLabelText("Download night-drive.mp3")).toBeNull();
});

test("a free beat joins the purchases without a payment page", async () => {
  const commerce = await mount(<Checkout />, { checkout: jest.fn(async (_input) => ({ orderId: "o1", url: null })) });
  await act(async () => { await data.claimFree(data.getListing("l1")!); });
  expect(commerce.checkout).toHaveBeenCalledWith(expect.objectContaining({ items: [{ listingId: "l1", optionId: "free" }], expectedCents: 0 }));
  expect(openPage).not.toHaveBeenCalled();
});

test("a seller sets up payouts, delivers a service and can refund it", async () => {
  const commerce = await mount(<PayoutsScreen />);
  expect(screen.getByText("Set up payouts to start selling")).toBeTruthy();
  await press("payouts-setup");
  expect(openPage).toHaveBeenCalledWith("https://connect.stripe.com/setup/1", "beathub://");
  await press("sale-s1");
  expect(screen.getByTestId("sale-deliver")).toBeDisabled();
  fireEvent.changeText(screen.getByTestId("sale-note"), "Here is the mix");
  await press("sale-deliver");
  expect(commerce.deliverService).toHaveBeenCalledWith("s1", "Here is the mix");
  await press("sale-refund");
  expect(commerce.refundSale).not.toHaveBeenCalled();
  await press("sale-refund-confirm");
  expect(commerce.refundSale).toHaveBeenCalledWith("s1");
});

test("a beat needs a file for every format its options promise", () => {
  const tiers = (files: string[], enabled = true) => ({ enabled, files });
  const of = (over: object) => neededFiles({ type: "beat", freeDownload: false, licenses: [], ...over } as unknown as Listing);
  expect(of({ licenses: [tiers(["MP3"]), tiers(["MP3", "WAV"]), tiers(["Stems"], false)], freeDownload: true })).toEqual(["MP3", "WAV", "Tagged"]);
  expect(of({ type: "drum_kit" })).toEqual(["Package"]);
  expect(of({ type: "service" })).toEqual([]);
});
