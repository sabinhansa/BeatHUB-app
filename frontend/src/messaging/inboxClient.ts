// The live inbox without React or anything from the phone, so the desktop app can use it as it is.
// It keeps conversations, messages and notifications in one immutable state. Sends show at once and
// are repeat-safe through a client id. Realtime events only say where to look; every gap after a
// lost connection is filled from the server by message position (`seq`).
import type { Page } from "@/src/contracts/m1";
import type {
  CardInput, ConversationRecord, InboxCounts, MessageRecord, NotificationRecord, OfferAnswer, SandboxMessaging, TypingChannel,
} from "@/src/contracts/messages";

const PAGE = 30;
const LIST_PAGE = 50;
/** The inbox searches on the device, so it holds the most recent conversations only. */
const MAX_LIST_PAGES = 4;
/** A typing hint lasts this long. The sender repeats it more often than that. */
export const TYPING_MS = 5_000;
export const TYPING_EVERY_MS = 2_500;
/** How often to look for news while the live connection is down. */
export const POLL_MS = 20_000;
/** A Realtime server that was asleep reports a topic as joined just before it forwards events, so look again this long after joining. */
export const SETTLE_MS = [3_000, 15_000];

export type LoadStatus = "idle" | "loading" | "ready" | "error";

/** A message on its way, or one that failed and can be sent again. */
export interface PendingMessage {
  clientId: string;
  text: string | null;
  input: CardInput | null;
  /** What the bubble shows until the server's own card arrives. The view layer decides its shape. */
  shown: unknown;
  createdAt: string;
  failed: boolean;
}

export interface Chat {
  record: ConversationRecord;
  /** Oldest first. Holds just the last message until the conversation is opened. */
  messages: MessageRecord[];
  pending: PendingMessage[];
  status: LoadStatus;
  /** There are messages before the first one held here. */
  older: boolean;
  typing: boolean;
}

export interface InboxState {
  status: LoadStatus;
  chats: Readonly<Record<string, Chat>>;
  /** Conversations that can't be opened: deleted accounts and blocks. */
  missing: ReadonlySet<string>;
  counts: InboxCounts;
  notifications: { status: LoadStatus; items: NotificationRecord[]; nextCursor: string | null };
}

export interface InboxClientOptions {
  messaging: SandboxMessaging;
  profileId: string;
  /** Wraps every request: retries, session checks and ending the session on a denial. */
  run: <Value>(task: () => Promise<Value>) => Promise<Value>;
  newId: () => string;
  isMissing: (cause: unknown) => boolean;
  now?: () => Date;
}

export const EMPTY_INBOX: InboxState = {
  status: "idle", chats: {}, missing: new Set(), counts: { messages: 0, notifications: 0 },
  notifications: { status: "idle", items: [], nextCursor: null },
};

/** Adds messages by position. A newer copy replaces an older one, so an answered offer updates in place. */
export function mergeMessages(held: MessageRecord[], incoming: MessageRecord[]): MessageRecord[] {
  if (incoming.length === 0) return held;
  const bySeq = new Map(held.map((message) => [message.seq, message]));
  for (const message of incoming) bySeq.set(message.seq, message);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

export type InboxClient = ReturnType<typeof createInboxClient>;

export function createInboxClient({ messaging, profileId, run, newId, isMissing, now = () => new Date() }: InboxClientOptions) {
  let state: InboxState = EMPTY_INBOX;
  let started = false;
  let stopped = false;
  let connected = false;
  let stopListening: (() => void) | null = null;
  let poll: ReturnType<typeof setInterval> | null = null;
  let settling: ReturnType<typeof setTimeout>[] = [];
  const listeners = new Set<() => void>();
  /** The last position up to which nothing is missing, per opened conversation. */
  const synced = new Map<string, number>();
  const readUpTo = new Map<string, number>();
  const deliveredUpTo = new Map<string, number>();
  const sending = new Map<string, Promise<unknown>>();
  const running = new Map<string, { again: boolean; done: Promise<void> }>();
  const open = new Map<string, { channel: TypingChannel; count: number; saidAt: number }>();
  const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const set = (patch: Partial<InboxState>) => {
    if (stopped) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const patchChat = (id: string, change: (chat: Chat) => Chat) => {
    const chat = state.chats[id];
    if (chat) set({ chats: { ...state.chats, [id]: change(chat) } });
  };

  /** Runs one task per key at a time. Asking again while it runs repeats it once afterwards. */
  const single = (key: string, task: () => Promise<void>): Promise<void> => {
    const current = running.get(key);
    if (current) {
      current.again = true;
      return current.done;
    }
    const entry = { again: false, done: Promise.resolve() };
    entry.done = (async () => {
      let failure: { cause: unknown } | null;
      do {
        entry.again = false;
        failure = await task().then(() => null, (cause: unknown) => ({ cause }));
      } while (entry.again && !stopped);
      running.delete(key);
      if (failure) throw failure.cause;
    })();
    running.set(key, entry);
    return entry.done;
  };
  const quietly = (work: Promise<unknown>) => { work.catch(() => undefined); };

  const forget = (id: string) => {
    const { [id]: _gone, ...chats } = state.chats;
    set({ chats, missing: new Set(state.missing).add(id) });
  };

  const setTyping = (id: string, typing: boolean) => {
    const timer = typingTimers.get(id);
    if (timer) clearTimeout(timer);
    typingTimers.delete(id);
    if (typing) typingTimers.set(id, setTimeout(() => setTyping(id, false), TYPING_MS));
    if (state.chats[id] && state.chats[id].typing !== typing) patchChat(id, (chat) => ({ ...chat, typing }));
  };

  /** Messages the server confirmed. Drops the waiting copy of each one. */
  const keep = (id: string, items: MessageRecord[]) => {
    const newest = state.chats[id]?.messages.at(-1)?.seq ?? 0;
    const stored = new Set(items.map((message) => message.clientId));
    patchChat(id, (chat) => ({ ...chat, messages: mergeMessages(chat.messages, items), pending: chat.pending.filter((message) => !stored.has(message.clientId)) }));
    if (items.some((message) => message.senderId !== profileId && message.seq > newest)) setTyping(id, false);
  };

  /** Puts a conversation row in the state, without undoing a read that is still on its way. */
  const put = (records: ConversationRecord[]) => {
    const chats = { ...state.chats };
    const missing = new Set(state.missing);
    for (const incoming of records) {
      const seen = readUpTo.get(incoming.id) ?? 0;
      const record = seen > incoming.readSeq ? { ...incoming, readSeq: seen, unread: seen >= incoming.lastSeq ? 0 : incoming.unread } : incoming;
      const held = chats[record.id];
      const last = record.lastMessage ? [record.lastMessage] : [];
      chats[record.id] = held
        // An opened conversation gets its messages in order from `fill`, so the row never leaves a gap in it.
        ? { ...held, record, messages: held.status === "idle" ? last : held.messages }
        : { record, messages: last, pending: [], status: "idle", older: false, typing: false };
      missing.delete(record.id);
    }
    set({ chats, missing });
    for (const { id, unread, lastSeq } of records) {
      if (unread === 0 || (deliveredUpTo.get(id) ?? 0) >= lastSeq) continue;
      deliveredUpTo.set(id, lastSeq);
      quietly(run(() => messaging.markConversation(id, lastSeq, false)));
    }
  };

  const refreshRow = (id: string) => single(`row:${id}`, async () => {
    try {
      put([await run(() => messaging.getConversation(id))]);
    } catch (cause) {
      if (isMissing(cause)) forget(id);
      else throw cause;
    }
  });

  const refreshCounts = () => single("counts", async () => { set({ counts: await run(() => messaging.counts()) }); });

  const refreshList = () => single("list", async () => {
    if (state.status !== "ready") set({ status: "loading" });
    const before = new Set(Object.keys(state.chats));
    try {
      const records: ConversationRecord[] = [];
      let cursor: string | null = null;
      let complete = false;
      for (let pages = 0; pages < MAX_LIST_PAGES && !complete; pages += 1) {
        const at: string | null = cursor;
        const page: Page<ConversationRecord> = await run(() => messaging.listConversations({ cursor: at, limit: LIST_PAGE }));
        records.push(...page.items);
        cursor = page.nextCursor;
        complete = cursor === null;
      }
      if (complete) {
        // The whole inbox: anything else was deleted on another phone or hidden by a block. Empty
        // conversations are never listed, and one that arrived meanwhile is not in this answer yet.
        const listed = new Set(records.map((record) => record.id));
        const kept = Object.entries(state.chats).filter(([id, chat]) => listed.has(id) || !before.has(id) || open.has(id) || chat.pending.length > 0 || chat.record.lastSeq === 0);
        set({ chats: Object.fromEntries(kept) });
      }
      put(records);
      set({ status: "ready" });
    } catch (cause) {
      if (state.status !== "ready") set({ status: "error" });
      throw cause;
    }
  });

  /** Fetches everything after the last known position, page by page. */
  const fill = (id: string) => single(`fill:${id}`, async () => {
    for (let more = true; more && !stopped;) {
      const after = synced.get(id);
      if (after === undefined) return;
      const page = await run(() => messaging.listMessages(id, { after, limit: PAGE }));
      keep(id, page.items);
      const reached = page.items.at(-1)?.seq;
      if (reached !== undefined) synced.set(id, Math.max(reached, synced.get(id) ?? 0));
      more = page.more && reached !== undefined;
    }
  });

  const load = (id: string) => single(`load:${id}`, async () => {
    try {
      if (!state.chats[id]) {
        await refreshRow(id);
        if (!state.chats[id]) return;
      }
      if (state.chats[id].status !== "ready") patchChat(id, (chat) => ({ ...chat, status: "loading" }));
      if (synced.has(id)) await fill(id);
      // The newest page is read again even when nothing is missing: offers in it may have been answered.
      const page = await run(() => messaging.listMessages(id, { limit: PAGE }));
      const first = !synced.has(id);
      keep(id, page.items);
      synced.set(id, Math.max(synced.get(id) ?? 0, page.items.at(-1)?.seq ?? 0));
      patchChat(id, (chat) => ({ ...chat, status: "ready", older: first ? page.more : chat.older }));
    } catch (cause) {
      patchChat(id, (chat) => ({ ...chat, status: chat.status === "ready" ? "ready" : "error" }));
      throw cause;
    }
  });

  const refreshNotifications = () => single("notifications", async () => {
    if (state.notifications.status !== "ready") set({ notifications: { ...state.notifications, status: "loading" } });
    try {
      const page = await run(() => messaging.listNotifications({ limit: PAGE }));
      set({ notifications: { status: "ready", items: page.items, nextCursor: page.nextCursor } });
    } catch (cause) {
      if (state.notifications.status !== "ready") set({ notifications: { ...state.notifications, status: "error" } });
      throw cause;
    }
  });

  const sync = async () => {
    await Promise.allSettled([refreshList(), refreshCounts(), ...[...open.keys()].map(load), ...(state.notifications.status === "ready" ? [refreshNotifications()] : [])]);
  };

  const deliver = (id: string, message: PendingMessage): Promise<void> => {
    // One at a time per conversation, so messages arrive in the order they were written.
    const attempt = (sending.get(id) ?? Promise.resolve()).catch(() => undefined).then(async () => {
      try {
        const stored = await run(() => messaging.send({ conversationId: id, clientId: message.clientId, text: message.text, card: message.input }));
        keep(id, [stored]);
        if (synced.get(id) === stored.seq - 1) synced.set(id, stored.seq);
        else if (synced.has(id)) quietly(fill(id));
        patchChat(id, (chat) => (chat.record.lastSeq >= stored.seq ? chat : { ...chat, record: { ...chat.record, lastSeq: stored.seq, readSeq: stored.seq, unread: 0, lastMessage: stored, lastMessageAt: stored.createdAt } }));
      } catch (cause) {
        patchChat(id, (chat) => ({ ...chat, pending: chat.pending.map((item) => (item.clientId === message.clientId ? { ...item, failed: true } : item)) }));
        throw cause;
      }
    });
    sending.set(id, attempt);
    return attempt;
  };

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    start: () => {
      if (started) return;
      started = true;
      stopped = false;
      quietly(sync());
      stopListening = messaging.listen(profileId, {
        onReady: () => {
          const back = !connected;
          connected = true;
          if (!back || stopped) return;
          quietly(sync());
          settling.forEach(clearTimeout);
          settling = SETTLE_MS.map((ms) => setTimeout(() => quietly(sync()), ms));
        },
        onDown: () => { connected = false; },
        onMessage: ({ conversationId }) => {
          quietly(refreshRow(conversationId));
          if (synced.has(conversationId)) quietly(fill(conversationId));
        },
        onOffer: ({ conversationId, seq }) => {
          if (!state.chats[conversationId]?.messages.some((message) => message.seq === seq)) return;
          quietly(run(() => messaging.listMessages(conversationId, { after: seq - 1, limit: 1 })).then(({ items }) => keep(conversationId, items)));
        },
        onReceipt: ({ conversationId }) => {
          if (state.chats[conversationId]) quietly(refreshRow(conversationId));
        },
        onNotification: () => {
          quietly(refreshCounts());
          if (state.notifications.status === "ready") quietly(refreshNotifications());
        },
      });
      poll = setInterval(() => { if (!connected) quietly(sync()); }, POLL_MS);
    },
    stop: () => {
      started = false;
      stopped = true;
      connected = false;
      stopListening?.();
      stopListening = null;
      if (poll) clearInterval(poll);
      settling.forEach(clearTimeout);
      typingTimers.forEach(clearTimeout);
      typingTimers.clear();
      open.forEach(({ channel }) => channel.close());
      open.clear();
    },
    /** Looks for anything missed. Call it when the app comes back to the front. */
    sync,

    /** Opens the conversation with a person, new or not. Resolves to its id. */
    startWith: async (personId: string): Promise<string> => {
      const known = Object.values(state.chats).find((chat) => chat.record.peer.id === personId);
      if (known) return known.record.id;
      const record = await run(() => messaging.openConversation(personId));
      put([record]);
      return record.id;
    },

    /** Keeps a conversation up to date while it is on screen. Returns the way to stop. */
    watch: (id: string) => {
      const held = open.get(id);
      if (held) held.count += 1;
      else open.set(id, { channel: messaging.joinTyping(id, profileId, () => setTyping(id, true)), count: 1, saidAt: 0 });
      quietly(load(id));
      return () => {
        const entry = open.get(id);
        if (!entry || (entry.count -= 1) > 0) return;
        entry.channel.close();
        open.delete(id);
        setTyping(id, false);
      };
    },
    reload: load,
    loadOlder: (id: string) => single(`older:${id}`, async () => {
      const chat = state.chats[id];
      const before = chat?.messages[0]?.seq;
      if (!chat?.older || before === undefined) return;
      const page = await run(() => messaging.listMessages(id, { before, limit: PAGE }));
      keep(id, page.items);
      patchChat(id, (current) => ({ ...current, older: page.more }));
    }),

    /** Shows the message at once. Rejects when it could not be sent; the failed bubble stays. */
    send: async (id: string, text: string | null, input: CardInput | null, shown: unknown): Promise<PendingMessage> => {
      const message: PendingMessage = { clientId: newId(), text, input, shown, createdAt: now().toISOString(), failed: false };
      patchChat(id, (chat) => ({ ...chat, pending: [...chat.pending, message] }));
      await deliver(id, message);
      return message;
    },
    resend: async (id: string, clientId: string): Promise<void> => {
      const message = state.chats[id]?.pending.find((item) => item.clientId === clientId);
      if (!message?.failed) return;
      patchChat(id, (chat) => ({ ...chat, pending: chat.pending.map((item) => (item === message ? { ...item, failed: false } : item)) }));
      await deliver(id, message);
    },
    /** Call on every keystroke: the hint goes out every few seconds at most. */
    sayTyping: (id: string) => {
      const entry = open.get(id);
      const at = now().getTime();
      if (!entry || at - entry.saidAt < TYPING_EVERY_MS) return;
      entry.saidAt = at;
      entry.channel.send();
    },

    markRead: (id: string) => {
      const chat = state.chats[id];
      const upTo = chat?.record.lastSeq ?? 0;
      if (!chat || chat.record.unread === 0 || (readUpTo.get(id) ?? 0) >= upTo) return;
      const before = readUpTo.get(id) ?? 0;
      readUpTo.set(id, upTo);
      deliveredUpTo.set(id, upTo);
      patchChat(id, (current) => ({ ...current, record: { ...current.record, readSeq: upTo, unread: 0 } }));
      quietly(run(() => messaging.markConversation(id, upTo, true)).catch(() => {
        // Unread again, so opening the conversation tries once more.
        readUpTo.set(id, before);
        return refreshRow(id);
      }));
    },
    setMuted: async (id: string, muted: boolean): Promise<void> => {
      patchChat(id, (chat) => ({ ...chat, record: { ...chat.record, muted } }));
      try {
        await run(() => messaging.setMuted(id, muted));
      } catch (cause) {
        patchChat(id, (chat) => ({ ...chat, record: { ...chat.record, muted: !muted } }));
        throw cause;
      }
    },
    /** Empties the conversation for this person. The other one keeps theirs. */
    clear: async (id: string): Promise<void> => {
      const chat = state.chats[id];
      if (!chat) return;
      const { [id]: _gone, ...chats } = state.chats;
      set({ chats });
      synced.delete(id);
      try {
        await run(() => messaging.clearConversation(id));
      } catch (cause) {
        set({ chats: { ...state.chats, [id]: { ...chat, status: "idle" } } });
        throw cause;
      }
    },
    answerOffer: async (id: string, offerId: string, answer: OfferAnswer): Promise<void> => {
      try {
        keep(id, [await run(() => messaging.answerOffer(offerId, answer))]);
      } catch (cause) {
        // Somebody may have answered it first: show what the server has now.
        quietly(load(id));
        throw cause;
      }
    },

    refreshNotifications,
    moreNotifications: () => single("more", async () => {
      const cursor = state.notifications.nextCursor;
      if (!cursor) return;
      const page = await run(() => messaging.listNotifications({ cursor, limit: PAGE }));
      const held = new Set(state.notifications.items.map((item) => item.id));
      set({ notifications: { status: "ready", items: [...state.notifications.items, ...page.items.filter((item) => !held.has(item.id))], nextCursor: page.nextCursor } });
    }),
    /** Everything on screen counts as seen. One that arrives after this stays unread. */
    readNotifications: () => {
      const newest = state.notifications.items[0];
      if (!newest || state.counts.notifications === 0) return;
      set({ counts: { ...state.counts, notifications: 0 } });
      quietly(run(() => messaging.markNotificationsRead(newest.createdAt)).then(refreshCounts, refreshCounts));
    },
  };
}
