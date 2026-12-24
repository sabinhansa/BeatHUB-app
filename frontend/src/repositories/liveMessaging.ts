// Messages and notifications on the live adapter: maps the RPCs of docs/messages.md and listens to
// the two private Realtime topics. Realtime only says that something changed. What changed is always
// read back through an RPC, which checks access again.
import type { MediaRef, Page, PageOptions } from "@/src/contracts/m1";
import type { ConversationRecord, MessageCard, MessageRecord, NotificationRecord, OfferStatus, OfferTerms, Person, SandboxMessaging } from "@/src/contracts/messages";
import { DEFAULT_PAGE_LIMIT, SandboxRepositoryError } from "@/src/repositories/sandboxRepository";

export interface RealtimeChannelLike {
  on(type: "broadcast", filter: { event: string }, callback: (message: { payload?: unknown }) => void): RealtimeChannelLike;
  subscribe(callback?: (status: string) => void): RealtimeChannelLike;
  send(message: { type: "broadcast"; event: string; payload: Record<string, unknown> }): Promise<unknown>;
}

/** The slice of supabase-js that Realtime needs. Without it messages still work, and refresh when a screen opens. */
export interface RealtimeClient {
  channel?(topic: string, options: { config: { private: true } }): RealtimeChannelLike;
  removeChannel?(channel: RealtimeChannelLike): PromiseLike<unknown>;
  realtime?: { setAuth(): PromiseLike<void> };
}

type Json = Record<string, any>;

const OFFER_STATES: readonly OfferStatus[] = ["pending", "accepted", "declined", "withdrawn", "expired", "paid"];
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const textOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null);
const count = (value: unknown): number => (Number.isFinite(value) ? (value as number) : 0);
function broken(): never {
  throw new SandboxRepositoryError("not_found");
}

function mapTerms(card: Json): OfferTerms | null {
  if (typeof card.offerId !== "string" || !OFFER_STATES.includes(card.state)) return null;
  return { offerId: card.offerId, buyerId: text(card.buyerId), sellerId: text(card.sellerId), state: card.state, expiresAt: text(card.expiresAt) };
}

/** A card this version can't show becomes null, so the rest of the conversation still opens. */
export function mapCard(value: unknown): MessageCard | null {
  if (!value || typeof value !== "object") return null;
  const c = value as Json;
  const shared = { title: text(c.title), byline: text(c.byline) };
  switch (c.kind) {
    case "beat":
      return { kind: "beat", id: text(c.id), ...shared };
    case "demo":
      return { kind: "demo", id: text(c.id), ...shared, beatId: text(c.beatId), beatTitle: text(c.beatTitle) };
    case "listing":
      return c.artwork ? { kind: "listing", listingId: text(c.listingId), listingType: c.listingType, ...shared, artwork: c.artwork, fromCents: count(c.fromCents), manyPrices: c.manyPrices === true } : null;
    case "offer":
    case "service_request": {
      const terms = mapTerms(c);
      if (!terms || !c.artwork) return null;
      const option = { listingId: text(c.listingId), ...shared, artwork: c.artwork, optionKey: text(c.optionKey), optionName: text(c.optionName), priceCents: count(c.priceCents) };
      return c.kind === "offer"
        ? { kind: "offer", ...option, listCents: count(c.listCents), ...terms }
        : { kind: "service_request", ...option, deliveryDays: count(c.deliveryDays), ...terms };
    }
    default:
      return null;
  }
}

export function mapMessage(value: unknown): MessageRecord {
  const m = (value ?? {}) as Json;
  if (typeof m.id !== "string" || typeof m.conversationId !== "string" || typeof m.seq !== "number" || typeof m.senderId !== "string") return broken();
  return {
    id: m.id, conversationId: m.conversationId, seq: m.seq, senderId: m.senderId, clientId: textOrNull(m.clientId),
    text: textOrNull(m.text), card: mapCard(m.attachment), createdAt: text(m.createdAt), removed: m.removed === true,
  };
}

export interface LiveMessagingOptions {
  client: RealtimeClient;
  /** Runs one RPC with the adapter's session, denial and error handling. */
  call: (fn: string, args: Record<string, unknown>) => Promise<unknown>;
  mapMedia: (value: unknown) => MediaRef | null;
}

export function createLiveMessaging({ client, call, mapMedia }: LiveMessagingOptions): SandboxMessaging {
  const mapPerson = (value: unknown): Person | null => {
    const p = (value ?? {}) as Json;
    if (typeof p.id !== "string" || typeof p.handle !== "string" || typeof p.displayName !== "string") return null;
    return { id: p.id, handle: p.handle, displayName: p.displayName, avatar: mapMedia(p.avatar) };
  };
  const mapConversation = (value: unknown): ConversationRecord => {
    const c = (value ?? {}) as Json;
    const peer = mapPerson(c.peer);
    if (typeof c.id !== "string" || !peer) return broken();
    return {
      id: c.id, peer, muted: c.muted === true, readSeq: count(c.readSeq), lastSeq: count(c.lastSeq),
      peerReadSeq: count(c.peerReadSeq), peerDeliveredSeq: count(c.peerDeliveredSeq),
      lastMessage: c.lastMessage ? mapMessage(c.lastMessage) : null, unread: count(c.unread), lastMessageAt: textOrNull(c.lastMessageAt),
    };
  };
  const mapNotification = (value: unknown): NotificationRecord => {
    const n = (value ?? {}) as Json;
    if (typeof n.id !== "string" || typeof n.kind !== "string") return broken();
    return {
      id: n.id, kind: n.kind, actor: mapPerson(n.actor), actorCount: count(n.actorCount), targetType: textOrNull(n.targetType),
      targetId: textOrNull(n.targetId), preview: textOrNull(n.preview), createdAt: text(n.createdAt), read: n.read === true,
    };
  };
  const preferences = (value: unknown) => {
    const p = (value ?? {}) as Json;
    return { messages: p.messages !== false, offers: p.offers !== false, activity: p.activity !== false, sales: p.sales !== false };
  };
  const page = <Item,>(value: unknown, map: (item: unknown) => Item): Page<Item> => {
    const p = (value ?? {}) as Json;
    if (!Array.isArray(p.items)) return broken();
    return { items: p.items.map(map), nextCursor: textOrNull(p.nextCursor) };
  };
  const pageArgs = ({ cursor, limit }: PageOptions = {}) => ({ cursor: cursor ?? null, page_limit: limit ?? DEFAULT_PAGE_LIMIT });

  // The client hands out the same channel object until a closing one has left, and it can't be joined
  // twice. Opening a topic therefore waits for its earlier channel to finish closing.
  const closing = new Map<string, Promise<unknown>>();
  const join = (topic: string, build: (channel: RealtimeChannelLike) => void, onStatus?: (status: string) => void) => {
    let channel: RealtimeChannelLike | null = null;
    let stopped = false;
    void (async () => {
      try {
        await closing.get(topic);
        await client.realtime?.setAuth();
        if (stopped || !client.channel) return;
        channel = client.channel(topic, { config: { private: true } });
        build(channel);
        channel.subscribe(onStatus);
      } catch (cause) {
        console.warn("[messages] Live updates are off", cause instanceof Error ? cause.message : "");
      }
    })();
    return {
      channel: () => channel,
      close: () => {
        stopped = true;
        if (!channel || !client.removeChannel) return;
        const left = Promise.resolve(client.removeChannel(channel)).catch(() => undefined).then(() => {
          if (closing.get(topic) === left) closing.delete(topic);
        });
        closing.set(topic, left);
      },
    };
  };

  return {
    listConversations: async (options) => page(await call("list_conversations_v1", pageArgs(options)), mapConversation),
    getConversation: async (id) => mapConversation(await call("get_conversation_v1", { conversation_id: id })),
    openConversation: async (profileId) => mapConversation(await call("open_conversation_v1", { profile_id: profileId })),
    listMessages: async (id, { before, after, limit } = {}) => {
      const reply = (await call("list_messages_v1", { conversation_id: id, before_seq: before ?? null, after_seq: after ?? null, page_limit: limit ?? 30 }) ?? {}) as Json;
      if (!Array.isArray(reply.items)) return broken();
      return { items: reply.items.map(mapMessage), more: reply.more === true };
    },
    send: async ({ conversationId, clientId, text: body, card }) =>
      mapMessage(await call("send_message_v1", { conversation_id: conversationId, client_id: clientId, body, attachment: card })),
    markConversation: async (id, upTo, opened) => { await call("mark_conversation_v1", { conversation_id: id, up_to: upTo, opened }); },
    setMuted: async (id, muted) => { await call("set_conversation_muted_v1", { conversation_id: id, muted }); },
    clearConversation: async (id) => { await call("clear_conversation_v1", { conversation_id: id }); },
    answerOffer: async (offerId, answer) => mapMessage(await call("respond_to_offer_v1", { offer_id: offerId, answer })),
    listPeople: async (search, limit = 30) => {
      const reply = await call("list_people_v1", { search: search.trim().slice(0, 60), page_limit: limit });
      return Array.isArray(reply) ? reply.map(mapPerson).filter((person): person is Person => person !== null) : broken();
    },
    counts: async () => {
      const reply = (await call("inbox_counts_v1", {}) ?? {}) as Json;
      return { messages: count(reply.messages), notifications: count(reply.notifications) };
    },
    listNotifications: async (options) => page(await call("list_notifications_v1", pageArgs(options)), mapNotification),
    markNotificationsRead: async (upTo) => { await call("mark_notifications_read_v1", { up_to: upTo }); },
    preferences: async () => preferences(await call("notification_preferences_v1", {})),
    savePreferences: async ({ messages, offers, activity, sales }) => preferences(await call("set_notification_preferences_v1", { messages, offers, activity, sales })),
    registerPushToken: async (token, platform) => { await call("register_push_token_v1", { token, platform }); },
    unregisterPushToken: async (token) => { await call("unregister_push_token_v1", { token }); },

    listen: (profileId, events) => {
      const at = (payload: unknown) => {
        const p = (payload ?? {}) as Json;
        return typeof p.conversationId === "string" ? { conversationId: p.conversationId, seq: count(p.seq) } : null;
      };
      return join(`inbox:${profileId}`, (channel) => {
        channel
          .on("broadcast", { event: "message" }, ({ payload }) => { const e = at(payload); if (e) events.onMessage(e); })
          .on("broadcast", { event: "offer" }, ({ payload }) => { const e = at(payload); if (e) events.onOffer(e); })
          .on("broadcast", { event: "receipt" }, ({ payload }) => { const e = at(payload); if (e) events.onReceipt(e); })
          .on("broadcast", { event: "notification" }, () => events.onNotification());
      }, (status) => (status === "SUBSCRIBED" ? events.onReady() : events.onDown())).close;
    },
    joinTyping: (conversationId, profileId, onTyping) => {
      let ready = false;
      const topic = join(`conversation:${conversationId}`, (channel) => {
        channel.on("broadcast", { event: "typing" }, ({ payload }) => { if ((payload as Json | undefined)?.from !== profileId) onTyping(); });
      }, (status) => { ready = status === "SUBSCRIBED"; });
      return {
        // Before the topic is joined the client would fall back to an HTTP request per keystroke.
        send: () => { if (ready) void topic.channel()?.send({ type: "broadcast", event: "typing", payload: { from: profileId } }).catch(() => undefined); },
        close: () => { ready = false; topic.close(); },
      };
    },
  };
}
