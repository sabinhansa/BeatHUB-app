// Messages on the live adapter: what it sends, how it reads replies and refusals, and how it listens.
import { createLiveSandboxRepository, LiveClient } from "@/src/repositories/liveSandboxRepository";
import { mapCard, RealtimeChannelLike } from "@/src/repositories/liveMessaging";

const API = "https://sandbox.example.test";
const ME = "18000000-0000-4000-8000-000000000001";
const peer = { id: "p2", handle: "bo", displayName: "Bo", avatar: { path: "p2/a.jpg", url: "/storage/v1/object/a.jpg", contentType: "image/jpeg", bytes: 10, durationSec: null } };
const wire = (over: Record<string, unknown> = {}) => ({ id: "m1", conversationId: "c1", seq: 1, senderId: ME, clientId: "k1", text: "yo", attachment: null, createdAt: "2026-12-24T12:00:00.000000Z", removed: false, ...over });
const row = { id: "c1", peer, muted: false, readSeq: 0, lastSeq: 1, peerReadSeq: 0, peerDeliveredSeq: 1, lastMessage: wire(), unread: 0, lastMessageAt: "2026-12-24T12:00:00.000000Z" };

function setup() {
  const calls: [string, Record<string, unknown> | undefined][] = [];
  const log: string[] = [];
  let reply: { data: unknown; error: { code?: string; message?: string; status?: number } | null } = { data: null, error: null };
  let session: { access_token: string; user: { id: string } } | null = { access_token: "t", user: { id: ME } };
  const channels: { topic: string; handlers: Record<string, (m: { payload?: unknown }) => void>; status?: (s: string) => void; sent: unknown[] }[] = [];
  let letGo: (() => void) | null = null;
  const client = {
    auth: { getSession: async () => ({ data: { session }, error: null }), signOut: async () => { session = null; return { error: null }; } },
    rpc: async (fn: string, args?: Record<string, unknown>) => { calls.push([fn, args]); return reply; },
    realtime: { setAuth: async () => { log.push("auth"); } },
    channel: (topic: string) => {
      log.push(`join ${topic}`);
      const entry: (typeof channels)[number] = { topic, handlers: {}, sent: [] };
      channels.push(entry);
      const channel: RealtimeChannelLike = {
        on: (_type, { event }, callback) => { entry.handlers[event] = callback; return channel; },
        subscribe: (callback) => { entry.status = callback; return channel; },
        send: async (message) => { entry.sent.push(message); return "ok"; },
      };
      return channel;
    },
    removeChannel: () => new Promise<void>((resolve) => { log.push("leave"); letGo = resolve; }),
  } as unknown as LiveClient;
  const { messaging } = createLiveSandboxRepository({ client, apiUrl: API });
  return { messaging, calls, log, channels, answer: (data: unknown) => { reply = { data, error: null }; }, refuse: (error: NonNullable<typeof reply.error>) => { reply = { data: null, error }; }, session: () => session, left: () => letGo?.() };
}
const settle = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };

test("conversations map the person, the last message and a playable photo address", async () => {
  const { messaging, calls, answer } = setup();
  answer({ items: [row], nextCursor: "next" });
  const page = await messaging.listConversations({ limit: 5 });
  expect(calls[0]).toEqual(["list_conversations_v1", { cursor: null, page_limit: 5 }]);
  expect(page.nextCursor).toBe("next");
  expect(page.items[0]).toMatchObject({ peer: { handle: "bo", avatar: { url: `${API}/storage/v1/object/a.jpg` } }, lastMessage: { text: "yo", card: null, clientId: "k1" } });
});

test("sending passes the client id and the ids of the shared item only", async () => {
  const { messaging, calls, answer } = setup();
  answer(wire());
  const card = { kind: "offer" as const, listingId: "l1", optionKey: "basic", priceCents: 2000 };
  await messaging.send({ conversationId: "c1", clientId: "k1", text: null, card });
  expect(calls[0]).toEqual(["send_message_v1", { conversation_id: "c1", client_id: "k1", body: null, attachment: card }]);
});

test("a card from a newer server does not break the conversation", () => {
  expect(mapCard({ kind: "poll", title: "?" })).toBeNull();
  expect(mapCard({ kind: "offer", title: "No terms", artwork: {} })).toBeNull();
  expect(mapCard({ kind: "beat", id: "b1", title: "Night", byline: "Bo" })).toEqual({ kind: "beat", id: "b1", title: "Night", byline: "Bo" });
});

test("a refused message keeps you signed in, a denial ends the session, too many sends is its own code", async () => {
  const kit = setup();
  const send = () => kit.messaging.send({ conversationId: "c1", clientId: "k", text: "x", card: null });
  kit.refuse({ code: "22023", message: "offer_closed", status: 400 });
  await expect(kit.messaging.answerOffer("o1", "accepted")).rejects.toMatchObject({ name: "MessagingError", reason: "offer_closed" });
  kit.refuse({ code: "PT429", message: "rate_limited" });
  await expect(send()).rejects.toMatchObject({ code: "rate_limited", retryable: false });
  kit.refuse({ code: "P0002", message: "not_found" });
  await expect(send()).rejects.toMatchObject({ code: "not_found" });
  expect(kit.session()).not.toBeNull();
  kit.refuse({ code: "42501", message: "revoked" });
  await expect(send()).rejects.toMatchObject({ code: "revoked" });
  expect(kit.session()).toBeNull();
});

test("the inbox topic is private, signed in first, and passes on ids only", async () => {
  const { messaging, log, channels } = setup();
  const seen: unknown[] = [];
  const note = (name: string) => (event?: unknown) => { seen.push([name, event]); };
  const stop = messaging.listen(ME, { onReady: note("ready"), onDown: note("down"), onMessage: note("message"), onOffer: note("offer"), onReceipt: note("receipt"), onNotification: () => seen.push("note") });
  await settle();
  expect(log).toEqual(["auth", `join inbox:${ME}`]);
  const [{ handlers, status }] = channels;
  status?.("SUBSCRIBED");
  handlers.message({ payload: { conversationId: "c1", seq: 4, id: "x" } });
  handlers.message({ payload: { nonsense: true } });
  handlers.notification({ payload: {} });
  status?.("CHANNEL_ERROR");
  expect(seen).toEqual([["ready", undefined], ["message", { conversationId: "c1", seq: 4 }], "note", ["down", undefined]]);
  stop();
  expect(log.at(-1)).toBe("leave");
});

test("typing waits for the topic, ignores your own other phone, and a reopened chat waits for the old channel", async () => {
  const { messaging, log, channels, left } = setup();
  const heard = jest.fn();
  const first = messaging.joinTyping("c1", ME, heard);
  first.send();
  await settle();
  expect(channels[0].sent).toEqual([]);
  channels[0].status?.("SUBSCRIBED");
  first.send();
  expect(channels[0].sent).toEqual([{ type: "broadcast", event: "typing", payload: { from: ME } }]);
  channels[0].handlers.typing({ payload: { from: ME } });
  expect(heard).not.toHaveBeenCalled();
  channels[0].handlers.typing({ payload: { from: "p2" } });
  expect(heard).toHaveBeenCalledTimes(1);
  first.close();
  messaging.joinTyping("c1", ME, heard);
  await settle();
  expect(log.filter((line) => line.startsWith("join"))).toHaveLength(1);
  left();
  await settle();
  expect(log.filter((line) => line.startsWith("join"))).toHaveLength(2);
});
