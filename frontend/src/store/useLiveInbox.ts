// Messages and notifications on a live session. The work happens in src/messaging/inboxClient.ts;
// this file ties it to React and turns the server's records into what the screens show.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { AppState } from "react-native";

import type { CardInput, MessageCard, MessageRecord, NotificationPreferences, NotificationRecord, Person, SandboxMessaging } from "@/src/contracts/messages";
import { artworkFor } from "@/src/data/shopFixtures";
import { formatPrice } from "@/src/data/shopPricing";
import { Chat, createInboxClient, EMPTY_INBOX, PendingMessage } from "@/src/messaging/inboxClient";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { previewOf, sortInbox } from "@/src/store/inbox";
import type { NotificationsState } from "@/src/store/useNotificationsState";
import { cleanMessageText, MessagesState } from "@/src/store/useMessagesState";
import { avatarTones } from "@/src/theme/palette";
import type { AppNotification, ChatMessage, ChatProfile, MessageAttachment, ThreadSummary } from "@/src/types/messages";
import type { LicenseTierId, ServicePackageId } from "@/src/types/shop";
import { hashOf } from "@/src/utils/hash";
import { uuid } from "@/src/utils/uuid";

export interface LiveInboxSource {
  messaging: SandboxMessaging;
  /** The signed-in profile, or null while nobody is. */
  profileId: string | null;
  /** Runs a request with retries, session checks and denial handling. */
  run: <Value>(task: () => Promise<Value>) => Promise<Value>;
}

export const toChatProfile = (person: Person): ChatProfile => ({
  id: person.id, name: person.displayName, handle: `@${person.handle}`, color: avatarTones[hashOf(person.id) % avatarTones.length],
  ...(person.avatar?.url ? { avatarUri: person.avatar.url } : {}),
});

/** A shared item as the bubble shows it. */
export function toAttachment(card: MessageCard): MessageAttachment {
  switch (card.kind) {
    case "beat":
      return { kind: "beat", beatId: card.id, title: card.title, byline: card.byline, artwork: artworkFor(hashOf(card.id)) };
    case "demo":
      return { kind: "demo", demoId: card.id, title: card.title, beatTitle: card.beatTitle, byline: card.byline, artwork: artworkFor(hashOf(card.beatId)) };
    case "listing":
      return {
        kind: "listing", listingId: card.listingId, listingType: card.listingType, title: card.title, byline: card.byline, artwork: card.artwork,
        priceLabel: card.fromCents === 0 ? "Free" : `${card.manyPrices ? "From " : ""}${formatPrice(card.fromCents)}`,
      };
    case "offer":
      return {
        kind: "offer", listingId: card.listingId, title: card.title, artwork: card.artwork, tierId: card.optionKey as LicenseTierId, tierName: card.optionName,
        priceCents: card.priceCents, listCents: card.listCents, state: card.state, offerId: card.offerId, buyerId: card.buyerId,
      };
    case "service_request":
      return {
        kind: "service_request", listingId: card.listingId, title: card.title, artwork: card.artwork, packageId: card.optionKey as ServicePackageId,
        packageName: card.optionName, priceCents: card.priceCents, deliveryDays: card.deliveryDays, state: card.state, offerId: card.offerId, buyerId: card.buyerId,
      };
  }
}

/** What the server needs to build the same card itself. */
export function toCardInput(a: MessageAttachment): CardInput {
  switch (a.kind) {
    case "beat":
      return { kind: "beat", id: a.beatId };
    case "demo":
      return { kind: "demo", id: a.demoId };
    case "listing":
      return { kind: "listing", listingId: a.listingId };
    case "offer":
      return { kind: "offer", listingId: a.listingId, optionKey: a.tierId, priceCents: a.priceCents };
    case "service_request":
      return { kind: "service_request", listingId: a.listingId, optionKey: a.packageId };
  }
}

/** Your own messages keep the id they were written with, so a bubble does not jump when it is stored. */
const messageId = (record: MessageRecord) => record.clientId ?? record.id;

function toMessage(record: MessageRecord, { record: chat }: Chat, viewerId: string): ChatMessage {
  const own = record.senderId === viewerId;
  return {
    id: messageId(record), threadId: record.conversationId, senderId: record.senderId, text: record.text, createdAt: record.createdAt,
    ...(record.card ? { attachment: toAttachment(record.card) } : {}),
    ...(record.removed ? { removed: true } : {}),
    status: !own || record.seq <= chat.peerReadSeq ? "read" : record.seq <= chat.peerDeliveredSeq ? "delivered" : "sent",
  };
}

const toWaiting = (message: PendingMessage, threadId: string, viewerId: string): ChatMessage => ({
  id: message.clientId, threadId, senderId: viewerId, text: message.text, createdAt: message.createdAt,
  ...(message.shown ? { attachment: message.shown as MessageAttachment } : {}),
  status: message.failed ? "failed" : "sending",
});

function toSummary(chat: Chat, viewerId: string): ThreadSummary {
  const { record } = chat;
  const messages = [...chat.messages.map((m) => toMessage(m, chat, viewerId)), ...chat.pending.map((m) => toWaiting(m, record.id, viewerId))];
  // The row can be ahead of an opened conversation for a moment while the messages are on their way.
  const ahead = record.lastMessage && record.lastMessage.seq > (chat.messages.at(-1)?.seq ?? 0) ? record.lastMessage : null;
  const last = chat.pending.length === 0 && ahead ? toMessage(ahead, chat, viewerId) : messages.at(-1) ?? null;
  return {
    thread: { id: record.id, peerId: record.peer.id, messages, muted: record.muted, lastReadAt: null },
    peer: toChatProfile(record.peer), last, preview: previewOf(last, viewerId), unread: record.unread,
  };
}

const toNotification = (record: NotificationRecord): AppNotification => ({ ...record, actor: record.actor ? toChatProfile(record.actor) : null });

export interface LiveInbox {
  messages: MessagesState;
  notifications: NotificationsState;
}

const none = () => () => undefined;

export function useLiveInbox(source: LiveInboxSource | null): LiveInbox | null {
  const messaging = source?.messaging ?? null;
  const profileId = source?.profileId ?? null;
  const run = source?.run;
  // One client per account: signing out or switching drops everything it held.
  const client = useMemo(
    () => (messaging && profileId && run ? createInboxClient({ messaging, profileId, run, newId: uuid, isMissing: (cause) => toRepoError(cause).code === "not_found" }) : null),
    [messaging, profileId, run],
  );
  const state = useSyncExternalStore(client?.subscribe ?? none, client?.getState ?? (() => EMPTY_INBOX));

  useEffect(() => {
    if (!client) return;
    client.start();
    // Phones drop the connection in the background, so look for anything missed on the way back.
    const sub = AppState.addEventListener("change", (next) => { if (next === "active") void client.sync(); });
    return () => { sub.remove(); client.stop(); };
  }, [client]);

  // A chat object changes only when something in it does, so its summary can be kept with it.
  const summaries = useMemo(() => new WeakMap<Chat, ThreadSummary>(), [client]); // eslint-disable-line react-hooks/exhaustive-deps
  const summaryOf = useCallback((chat: Chat): ThreadSummary => {
    let summary = summaries.get(chat);
    if (!summary) {
      summary = toSummary(chat, profileId ?? "");
      summaries.set(chat, summary);
    }
    return summary;
  }, [profileId, summaries]);

  // Screens put these in effect dependencies, so they must not change when a message arrives.
  const actions = useMemo(() => {
    if (!messaging || !run) return null;
    const signedIn = () => {
      if (!client) throw new Error("Sign in to send messages.");
      return client;
    };
    const quietly = (work: Promise<unknown> | undefined) => { work?.catch(() => undefined); };
    return {
      refreshMessages: () => quietly(client?.sync()),
      chatPeople: [],
      findChatPeople: async (query) => (await run(() => messaging.listPeople(query))).map(toChatProfile),
      watchThread: (id) => client?.watch(id) ?? (() => undefined),
      reloadThread: (id) => quietly(client?.reload(id)),
      loadOlderMessages: async (id) => { await client?.loadOlder(id); },
      noteTyping: (id) => client?.sayTyping(id),
      openThreadWith: async (personId) => signedIn().startWith(personId),
      sendMessage: async (threadId, payload) => {
        const text = payload.text ? cleanMessageText(payload.text) : "";
        if (!text && !payload.attachment) throw new Error("Write something first.");
        const sent = await signedIn().send(threadId, text || null, payload.attachment ? toCardInput(payload.attachment) : null, payload.attachment);
        return { ...toWaiting(sent, threadId, profileId ?? ""), status: "sent" };
      },
      retryMessage: async (threadId, id) => signedIn().resend(threadId, id),
      markRead: (id) => client?.markRead(id),
      respondToOffer: async (threadId, id, answer) => {
        const card = signedIn().getState().chats[threadId]?.messages.find((m) => messageId(m) === id)?.card;
        if (card?.kind !== "offer" && card?.kind !== "service_request") return;
        await signedIn().answerOffer(threadId, card.offerId, answer);
      },
      setThreadMuted: async (id, muted) => signedIn().setMuted(id, muted),
      deleteThread: async (id) => signedIn().clear(id),
    } satisfies Partial<MessagesState>;
  }, [client, messaging, profileId, run]);

  const { chats, missing, status, counts } = state;
  const messages = useMemo<MessagesState | null>(() => {
    if (!actions) return null;
    const all = Object.values(chats).map(summaryOf);
    return {
      ...actions,
      messagesReady: status === "ready",
      messagesFailed: status === "error",
      getChatProfile: (id) => all.find((s) => s.peer.id === id)?.peer ?? { id, name: "Someone", handle: "", color: avatarTones[0] },
      listThreads: (query) => sortInbox(all, query),
      getThread: (id) => (chats[id] ? summaryOf(chats[id]) : undefined),
      threadStatus: (id) => {
        if (missing.has(id)) return "missing";
        const loaded = chats[id]?.status;
        return loaded === "ready" || loaded === "error" ? loaded : "loading";
      },
      hasOlderMessages: (id) => chats[id]?.older ?? false,
      unreadCount: all.reduce((sum, { thread, unread }) => sum + (thread.muted ? 0 : unread), 0),
      isTyping: (id) => chats[id]?.typing ?? false,
    };
  }, [actions, chats, missing, status, summaryOf]);

  const list = state.notifications;
  const items = useMemo(() => list.items.map(toNotification), [list.items]);
  const noteActions = useMemo(() => (messaging && run ? {
    refresh: async () => { await client?.refreshNotifications().catch(() => undefined); },
    loadMore: async () => { await client?.moreNotifications().catch(() => undefined); },
    markAllRead: () => client?.readNotifications(),
    registerPush: (token: string, platform: "ios" | "android") => run(() => messaging.registerPushToken(token, platform)),
    preferences: {
      load: () => run(() => messaging.preferences()),
      save: (next: NotificationPreferences) => run(() => messaging.savePreferences(next)),
    },
  } : null), [client, messaging, run]);
  const notifications = useMemo<NotificationsState | null>(() => (noteActions ? {
    ...noteActions, status: list.status, items, unread: counts.notifications, hasMore: list.nextCursor !== null,
  } : null), [counts.notifications, items, list.nextCursor, list.status, noteActions]);

  return useMemo(() => (messages && notifications ? { messages, notifications } : null), [messages, notifications]);
}
