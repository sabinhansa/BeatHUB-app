// Messages (lane M): fixtures, the repository methods, the slice and the inbox.
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react-native";
import React from "react";

import { InboxScreen } from "@/src/components/messages/InboxScreen";
import { buildRows } from "@/src/components/messages/ConversationScreen";
import { inboxTime } from "@/src/components/messages/parts";
import { ToastProvider } from "@/src/components/ToastProvider";
import {
  attachmentPreview,
  beatAttachment,
  CHAT_PEOPLE,
  listingAttachment,
  offerAttachment,
  seedThreads,
  serviceRequestAttachment,
  simulatedReply,
} from "@/src/data/messageFixtures";
import { FIXTURE_PROFILES } from "@/src/data/sandboxFixtures";
import { SHOP_LISTINGS, SHOP_PRODUCERS } from "@/src/data/shopFixtures";
import { MockRepository } from "@/src/repositories/mockRepository";
import { ShopRepository } from "@/src/repositories/shopRepository";
import { DEMO_USER } from "@/src/store/AppContext";
import { findOrCreate, inboxOf, REPLY_TIMING, unreadIn, useMessagesState } from "@/src/store/useMessagesState";
import type { ChatThread } from "@/src/types/messages";

import { Providers } from "./support/providers";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false }) }));

class MemoryStorage {
  values = new Map<string, unknown>();
  fail = false;
  async getItem<Value>(key: string, fallback: Value): Promise<Value> { return (this.values.has(key) ? this.values.get(key) : fallback) as Value; }
  async setItem<Value>(key: string, value: Value): Promise<boolean> { if (this.fail) return false; this.values.set(key, value); return true; }
  async removeItem(key: string): Promise<boolean> { this.values.delete(key); return true; }
}

const ME = DEMO_USER.id;
const listing = (id: string) => SHOP_LISTINGS.find((l) => l.id === id)!;

describe("message fixtures", () => {
  test("one directory with feed profiles and storefronts, names matching the rest of the app", () => {
    const ids = new Set(CHAT_PEOPLE.map((p) => p.id));
    for (const p of FIXTURE_PROFILES) expect(ids.has(p.id)).toBe(true);
    for (const s of SHOP_PRODUCERS) expect(CHAT_PEOPLE.find((p) => p.id === s.id)?.name).toBe(s.name);
    expect(ids.size).toBe(CHAT_PEOPLE.length);
    for (const p of CHAT_PEOPLE) expect(Object.keys(p).sort()).toEqual(["color", "handle", "id", "name"]); // no roles
  });

  test("seeds 6 to 8 threads covering beats, a demo, a service request and an offer, without em dashes", () => {
    const threads = seedThreads(ME, Date.UTC(2026, 11, 12, 12));
    expect(threads.length).toBeGreaterThanOrEqual(6);
    expect(threads.length).toBeLessThanOrEqual(8);
    const kinds = new Set(threads.flatMap((t) => t.messages.map((m) => m.attachment?.kind).filter(Boolean)));
    expect([...kinds].sort()).toEqual(["beat", "demo", "listing", "offer", "service_request"]);
    for (const t of threads) {
      expect(t.peerId).not.toBe(ME);
      for (const m of t.messages) expect(`${m.text ?? ""}`).not.toMatch(/—/);
    }
    expect(threads.reduce((n, t) => n + unreadIn(t, ME), 0)).toBeGreaterThan(0);
  });

  test("previews carry a type prefix for shared items", () => {
    expect(attachmentPreview(beatAttachment("beat_fx_24")!)).toBe("Beat: Last Train Out");
    expect(attachmentPreview(listingAttachment(listing("kit_low_end_theory")))).toBe("Drum kit: Low End Theory Drum Kit");
    expect(attachmentPreview(serviceRequestAttachment(listing("svc_mix_master"), "standard")!)).toBe("Service request: Mixing, Standard package");
    expect(attachmentPreview(offerAttachment(listing("beat_fx_24"), "premium", 4000)!)).toBe("Offer: $40 for Last Train Out");
  });

  test("simulated replies are short, plain and contextual", () => {
    const offer = offerAttachment(listing("beat_fx_24"), "premium", 4500)!;
    expect(simulatedReply({ attachment: offer })).toMatch(/Deal/);
    expect(simulatedReply({ attachment: beatAttachment("beat_fx_24")! }, 0)).toMatch(/Last Train Out/);
    expect(simulatedReply({ text: "how much for stems?" })).toMatch(/price/);
    for (const seed of [0, 1, 2, 3]) expect(simulatedReply({ text: "yo" }, seed)).not.toMatch(/—|[\u{1F300}-\u{1FAFF}]/u);
  });
});

describe("messages repository", () => {
  test("seeds on first load, then keeps what was stored", async () => {
    const store = new MemoryStorage();
    const repo = new MockRepository(store);
    const seed = jest.fn(() => seedThreads(ME));
    const first = await repo.loadThreads(ME, seed);
    expect(seed).toHaveBeenCalledTimes(1);
    const changed: ChatThread[] = first.map((t, i) => (i === 0 ? { ...t, muted: true } : t));
    await repo.saveThreads(ME, changed);
    const again = await repo.loadThreads(ME, seed);
    expect(seed).toHaveBeenCalledTimes(1);
    expect(again[0].muted).toBe(true);
  });

  test("saveThreads rejects when storage fails", async () => {
    const store = new MemoryStorage();
    store.fail = true;
    await expect(new MockRepository(store).saveThreads(ME, [])).rejects.toThrow(/messages/);
  });

  test("an accepted offer goes into the cart at the agreed price", async () => {
    const shop = new ShopRepository(new MemoryStorage());
    const cart = await shop.addToCart(ME, listing("beat_fx_24"), "premium", new Date(), { priceCents: 3000, offerId: "offer_1" });
    expect(cart[0]).toMatchObject({ listingId: "beat_fx_24", optionId: "premium", priceCents: 3000, offerId: "offer_1" });
  });
});

describe("pure helpers", () => {
  test("inbox is newest first, hides empty threads and searches names and text", () => {
    const now = Date.UTC(2026, 11, 12, 12);
    const { threads } = findOrCreate(seedThreads(ME, now), "profile_cy");
    const inbox = inboxOf(threads, ME);
    expect(inbox.some((s) => s.peer.id === "profile_cy")).toBe(false);
    for (let i = 1; i < inbox.length; i += 1) expect(inbox[i - 1].last!.createdAt >= inbox[i].last!.createdAt).toBe(true);
    expect(inboxOf(threads, ME, "hollis").map((s) => s.peer.id)).toEqual(["producer_hollis"]);
    expect(inboxOf(threads, ME, "stems").length).toBeGreaterThan(0);
  });

  test("findOrCreate reuses the existing 1:1 thread", () => {
    const threads = seedThreads(ME);
    const found = findOrCreate(threads, "profile_eli");
    expect(found.created).toBe(false);
    expect(found.threads).toBe(threads);
  });

  test("rows group a sender's run and add day labels", () => {
    const thread = seedThreads(ME, Date.now()).find((t) => t.peerId === "profile_bo")!;
    const rows = buildRows(thread.messages);
    expect(rows[0]).toMatchObject({ type: "day" });
    const positions = rows.filter((r) => r.type === "msg").map((r) => (r.type === "msg" ? r.position : null));
    expect(positions[0]).toBe("first");
    expect(positions).toContain("last");
  });

  test("inbox times read like a messaging app", () => {
    const now = new Date(2026, 11, 12, 15, 0);
    expect(inboxTime(new Date(2026, 11, 12, 14, 48).toISOString(), now)).toBe("12m");
    expect(inboxTime(new Date(2026, 11, 11, 9, 0).toISOString(), now)).toBe("Yesterday");
    expect(inboxTime(new Date(2026, 10, 2, 9, 0).toISOString(), now)).toBe("Nov 2");
  });
});

describe("useMessagesState", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function setup() {
    const store = new MemoryStorage();
    const repo = new MockRepository(store);
    const hook = renderHook(() => useMessagesState(DEMO_USER, repo));
    await waitFor(() => expect(hook.result.current.messagesReady).toBe(true));
    return { hook, store, repo };
  }

  test("optimistic send, delivered, typing, then a stored reply that reads your message", async () => {
    const { hook, repo } = await setup();
    const threadId = await act(() => hook.result.current.openThreadWith("profile_cy"));
    let send: Promise<unknown>;
    act(() => { send = hook.result.current.sendMessage(threadId, { text: "  Got anything around 140?  " }); });
    expect(hook.result.current.getThread(threadId)!.thread.messages[0].text).toBe("Got anything around 140?");
    expect(["sending", "sent"]).toContain(hook.result.current.getThread(threadId)!.thread.messages[0].status);
    await act(async () => { await send; });
    expect(hook.result.current.getThread(threadId)!.thread.messages[0].status).toBe("sent");

    await act(async () => { jest.advanceTimersByTime(REPLY_TIMING.typing); });
    expect(hook.result.current.isTyping(threadId)).toBe(true);
    expect(hook.result.current.getThread(threadId)!.thread.messages[0].status).toBe("delivered");

    await act(async () => { jest.advanceTimersByTime(REPLY_TIMING.replyMax); });
    const thread = hook.result.current.getThread(threadId)!;
    expect(hook.result.current.isTyping(threadId)).toBe(false);
    expect(thread.thread.messages).toHaveLength(2);
    expect(thread.thread.messages[0].status).toBe("read");
    expect(thread.thread.messages[1].senderId).toBe("profile_cy");
    expect(thread.unread).toBe(1);

    const stored = await repo.loadThreads(ME, () => []);
    expect(stored.find((t) => t.id === threadId)!.messages).toHaveLength(2);
  });

  test("markRead clears unread; muted threads stay out of the badge", async () => {
    const { hook } = await setup();
    const before = hook.result.current.unreadCount;
    expect(before).toBeGreaterThan(0);
    const eli = hook.result.current.listThreads().find((s) => s.peer.id === "profile_eli")!;
    act(() => hook.result.current.markRead(eli.thread.id));
    expect(hook.result.current.unreadCount).toBe(before - eli.unread);
    const bo = hook.result.current.listThreads().find((s) => s.peer.id === "profile_bo")!;
    await act(() => hook.result.current.setThreadMuted(bo.thread.id, true));
    expect(hook.result.current.unreadCount).toBe(before - eli.unread - bo.unread);
  });

  test("respondToOffer marks the offer and the other profile answers", async () => {
    const { hook } = await setup();
    const eli = hook.result.current.listThreads().find((s) => s.peer.id === "profile_eli")!;
    const offer = eli.thread.messages.find((m) => m.attachment?.kind === "offer")!;
    await act(() => hook.result.current.respondToOffer(eli.thread.id, offer.id, "accepted"));
    const after = hook.result.current.getThread(eli.thread.id)!.thread.messages.find((m) => m.id === offer.id)!;
    expect(after.attachment).toMatchObject({ kind: "offer", state: "accepted" });
    await act(async () => { jest.advanceTimersByTime(REPLY_TIMING.replyMin + 10); });
    expect(hook.result.current.getThread(eli.thread.id)!.last!.text).toMatch(/Deal/);
  });

  test("a failed store marks the bubble failed and rejects", async () => {
    const { hook, store } = await setup();
    const threadId = hook.result.current.listThreads()[0].thread.id;
    store.fail = true;
    let error: unknown;
    await act(async () => { await hook.result.current.sendMessage(threadId, { text: "hello" }).catch((e) => { error = e; }); });
    expect(error).toBeTruthy();
    expect(hook.result.current.getThread(threadId)!.last!.status).toBe("failed");
  });

  test("deleteThread removes it from the inbox", async () => {
    const { hook } = await setup();
    const first = hook.result.current.listThreads()[0];
    await act(() => hook.result.current.deleteThread(first.thread.id));
    expect(hook.result.current.listThreads().some((s) => s.thread.id === first.thread.id)).toBe(false);
  });
});

describe("inbox screen", () => {
  test("renders conversations with previews, unread dots and New message", async () => {
    render(<Providers><ToastProvider><InboxScreen /></ToastProvider></Providers>);
    await waitFor(() => expect(screen.getByTestId("thread-th_profile_eli")).toBeTruthy(), { timeout: 4000 });
    expect(screen.getByText("Eli Marlowe")).toBeTruthy();
    expect(screen.getByText(/^Offer: \$/)).toBeTruthy();
    expect(screen.getByText("You: Service request: Mixing, Standard package")).toBeTruthy();
    expect(screen.getByText("You: Beat: Afterglow")).toBeTruthy();
    expect(screen.getByTestId("thread-unread-th_profile_eli")).toBeTruthy();
    expect(screen.getByTestId("thread-th_producer_hollis").props.accessibilityLabel).not.toMatch(/unread/);

    fireEvent.changeText(screen.getByTestId("messages-search"), "nadia");
    await waitFor(() => expect(screen.queryByTestId("thread-th_profile_eli")).toBeNull());
    expect(screen.getByTestId("thread-th_producer_nadia")).toBeTruthy();

    fireEvent.press(screen.getByTestId("messages-new"));
    const sheet = await screen.findByTestId("people-sheet");
    expect(within(sheet).getByTestId("people-profile_cy")).toBeTruthy();
    expect(within(sheet).queryByTestId(`people-${DEMO_USER.id}`)).toBeNull();
  });
});
