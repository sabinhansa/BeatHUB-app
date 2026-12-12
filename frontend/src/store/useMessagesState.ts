// Messages slice of DataContext (lane M). DataProvider spreads this into `useData()`, so screens
// read and write chats only through the data boundary. Threads are seeded from fixtures on first
// load and persisted in the mock repository. Sends are optimistic; the other profile "types" and
// replies after 1.5 to 3 s so the demo feels alive.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { attachmentPreview, CHAT_PEOPLE, chatProfile, seedThreads, simulatedReply } from "@/src/data/messageFixtures";
import { mockRepository, MockRepository } from "@/src/repositories/mockRepository";
import { normalizeSearch } from "@/src/repositories/shopRepository";
import type { SessionUser } from "@/src/types";
import type { ChatMessage, ChatProfile, ChatThread, MessagePayload, OfferState, ThreadSummary } from "@/src/types/messages";

/** Longest message the composer accepts. */
export const MESSAGE_MAX_LENGTH = 1000;

/** Simulated reply timing (ms after the send): delivered, typing starts, reply lands. */
export const REPLY_TIMING = { delivered: 400, typing: 700, replyMin: 1500, replyMax: 3000 } as const;

export interface MessagesState {
  messagesReady: boolean;
  /** Everyone you can message (fixture directory), without yourself. */
  chatPeople: ChatProfile[];
  getChatProfile: (id: string) => ChatProfile;
  /** Inbox rows, newest first. Threads with no messages yet stay hidden. `query` filters by name, handle or text. */
  listThreads: (query?: string) => ThreadSummary[];
  getThread: (threadId: string) => ThreadSummary | undefined;
  /** Finds the 1:1 thread with a profile or creates an empty one. Resolves to its id. */
  openThreadWith: (profileId: string) => Promise<string>;
  /** Optimistic: the bubble shows at once as `sending`. Rejects (and marks it failed) when storage fails. */
  sendMessage: (threadId: string, payload: MessagePayload) => Promise<ChatMessage>;
  /** Sends a failed message again. */
  retryMessage: (threadId: string, messageId: string) => Promise<void>;
  markRead: (threadId: string) => void;
  /** Unread messages across threads that are not muted (the tab badge). */
  unreadCount: number;
  respondToOffer: (threadId: string, messageId: string, accept: boolean) => void;
  setThreadMuted: (threadId: string, muted: boolean) => void;
  deleteThread: (threadId: string) => void;
  /** True while the other profile is "typing" a simulated reply. */
  isTyping: (threadId: string) => boolean;
}

// Pure helpers (exported for tests) ----------------------------------------------------------

export function cleanMessageText(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, MESSAGE_MAX_LENGTH);
}

export function unreadIn(thread: ChatThread, viewerId: string): number {
  return thread.messages.filter((m) => m.senderId !== viewerId && (!thread.lastReadAt || m.createdAt > thread.lastReadAt)).length;
}

export function previewOf(message: ChatMessage | null, viewerId: string): string {
  if (!message) return "";
  const body = message.attachment ? attachmentPreview(message.attachment) : (message.text ?? "").replace(/\s+/g, " ");
  return message.senderId === viewerId ? `You: ${body}` : body;
}

export function fallbackProfile(id: string): ChatProfile {
  return chatProfile(id) ?? { id, name: id.replace(/^(profile|producer)_/, "").replace(/^\w/, (c) => c.toUpperCase()), handle: `@${id}`, color: "#2B1F3D" };
}

export function summarize(thread: ChatThread, viewerId: string): ThreadSummary {
  const last = thread.messages[thread.messages.length - 1] ?? null;
  return { thread, peer: fallbackProfile(thread.peerId), last, preview: previewOf(last, viewerId), unread: unreadIn(thread, viewerId) };
}

/** Newest activity first; threads without messages are left out of the inbox. */
export function inboxOf(threads: ChatThread[], viewerId: string, query = ""): ThreadSummary[] {
  const q = normalizeSearch(query);
  return threads
    .filter((t) => t.messages.length > 0)
    .map((t) => summarize(t, viewerId))
    .filter((s) => {
      if (!q) return true;
      const hay = normalizeSearch([s.peer.name, s.peer.handle, ...s.thread.messages.map((m) => m.text ?? (m.attachment ? attachmentPreview(m.attachment) : ""))].join(" "));
      return q.split(" ").every((word) => hay.includes(word));
    })
    .sort((a, b) => ((a.last?.createdAt ?? "") < (b.last?.createdAt ?? "") ? 1 : -1));
}

export function threadIdFor(peerId: string): string {
  return `th_${peerId}`;
}

export function findOrCreate(threads: ChatThread[], peerId: string): { threads: ChatThread[]; thread: ChatThread; created: boolean } {
  const found = threads.find((t) => t.peerId === peerId);
  if (found) return { threads, thread: found, created: false };
  const thread: ChatThread = { id: threadIdFor(peerId), peerId, messages: [], muted: false, lastReadAt: null };
  return { threads: [thread, ...threads], thread, created: true };
}

export function patchThread(threads: ChatThread[], threadId: string, patch: (t: ChatThread) => ChatThread): ChatThread[] {
  return threads.map((t) => (t.id === threadId ? patch(t) : t));
}

export function patchMessage(threads: ChatThread[], threadId: string, messageId: string, patch: (m: ChatMessage) => ChatMessage): ChatThread[] {
  return patchThread(threads, threadId, (t) => ({ ...t, messages: t.messages.map((m) => (m.id === messageId ? patch(m) : m)) }));
}

export function setOfferState(threads: ChatThread[], threadId: string, messageId: string, state: OfferState): ChatThread[] {
  return patchMessage(threads, threadId, messageId, (m) => (m.attachment?.kind === "offer" ? { ...m, attachment: { ...m.attachment, state } } : m));
}

const localId = () => `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

// Hook -----------------------------------------------------------------------------------------

export function useMessagesState(user: SessionUser | null, repository: MockRepository = mockRepository): MessagesState {
  const viewerId = user?.id ?? null;
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [ready, setReady] = useState(false);
  const [typing, setTyping] = useState<ReadonlySet<string>>(() => new Set());
  const threadsRef = useRef(threads);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const later = useCallback((ms: number, run: () => void) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      run();
    }, ms);
    timers.current.add(t);
  }, []);

  useEffect(() => {
    let active = true;
    const pending = timers.current;
    setReady(false);
    setTyping(new Set());
    if (!viewerId) {
      threadsRef.current = [];
      setThreads([]);
      setReady(true);
      return () => { active = false; };
    }
    repository.loadThreads(viewerId, () => seedThreads(viewerId)).then(
      (loaded) => {
        if (!active) return;
        threadsRef.current = loaded;
        setThreads(loaded);
        setReady(true);
      },
      (cause) => {
        console.warn("[messages] Failed to load", cause);
        if (!active) return;
        const seeded = seedThreads(viewerId);
        threadsRef.current = seeded;
        setThreads(seeded);
        setReady(true);
      },
    );
    return () => {
      active = false;
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, [repository, viewerId]);

  /** Applies a change locally and stores it. Resolves once storage confirms. */
  const commit = useCallback((change: (current: ChatThread[]) => ChatThread[]) => {
    const next = change(threadsRef.current);
    threadsRef.current = next;
    setThreads(next);
    if (!viewerId) return Promise.resolve(next);
    return repository.saveThreads(viewerId, next);
  }, [repository, viewerId]);

  const quietly = useCallback((change: (current: ChatThread[]) => ChatThread[]) => {
    commit(change).catch((cause) => console.warn("[messages] Failed to store", cause));
  }, [commit]);

  const setTypingFor = useCallback((threadId: string, on: boolean) => {
    setTyping((current) => {
      if (current.has(threadId) === on) return current;
      const next = new Set(current);
      if (on) next.add(threadId);
      else next.delete(threadId);
      return next;
    });
  }, []);

  /** The other profile reads, types, then answers `sent`. */
  const simulateReply = useCallback((threadId: string, sent: ChatMessage) => {
    const thread = threadsRef.current.find((t) => t.id === threadId);
    if (!thread || !viewerId) return;
    const peerId = thread.peerId;
    later(REPLY_TIMING.delivered, () => quietly((all) => patchMessage(all, threadId, sent.id, (m) => (m.status === "sent" ? { ...m, status: "delivered" } : m))));
    const replyAt = REPLY_TIMING.replyMin + Math.round(Math.random() * (REPLY_TIMING.replyMax - REPLY_TIMING.replyMin));
    later(REPLY_TIMING.typing, () => setTypingFor(threadId, true));
    later(replyAt, () => {
      setTypingFor(threadId, false);
      const reply: ChatMessage = {
        id: localId(),
        threadId,
        senderId: peerId,
        text: simulatedReply(sent, replyAt),
        createdAt: new Date().toISOString(),
        status: "read",
      };
      quietly((all) => {
        // Reading your messages: everything you sent so far turns read; a fair offer is accepted.
        let next = patchThread(all, threadId, (t) => ({
          ...t,
          messages: [...t.messages.map((m) => (m.senderId === viewerId && m.status !== "failed" && m.status !== "sending" ? { ...m, status: "read" as const } : m)), reply],
        }));
        const a = sent.attachment;
        if (a?.kind === "offer" && a.state === "pending" && a.priceCents >= a.listCents * 0.8) next = setOfferState(next, threadId, sent.id, "accepted");
        return next;
      });
    });
  }, [later, quietly, setTypingFor, viewerId]);

  const deliver = useCallback(async (threadId: string, message: ChatMessage) => {
    try {
      await commit((all) => patchMessage(all, threadId, message.id, (m) => ({ ...m, status: "sent" })));
    } catch (cause) {
      threadsRef.current = patchMessage(threadsRef.current, threadId, message.id, (m) => ({ ...m, status: "failed" }));
      setThreads(threadsRef.current);
      throw cause;
    }
    simulateReply(threadId, message);
  }, [commit, simulateReply]);

  const sendMessage = useCallback<MessagesState["sendMessage"]>(async (threadId, payload) => {
    if (!viewerId) throw new Error("Enter the demo to send messages.");
    const text = payload.text ? cleanMessageText(payload.text) : "";
    if (!text && !payload.attachment) throw new Error("Write something first.");
    if (!threadsRef.current.some((t) => t.id === threadId)) throw new Error("This conversation is gone.");
    const message: ChatMessage = {
      id: localId(),
      threadId,
      senderId: viewerId,
      text: text || null,
      attachment: payload.attachment,
      createdAt: new Date().toISOString(),
      status: "sending",
    };
    // Optimistic: in the list now, and sending clears the viewer's own unread marker.
    threadsRef.current = patchThread(threadsRef.current, threadId, (t) => ({ ...t, messages: [...t.messages, message], lastReadAt: message.createdAt }));
    setThreads(threadsRef.current);
    await deliver(threadId, message);
    return { ...message, status: "sent" };
  }, [deliver, viewerId]);

  const retryMessage = useCallback<MessagesState["retryMessage"]>(async (threadId, messageId) => {
    const message = threadsRef.current.find((t) => t.id === threadId)?.messages.find((m) => m.id === messageId);
    if (!message || message.status !== "failed") return;
    threadsRef.current = patchMessage(threadsRef.current, threadId, messageId, (m) => ({ ...m, status: "sending" }));
    setThreads(threadsRef.current);
    await deliver(threadId, message);
  }, [deliver]);

  const openThreadWith = useCallback<MessagesState["openThreadWith"]>(async (profileId) => {
    const { thread, created } = findOrCreate(threadsRef.current, profileId);
    if (created) await commit((all) => findOrCreate(all, profileId).threads);
    return thread.id;
  }, [commit]);

  const markRead = useCallback((threadId: string) => {
    const thread = threadsRef.current.find((t) => t.id === threadId);
    if (!thread || !viewerId || unreadIn(thread, viewerId) === 0) return;
    const latest = thread.messages[thread.messages.length - 1]?.createdAt ?? new Date().toISOString();
    quietly((all) => patchThread(all, threadId, (t) => ({ ...t, lastReadAt: latest })));
  }, [quietly, viewerId]);

  const respondToOffer = useCallback<MessagesState["respondToOffer"]>((threadId, messageId, accept) => {
    const thread = threadsRef.current.find((t) => t.id === threadId);
    const offer = thread?.messages.find((m) => m.id === messageId)?.attachment;
    if (!thread || offer?.kind !== "offer" || offer.state !== "pending") return;
    quietly((all) => setOfferState(all, threadId, messageId, accept ? "accepted" : "declined"));
    later(REPLY_TIMING.typing, () => setTypingFor(threadId, true));
    later(REPLY_TIMING.replyMin, () => {
      setTypingFor(threadId, false);
      const reply: ChatMessage = {
        id: localId(),
        threadId,
        senderId: thread.peerId,
        text: accept ? "Deal. The files unlock as soon as checkout goes through." : "No worries. The offer stays open if you change your mind.",
        createdAt: new Date().toISOString(),
        status: "read",
      };
      quietly((all) => patchThread(all, threadId, (t) => ({ ...t, messages: [...t.messages, reply] })));
    });
  }, [later, quietly, setTypingFor]);

  const setThreadMuted = useCallback((threadId: string, muted: boolean) => {
    quietly((all) => patchThread(all, threadId, (t) => ({ ...t, muted })));
  }, [quietly]);

  const deleteThread = useCallback((threadId: string) => {
    setTypingFor(threadId, false);
    quietly((all) => all.filter((t) => t.id !== threadId));
  }, [quietly, setTypingFor]);

  const chatPeople = useMemo(() => CHAT_PEOPLE.filter((p) => p.id !== viewerId), [viewerId]);
  const listThreads = useCallback((query?: string) => (viewerId ? inboxOf(threads, viewerId, query) : []), [threads, viewerId]);
  const getThread = useCallback((threadId: string) => {
    const thread = threads.find((t) => t.id === threadId);
    return thread && viewerId ? summarize(thread, viewerId) : undefined;
  }, [threads, viewerId]);
  const unreadCount = useMemo(
    () => (viewerId ? threads.reduce((sum, t) => sum + (t.muted ? 0 : unreadIn(t, viewerId)), 0) : 0),
    [threads, viewerId],
  );
  const isTyping = useCallback((threadId: string) => typing.has(threadId), [typing]);

  return useMemo(() => ({
    messagesReady: ready,
    chatPeople,
    getChatProfile: fallbackProfile,
    listThreads,
    getThread,
    openThreadWith,
    sendMessage,
    retryMessage,
    markRead,
    unreadCount,
    respondToOffer,
    setThreadMuted,
    deleteThread,
    isTyping,
  }), [chatPeople, deleteThread, getThread, isTyping, listThreads, markRead, openThreadWith, ready, respondToOffer, retryMessage, sendMessage, setThreadMuted, unreadCount]);
}
