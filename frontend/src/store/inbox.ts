import { attachmentPreview, chatProfile } from "@/src/data/messageFixtures";
import { normalizeSearch } from "@/src/repositories/shopRepository";
import { avatarTones } from "@/src/theme/palette";
import type { ChatMessage, ChatProfile, ChatThread, ThreadSummary } from "@/src/types/messages";

export function unreadIn(thread: ChatThread, viewerId: string): number {
  return thread.messages.filter((m) => m.senderId !== viewerId && (!thread.lastReadAt || m.createdAt > thread.lastReadAt)).length;
}

export function previewOf(message: ChatMessage | null, viewerId: string): string {
  if (!message) return "";
  if (message.removed) return "Message removed";
  const body = message.attachment ? attachmentPreview(message.attachment) : (message.text ?? "").replace(/\s+/g, " ");
  return message.senderId === viewerId ? `You: ${body}` : body;
}

export function fallbackProfile(id: string): ChatProfile {
  return chatProfile(id) ?? { id, name: id.replace(/^(profile|producer)_/, "").replace(/^\w/, (c) => c.toUpperCase()), handle: `@${id}`, color: avatarTones[0] };
}

export function summarize(thread: ChatThread, viewerId: string): ThreadSummary {
  const last = thread.messages[thread.messages.length - 1] ?? null;
  return { thread, peer: fallbackProfile(thread.peerId), last, preview: previewOf(last, viewerId), unread: unreadIn(thread, viewerId) };
}

/** True when every word of the search is in the person's name, handle or the messages held here. */
export function matchesThread(summary: ThreadSummary, query: string): boolean {
  const q = normalizeSearch(query);
  if (!q) return true;
  const hay = normalizeSearch([summary.peer.name, summary.peer.handle, ...summary.thread.messages.map((m) => m.text ?? (m.attachment ? attachmentPreview(m.attachment) : ""))].join(" "));
  return q.split(" ").every((word) => hay.includes(word));
}

/** Newest activity first; threads without messages are left out of the inbox. */
export function sortInbox(summaries: ThreadSummary[], query = ""): ThreadSummary[] {
  return summaries
    .filter((s) => s.last !== null && matchesThread(s, query))
    .sort((a, b) => ((a.last?.createdAt ?? "") < (b.last?.createdAt ?? "") ? 1 : -1));
}

export function inboxOf(threads: ChatThread[], viewerId: string, query = ""): ThreadSummary[] {
  return sortInbox(threads.map((t) => summarize(t, viewerId)), query);
}
