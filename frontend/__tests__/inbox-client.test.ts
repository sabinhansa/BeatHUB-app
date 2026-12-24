// The live inbox without React: two accounts talking through one in-memory server.
import { createFakeMessaging } from "@/__tests__/support/fakeMessaging";
import { MessagingError } from "@/src/contracts/messages";
import { createInboxClient, InboxClient, mergeMessages, POLL_MS, SETTLE_MS, TYPING_MS } from "@/src/messaging/inboxClient";
import { SandboxRepositoryError, toRepoError, withRetry } from "@/src/repositories/sandboxRepository";

const network = () => new SandboxRepositoryError("network");
const flush = async () => { for (let i = 0; i < 60; i += 1) await Promise.resolve(); };

let clients: InboxClient[] = [];
let ids = 0;
function join(server: ReturnType<typeof createFakeMessaging>, profileId: string) {
  const client = createInboxClient({
    messaging: server.forAccount(profileId), profileId, run: (task) => withRetry(task), newId: () => `client_${(ids += 1)}`,
    isMissing: (cause) => toRepoError(cause).code === "not_found",
  });
  clients.push(client);
  client.start();
  return client;
}

async function pair() {
  const server = createFakeMessaging();
  const ada = join(server, "profile_ada");
  const bo = join(server, "profile_bo");
  const room = await ada.startWith("profile_bo");
  await flush();
  return { server, ada, bo, room };
}

const texts = (client: InboxClient, room: string) => client.getState().chats[room]?.messages.map((m) => m.text);

beforeEach(() => { jest.useFakeTimers(); clients = []; });
afterEach(() => { clients.forEach((client) => client.stop()); jest.useRealTimers(); });

test("a message shows at once, reaches the other account, and its receipts come back", async () => {
  const { ada, bo, room } = await pair();
  const stop = ada.watch(room);
  await flush();
  const sending = ada.send(room, "yo", null, null);
  expect(ada.getState().chats[room].pending).toMatchObject([{ text: "yo", failed: false }]);
  await sending;
  await flush();
  expect(ada.getState().chats[room].pending).toEqual([]);
  expect(texts(ada, room)).toEqual(["yo"]);
  expect(bo.getState().chats[room].record).toMatchObject({ unread: 1, peer: { id: "profile_ada" } });
  // Arriving on the other phone is a delivery, not a read.
  expect(ada.getState().chats[room].record).toMatchObject({ peerDeliveredSeq: 1, peerReadSeq: 0 });
  bo.watch(room);
  await flush();
  bo.markRead(room);
  expect(bo.getState().chats[room].record.unread).toBe(0);
  await flush();
  expect(ada.getState().chats[room].record.peerReadSeq).toBe(1);
  stop();
});

test("a retry after a lost reply stores the message once", async () => {
  const { server, ada, room } = await pair();
  server.failNext("send", network(), 3);
  await expect(ada.send(room, "hello", null, null)).rejects.toMatchObject({ code: "network" });
  const [failed] = ada.getState().chats[room].pending;
  expect(failed.failed).toBe(true);
  await ada.resend(room, failed.clientId);
  await server.forAccount("profile_ada").send({ conversationId: room, clientId: failed.clientId, text: "hello", card: null });
  ada.watch(room);
  await flush();
  expect(texts(ada, room)).toEqual(["hello"]);
  expect(ada.getState().chats[room].pending).toEqual([]);
});

test("a refusal is not repeated and leaves the bubble marked", async () => {
  const { server, ada, room } = await pair();
  server.failNext("send", new MessagingError("invalid_offer"));
  const before = server.calls.filter((call) => call === "send").length;
  await expect(ada.send(room, null, { kind: "offer", listingId: "l", optionKey: "basic", priceCents: 1 }, null)).rejects.toMatchObject({ reason: "invalid_offer" });
  expect(server.calls.filter((call) => call === "send")).toHaveLength(before + 1);
  expect(ada.getState().chats[room].pending[0].failed).toBe(true);
});

test("messages written quickly arrive in order", async () => {
  const { ada, bo, room } = await pair();
  bo.watch(room);
  await Promise.all(["one", "two", "three"].map((text) => ada.send(room, text, null, null)));
  await flush();
  expect(texts(bo, room)).toEqual(["one", "two", "three"]);
});

test("everything missed while offline is filled in, across more than one page", async () => {
  const { server, ada, bo, room } = await pair();
  ada.watch(room);
  await bo.send(room, "before", null, null);
  await flush();
  server.setOnline(false);
  const writer = server.forAccount("profile_bo");
  await server.whileOffline(async () => {
    for (let i = 1; i <= 70; i += 1) await writer.send({ conversationId: room, clientId: `late_${i}`, text: `late ${i}`, card: null });
  });
  expect(texts(ada, room)).toEqual(["before"]);
  server.setOnline(true);
  for (let i = 0; i < 6; i += 1) await flush();
  expect(ada.getState().chats[room].messages.map((m) => m.seq)).toEqual(Array.from({ length: 71 }, (_, i) => i + 1));
});

test("without a live connection it looks for news by itself", async () => {
  const server = createFakeMessaging();
  const ada = join(server, "profile_ada");
  await flush();
  server.setOnline(false);
  const writer = server.forAccount("profile_bo");
  await server.whileOffline(async () => {
    const { id } = await writer.openConversation("profile_ada");
    await writer.send({ conversationId: id, clientId: "c", text: "hi", card: null });
  });
  expect(Object.keys(ada.getState().chats)).toHaveLength(0);
  // Requests work again, but Realtime never says so.
  await server.whileOffline(async () => { jest.advanceTimersByTime(POLL_MS); await flush(); });
  expect(Object.values(ada.getState().chats)[0].record.unread).toBe(1);
});

test("an event dropped just after connecting is caught up without another one", async () => {
  const { server, ada, room } = await pair();
  // Stored, but Realtime tells nobody, and the connection never goes down.
  await server.whileOffline(() => server.forAccount("profile_bo").send({ conversationId: room, clientId: "early", text: "first", card: null }));
  server.setOnline(true);
  await flush();
  expect(texts(ada, room)).toEqual([]);
  jest.advanceTimersByTime(SETTLE_MS[0]);
  await flush();
  expect(texts(ada, room)).toEqual(["first"]);
});

test("older messages load a page at a time", async () => {
  const { server, ada, room } = await pair();
  const writer = server.forAccount("profile_bo");
  for (let i = 1; i <= 45; i += 1) await writer.send({ conversationId: room, clientId: `c${i}`, text: `${i}`, card: null });
  const later = join(server, "profile_ada");
  await flush();
  later.watch(room);
  await flush();
  expect(texts(later, room)?.[0]).toBe("16");
  expect(later.getState().chats[room].older).toBe(true);
  await later.loadOlder(room);
  expect(texts(later, room)).toHaveLength(45);
  expect(later.getState().chats[room].older).toBe(false);
  expect(ada).toBeTruthy();
});

test("an answered offer changes on both sides, and a late second answer is refused", async () => {
  const { ada, bo, room } = await pair();
  ada.watch(room);
  bo.watch(room);
  await ada.send(room, null, { kind: "offer", listingId: "listing_1", optionKey: "premium", priceCents: 4000 }, null);
  await flush();
  const card = bo.getState().chats[room].messages[0].card;
  if (card?.kind !== "offer") throw new Error("no offer");
  await bo.answerOffer(room, card.offerId, "accepted");
  await flush();
  expect(ada.getState().chats[room].messages[0].card).toMatchObject({ state: "accepted" });
  await expect(ada.answerOffer(room, card.offerId, "withdrawn")).rejects.toMatchObject({ reason: "offer_closed" });
});

test("typing shows for a few seconds, not on the writer's side, and ends with the message", async () => {
  const { ada, bo, room } = await pair();
  ada.watch(room);
  await bo.send(room, "x", null, null);
  bo.watch(room);
  await flush();
  bo.sayTyping(room);
  expect(ada.getState().chats[room].typing).toBe(true);
  expect(bo.getState().chats[room].typing).toBe(false);
  jest.advanceTimersByTime(TYPING_MS + 1);
  expect(ada.getState().chats[room].typing).toBe(false);
  bo.sayTyping(room);
  expect(ada.getState().chats[room].typing).toBe(true);
  await bo.send(room, "done", null, null);
  await flush();
  expect(ada.getState().chats[room].typing).toBe(false);
});

test("clearing hides a conversation until somebody writes again, and only for one side", async () => {
  const { ada, bo, room } = await pair();
  await bo.send(room, "old", null, null);
  await flush();
  await ada.clear(room);
  await flush();
  expect(ada.getState().chats[room]).toBeUndefined();
  await bo.send(room, "new", null, null);
  await flush();
  ada.watch(room);
  await flush();
  expect(texts(ada, room)).toEqual(["new"]);
  bo.watch(room);
  await flush();
  expect(texts(bo, room)).toEqual(["old", "new"]);
});

test("mute, read and clear roll back when the server can't be reached", async () => {
  const { server, ada, bo, room } = await pair();
  await bo.send(room, "hey", null, null);
  await flush();
  server.failNext("setMuted", network(), 3);
  await expect(ada.setMuted(room, true)).rejects.toBeTruthy();
  expect(ada.getState().chats[room].record.muted).toBe(false);
  server.failNext("read", network(), 3);
  ada.markRead(room);
  await flush();
  expect(ada.getState().chats[room].record.unread).toBe(1);
  server.failNext("clearConversation", network(), 3);
  await expect(ada.clear(room)).rejects.toBeTruthy();
  expect(ada.getState().chats[room].record.id).toBe(room);
});

test("a failed first load is an error that a retry recovers, and a vanished conversation is missing", async () => {
  const server = createFakeMessaging();
  server.failNext("listConversations", network(), 6);
  const ada = join(server, "profile_ada");
  await flush();
  await flush();
  expect(ada.getState().status).toBe("error");
  await ada.sync();
  expect(ada.getState().status).toBe("ready");
  ada.watch("gone");
  await flush();
  expect(ada.getState().missing.has("gone")).toBe(true);
});

test("notifications count up live and are read up to the newest one seen", async () => {
  const { server, ada } = await pair();
  server.notify("profile_ada", {});
  await flush();
  expect(ada.getState().counts.notifications).toBe(1);
  await ada.refreshNotifications();
  ada.readNotifications();
  expect(ada.getState().counts.notifications).toBe(0);
  await flush();
  server.notify("profile_ada", { kind: "follow" });
  await flush();
  expect(ada.getState().counts.notifications).toBe(1);
  expect(ada.getState().notifications.items.map((n) => n.read)).toEqual([false, true]);
});

test("after stop nothing changes any more", async () => {
  const { ada, bo, room } = await pair();
  ada.stop();
  const before = ada.getState();
  await bo.send(room, "late", null, null);
  await flush();
  expect(ada.getState()).toBe(before);
});

test("merging keeps one copy per position, the newest", () => {
  const at = (seq: number, text: string) => ({ id: `${seq}`, conversationId: "c", seq, senderId: "a", clientId: null, text, card: null, createdAt: "", removed: false });
  expect(mergeMessages([at(1, "a"), at(3, "c")], [at(2, "b"), at(3, "C")]).map((m) => m.text)).toEqual(["a", "b", "C"]);
});
