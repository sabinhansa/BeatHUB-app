// An in-memory messaging server for tests. It follows the rules of docs/messages.md that a client can
// notice: positions, repeat-safe sends, receipts, cleared conversations and hints that carry ids only.
import type { ConversationRecord, InboxEvents, MessageCard, MessageRecord, NotificationRecord, Person, SandboxMessaging } from "@/src/contracts/messages";
import { MessagingError } from "@/src/contracts/messages";
import { SandboxRepositoryError } from "@/src/repositories/sandboxRepository";

interface Member { read: number; delivered: number; cleared: number; muted: boolean }
interface Room { id: string; members: Record<string, Member>; messages: MessageRecord[] }

const person = (id: string): Person => ({ id, handle: id.replace("profile_", ""), displayName: id.replace("profile_", "").replace(/^./, (c) => c.toUpperCase()), avatar: null });

export function createFakeMessaging() {
  const rooms = new Map<string, Room>();
  const inboxes = new Map<string, Set<InboxEvents>>();
  const typing = new Map<string, Set<{ who: string; hear: () => void }>>();
  const notes = new Map<string, NotificationRecord[]>();
  const failures: { method: string; error: Error }[] = [];
  const calls: string[] = [];
  let online = true;
  let minutes = 0;

  const time = () => new Date(Date.UTC(2026, 11, 24, 12) + (minutes += 1) * 1000).toISOString();
  const hint = (who: string, tell: (events: InboxEvents) => void) => { if (online) inboxes.get(who)?.forEach(tell); };
  const enter = async (method: string) => {
    calls.push(method);
    await Promise.resolve();
    const index = failures.findIndex((failure) => failure.method === method);
    if (index >= 0) throw failures.splice(index, 1)[0].error;
    if (!online) throw new SandboxRepositoryError("network");
  };

  const forAccount = (me: string): SandboxMessaging => {
    const room = (id: string) => {
      const found = rooms.get(id);
      if (!found?.members[me]) throw new SandboxRepositoryError("not_found");
      return found;
    };
    const other = (r: Room) => Object.keys(r.members).find((id) => id !== me)!;
    const view = (m: MessageRecord): MessageRecord => ({ ...m, clientId: m.senderId === me ? m.clientId : null });
    const row = (r: Room): ConversationRecord => {
      const mine = r.members[me];
      const theirs = r.members[other(r)];
      const visible = r.messages.filter((m) => m.seq > mine.cleared);
      const last = visible.at(-1);
      return {
        id: r.id, peer: person(other(r)), muted: mine.muted, readSeq: mine.read, lastSeq: r.messages.length,
        peerReadSeq: theirs.read, peerDeliveredSeq: Math.max(theirs.read, theirs.delivered), lastMessage: last ? view(last) : null,
        unread: visible.filter((m) => m.senderId !== me && m.seq > mine.read).length, lastMessageAt: last?.createdAt ?? null,
      };
    };
    return {
      listConversations: async () => {
        await enter("listConversations");
        return { items: [...rooms.values()].filter((r) => r.members[me] && r.messages.length > r.members[me].cleared).map(row), nextCursor: null };
      },
      getConversation: async (id) => { await enter("getConversation"); return row(room(id)); },
      openConversation: async (id) => {
        await enter("openConversation");
        const key = [me, id].sort().join("+");
        const fresh = (): Member => ({ read: 0, delivered: 0, cleared: 0, muted: false });
        if (!rooms.has(key)) rooms.set(key, { id: key, members: { [me]: fresh(), [id]: fresh() }, messages: [] });
        return row(rooms.get(key)!);
      },
      listMessages: async (id, { before, after, limit = 30 } = {}) => {
        await enter("listMessages");
        const r = room(id);
        const all = r.messages.filter((m) => m.seq > r.members[me].cleared && (!before || m.seq < before) && m.seq > (after ?? 0)).map(view);
        return { items: after !== undefined ? all.slice(0, limit) : all.slice(-limit), more: all.length > limit };
      },
      send: async ({ conversationId, clientId, text, card }) => {
        await enter("send");
        const r = room(conversationId);
        const stored = r.messages.find((m) => m.senderId === me && m.clientId === clientId);
        if (stored) return view(stored);
        const seq = r.messages.length + 1;
        const deal = { offerId: `offer_${seq}`, buyerId: me, sellerId: other(r), state: "pending" as const, expiresAt: time() };
        const art = { color: "#111111", ink: "#eeeeee", motif: 0 };
        const shown: MessageCard | null = card?.kind === "offer"
          ? { kind: "offer", listingId: card.listingId, title: "Night Drive", byline: "Bo", artwork: art, optionKey: card.optionKey, optionName: "Premium", priceCents: card.priceCents, listCents: 5000, ...deal }
          : null;
        const message: MessageRecord = { id: `m_${conversationId}_${seq}`, conversationId, seq, senderId: me, clientId, text, card: shown, createdAt: time(), removed: false };
        r.messages.push(message);
        r.members[me] = { ...r.members[me], read: seq, delivered: seq };
        for (const id of Object.keys(r.members)) hint(id, (events) => events.onMessage({ conversationId, seq }));
        return view(message);
      },
      markConversation: async (id, upTo, opened) => {
        await enter(opened ? "read" : "delivered");
        const r = room(id);
        const mine = r.members[me];
        r.members[me] = { ...mine, delivered: Math.max(mine.delivered, upTo), read: opened ? Math.max(mine.read, upTo) : mine.read };
        for (const who of Object.keys(r.members)) hint(who, (events) => events.onReceipt({ conversationId: id }));
      },
      setMuted: async (id, muted) => { await enter("setMuted"); room(id).members[me].muted = muted; },
      clearConversation: async (id) => {
        await enter("clearConversation");
        const r = room(id);
        r.members[me] = { ...r.members[me], cleared: r.messages.length, read: r.messages.length };
      },
      answerOffer: async (offerId, answer) => {
        await enter("answerOffer");
        for (const r of rooms.values()) {
          const message = r.messages.find((m) => m.card?.kind === "offer" && m.card.offerId === offerId);
          if (message?.card?.kind !== "offer") continue;
          if (message.card.state !== "pending") throw new MessagingError("offer_closed");
          const next = { ...message, card: { ...message.card, state: answer } };
          r.messages[message.seq - 1] = next;
          for (const who of Object.keys(r.members)) hint(who, (events) => events.onOffer({ conversationId: r.id, seq: message.seq }));
          return view(next);
        }
        throw new SandboxRepositoryError("not_found");
      },
      listPeople: async (search) => { await enter("listPeople"); return ["profile_bo", "profile_cy", "profile_dee"].filter((id) => id !== me && id.includes(search)).map(person); },
      counts: async () => { await enter("counts"); return { messages: 0, notifications: (notes.get(me) ?? []).filter((n) => !n.read).length }; },
      listNotifications: async () => { await enter("listNotifications"); return { items: [...(notes.get(me) ?? [])].reverse(), nextCursor: null }; },
      markNotificationsRead: async (upTo) => {
        await enter("markNotificationsRead");
        notes.set(me, (notes.get(me) ?? []).map((n) => (n.createdAt <= upTo ? { ...n, read: true } : n)));
      },
      preferences: async () => { await enter("preferences"); return { messages: true, offers: true, activity: true, sales: true }; },
      savePreferences: async (next) => { await enter("savePreferences"); return next; },
      registerPushToken: async (token) => { await enter(`registerPushToken:${token}`); },
      unregisterPushToken: async () => { await enter("unregisterPushToken"); },
      listen: (profileId, events) => {
        const set = inboxes.get(profileId) ?? new Set();
        inboxes.set(profileId, set.add(events));
        if (online) void Promise.resolve().then(() => events.onReady());
        return () => { set.delete(events); };
      },
      joinTyping: (id, who, hear) => {
        const entry = { who, hear };
        const set = typing.get(id) ?? new Set();
        typing.set(id, set.add(entry));
        return { send: () => set.forEach((e) => { if (e.who !== who) e.hear(); }), close: () => { set.delete(entry); } };
      },
    };
  };

  return {
    forAccount,
    calls,
    failNext: (method: string, error: Error, times = 1) => { for (let i = 0; i < times; i += 1) failures.push({ method, error }); },
    /** Drops or restores the connection for everyone, the way a lost network does. */
    setOnline: (next: boolean) => {
      online = next;
      inboxes.forEach((set) => set.forEach((events) => (next ? events.onReady() : events.onDown())));
    },
    /** Lets one account write while the other is offline. */
    whileOffline: async (work: () => Promise<unknown>) => {
      const held = [...inboxes.values()].map((set) => [...set]);
      inboxes.forEach((set) => set.clear());
      online = true;
      await work();
      [...inboxes.values()].forEach((set, index) => held[index].forEach((events) => set.add(events)));
      online = false;
    },
    notify: (who: string, note: Partial<NotificationRecord>) => {
      const list = notes.get(who) ?? [];
      notes.set(who, [...list, { id: `n_${list.length}`, kind: "like", actor: person("profile_bo"), actorCount: 1, targetType: "post", targetId: "post_1", preview: "Night Drive", createdAt: time(), read: false, ...note }]);
      hint(who, (events) => events.onNotification());
    },
    remove: (conversationId: string) => { rooms.delete(conversationId); },
  };
}
