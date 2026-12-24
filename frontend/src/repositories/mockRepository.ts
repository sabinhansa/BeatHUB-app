import { coverColors } from "@/src/theme/palette";
import { MOCK_BEATS } from "@/src/data/mockBeats";
import { EMPTY_PROFILE, MOCK_RESPONSES, MOCK_SUBMISSIONS, PRODUCER_PROFILE, SEED_DRAFTS, SEED_PROFILES } from "@/src/data/mockData";
import { storage } from "@/src/utils/storage";
import {
  AnalyticsEvent,
  ArtistResponse,
  Beat,
  BeatDraftInput,
  Demo,
  FeedbackEntry,
  FeedItem,
  FeedLane,
  ProfileDetails,
  ProfileEdit,
  ProfileLinks,
  Role,
  SessionUser,
  Submission,
} from "@/src/types";
import type { PostComment } from "@/src/types/comments";
import type { ChatThread } from "@/src/types/messages";

interface StorageLike {
  getItem<Value>(key: string, fallback: Value): Promise<Value>;
  setItem<Value>(key: string, value: Value): Promise<boolean>;
  removeItem(key: string): Promise<boolean>;
}

export interface RepositorySnapshot {
  beats: Beat[];
  savedBeatIds: string[];
  demos: Demo[];
  responses: ArtistResponse[];
  submissions: Submission[];
}

const GLOBAL_KEYS = {
  beats: "bh.v2.beats",
  submissions: "bh.v2.submissions",
  feedback: "bh.v2.feedback",
  analytics: "bh.v2.analytics",
  comments: "bh.v2.comments",
};

const userKeys = (userId: string) => ({
  saved: `bh.v2.users.${userId}.savedBeatIds`,
  demos: `bh.v2.users.${userId}.demos`,
  migrated: `bh.v2.users.${userId}.migrated`,
  likedComments: `bh.v2.users.${userId}.likedCommentIds`,
  messages: `bh.v2.users.${userId}.messages`,
});

const profileKey = (userId: string, role: Role) => `bh.v2.users.${userId}.profile.${role}`;

function parseLegacy<Value>(value: unknown, fallback: Value): Value {
  if (typeof value !== "string") return (value as Value) ?? fallback;
  try {
    return JSON.parse(value) as Value;
  } catch {
    return fallback;
  }
}

function createLocalId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function producerIdentity(user: SessionUser): { name: string; handle: string } {
  if (user.id === "producer_kaiyo") return { name: PRODUCER_PROFILE.name, handle: PRODUCER_PROFILE.handle };
  return { name: user.name, handle: user.handle };
}

export function composeFeed(beats: Beat[], responses: ArtistResponse[], lane: FeedLane): FeedItem[] {
  const beatItems: FeedItem[] = beats.filter((beat) => beat.status === "published").map((beat) => ({ type: "beat", beat }));
  const demoItems: FeedItem[] = responses.flatMap((response) => {
    const beat = beats.find((candidate) => candidate.id === response.beatId && candidate.status === "published");
    return beat ? [{ type: "demo" as const, response, beat }] : [];
  });
  if (lane === "beats") return beatItems;
  if (lane === "demos") return demoItems;

  const mixed: FeedItem[] = [];
  let demoIndex = 0;
  beatItems.forEach((item, index) => {
    mixed.push(item);
    if ((index + 1) % 3 === 0 && demoIndex < demoItems.length) mixed.push(demoItems[demoIndex++]);
  });
  return mixed;
}

export class MockRepository {
  constructor(private readonly store: StorageLike = storage) {}

  private async migrateUser(userId: string): Promise<void> {
    const keys = userKeys(userId);
    if (await this.store.getItem(keys.migrated, false)) return;

    const existingSaved = await this.store.getItem<string[] | null>(keys.saved, null);
    const existingDemos = await this.store.getItem<Demo[] | null>(keys.demos, null);
    if (existingSaved === null) {
      const legacy = await this.store.getItem<unknown>("bh.savedBeatIds", null);
      await this.store.setItem(keys.saved, parseLegacy<string[]>(legacy, []));
    }
    if (existingDemos === null) {
      const legacy = await this.store.getItem<unknown>("bh.drafts", null);
      const fallback = userId === "producer_kaiyo" ? SEED_DRAFTS : [];
      await this.store.setItem(keys.demos, parseLegacy<Demo[]>(legacy, fallback));
    }
    await Promise.all([
      this.store.removeItem("bh.savedBeatIds"),
      this.store.removeItem("bh.drafts"),
    ]);
    await this.store.setItem(keys.migrated, true);
  }

  async load(userId: string): Promise<RepositorySnapshot> {
    await this.migrateUser(userId);
    const keys = userKeys(userId);
    const [beats, savedBeatIds, demos, submissions] = await Promise.all([
      this.store.getItem<Beat[]>(GLOBAL_KEYS.beats, MOCK_BEATS),
      this.store.getItem<string[]>(keys.saved, []),
      this.store.getItem<Demo[]>(keys.demos, userId === "producer_kaiyo" ? SEED_DRAFTS : []),
      this.store.getItem<Submission[]>(GLOBAL_KEYS.submissions, MOCK_SUBMISSIONS),
    ]);
    return { beats, savedBeatIds, demos, responses: MOCK_RESPONSES, submissions };
  }

  async setSaved(userId: string, beatId: string, saved: boolean): Promise<string[]> {
    const keys = userKeys(userId);
    const current = await this.store.getItem<string[]>(keys.saved, []);
    const next = saved ? Array.from(new Set([...current, beatId])) : current.filter((id) => id !== beatId);
    await this.store.setItem(keys.saved, next);
    return next;
  }

  async saveDemo(userId: string, demo: Demo): Promise<Demo[]> {
    const keys = userKeys(userId);
    const current = await this.store.getItem<Demo[]>(keys.demos, []);
    const next = [demo, ...current.filter((item) => item.id !== demo.id)];
    await this.store.setItem(keys.demos, next);
    return next;
  }

  async upsertBeat(user: SessionUser, input: BeatDraftInput, submitForReview: boolean, existing?: Beat): Promise<Beat> {
    const identity = producerIdentity(user);
    const beats = await this.store.getItem<Beat[]>(GLOBAL_KEYS.beats, MOCK_BEATS);
    const beat: Beat = {
      id: existing?.id ?? createLocalId("beat"),
      producerId: user.id,
      producerName: existing?.producerName ?? identity.name,
      producerHandle: existing?.producerHandle ?? identity.handle,
      title: input.title.trim() || "Untitled beat",
      bpm: Number(input.bpm) || 0,
      key: input.key.trim(),
      genre: input.genre || "Unspecified",
      mood: input.mood.trim() || "Unspecified",
      tags: input.tags.split(/[\s,]+/).filter(Boolean).map((tag) => tag.startsWith("#") ? tag : `#${tag}`),
      gradient: existing?.gradient ?? [...coverColors[0]],
      previewDuration: existing?.previewDuration ?? 30,
      price: Number(input.price) || 0,
      licenseType: input.licenseType,
      saves: existing?.saves ?? 0,
      demos: existing?.demos ?? 0,
      description: input.description.trim(),
      status: submitForReview ? "pending" : "draft",
      previewClicks: existing?.previewClicks ?? 0,
      coverUrl: input.coverAdded ? (input.coverUrl ?? existing?.coverUrl ?? "mock://cover") : undefined,
      previewUrl: input.audioAdded ? (input.previewUrl ?? existing?.previewUrl ?? "mock://preview") : undefined,
    };
    await this.store.setItem(GLOBAL_KEYS.beats, [beat, ...beats.filter((item) => item.id !== beat.id)]);

    if (submitForReview) {
      const submissions = await this.store.getItem<Submission[]>(GLOBAL_KEYS.submissions, MOCK_SUBMISSIONS);
      const submission: Submission = {
        id: submissions.find((item) => item.beatId === beat.id)?.id ?? createLocalId("submission"),
        beatId: beat.id,
        title: beat.title,
        producer: beat.producerHandle,
        genre: beat.genre,
        bpm: beat.bpm,
        key: beat.key,
        status: "pending",
      };
      await this.store.setItem(GLOBAL_KEYS.submissions, [submission, ...submissions.filter((item) => item.beatId !== beat.id)]);
    }
    return beat;
  }

  async reviewSubmission(id: string, status: Submission["status"]): Promise<void> {
    const submissions = await this.store.getItem<Submission[]>(GLOBAL_KEYS.submissions, MOCK_SUBMISSIONS);
    const target = submissions.find((item) => item.id === id);
    await this.store.setItem(GLOBAL_KEYS.submissions, submissions.map((item) => item.id === id ? { ...item, status } : item));
    if (target?.beatId) {
      const beats = await this.store.getItem<Beat[]>(GLOBAL_KEYS.beats, MOCK_BEATS);
      await this.store.setItem(GLOBAL_KEYS.beats, beats.map((beat) => beat.id === target.beatId ? { ...beat, status: status === "approved" ? "published" : status === "rejected" ? "draft" : "pending" } : beat));
    }
  }

  /** Profile details for one user and role: the stored copy, else the seeded persona, else empty. */
  async loadProfile(userId: string, role: Role): Promise<ProfileDetails> {
    const seed = SEED_PROFILES[`${userId}:${role}`] ?? EMPTY_PROFILE;
    const stored = await this.store.getItem<ProfileDetails | null>(profileKey(userId, role), null);
    return stored ? { ...seed, ...stored, links: { ...(stored.links ?? seed.links ?? {}) } } : { ...seed, links: { ...(seed.links ?? {}) } };
  }

  /** Replaces the music links on a profile. Empty fields are dropped. */
  async setProfileLinks(userId: string, role: Role, links: ProfileLinks): Promise<ProfileDetails> {
    const current = await this.loadProfile(userId, role);
    const clean = Object.fromEntries(Object.entries(links).filter(([, value]) => typeof value === "string" && value.trim())) as ProfileLinks;
    const next: ProfileDetails = { ...current, links: clean };
    await this.store.setItem(profileKey(userId, role), next);
    return next;
  }

  /**
   * Stores name, handle, bio and photo on a profile. Rejects when storage fails. With
   * `localIdentity: false` (a live session, where the server owns name and handle) the stored copy
   * drops any name and handle override, so the session's values show.
   */
  async setProfileDetails(userId: string, role: Role, edit: ProfileEdit, { localIdentity = true }: { localIdentity?: boolean } = {}): Promise<ProfileDetails> {
    const current = await this.loadProfile(userId, role);
    const next: ProfileDetails = { ...current, bio: edit.bio.trim() };
    if (localIdentity) {
      next.displayName = edit.displayName.trim();
      next.handle = edit.handle.trim().replace(/^@/, "");
    } else {
      delete next.displayName;
      delete next.handle;
    }
    if (edit.avatarUri) next.avatarUri = edit.avatarUri;
    else delete next.avatarUri;
    if (!(await this.store.setItem(profileKey(userId, role), next))) throw new Error("Couldn't store the profile.");
    return next;
  }

  async submitFeedback(userId: string, entry: FeedbackEntry): Promise<void> {
    const feedback = await this.store.getItem<(FeedbackEntry & { id: string; userId: string; createdAt: string })[]>(GLOBAL_KEYS.feedback, []);
    await this.store.setItem(GLOBAL_KEYS.feedback, [{ ...entry, id: createLocalId("feedback"), userId, createdAt: new Date().toISOString() }, ...feedback]);
  }

  async track(userId: string, event: AnalyticsEvent, props: Record<string, unknown>): Promise<void> {
    const analytics = await this.store.getItem<{ id: string; userId: string; event: AnalyticsEvent; props: Record<string, unknown>; createdAt: string }[]>(GLOBAL_KEYS.analytics, []);
    await this.store.setItem(GLOBAL_KEYS.analytics, [{ id: createLocalId("event"), userId, event, props, createdAt: new Date().toISOString() }, ...analytics].slice(0, 500));
  }

  // Comments (lane E) ------------------------------------------------------------------------
  /** Comments added on this device plus the viewer's liked comment ids. */
  async loadComments(userId: string | null): Promise<CommentsSnapshot> {
    const [added, likedIds] = await Promise.all([
      this.store.getItem<PostComment[]>(GLOBAL_KEYS.comments, []),
      this.store.getItem<string[]>(commentLikesKey(userId), []),
    ]);
    return { added, likedIds };
  }

  /** Stores a comment under the caller's id, so an optimistic row keeps its key. Rejects when storage fails. */
  async addComment(comment: PostComment): Promise<PostComment[]> {
    const text = comment.text.trim();
    if (!text) throw new Error("Comment is empty.");
    const current = await this.store.getItem<PostComment[]>(GLOBAL_KEYS.comments, []);
    const next = [{ ...comment, text }, ...current.filter((item) => item.id !== comment.id)].slice(0, 500);
    if (!(await this.store.setItem(GLOBAL_KEYS.comments, next))) throw new Error("Couldn't store the comment.");
    return next;
  }

  /** Removes a comment added on this device, with its replies. Rejects when storage fails. */
  async deleteComment(commentId: string): Promise<PostComment[]> {
    const current = await this.store.getItem<PostComment[]>(GLOBAL_KEYS.comments, []);
    const next = current.filter((item) => item.id !== commentId && item.parentId !== commentId);
    if (!(await this.store.setItem(GLOBAL_KEYS.comments, next))) throw new Error("Couldn't delete the comment.");
    return next;
  }

  async setCommentLiked(userId: string | null, commentId: string, liked: boolean): Promise<string[]> {
    const key = commentLikesKey(userId);
    const current = await this.store.getItem<string[]>(key, []);
    const next = liked ? Array.from(new Set([...current, commentId])) : current.filter((id) => id !== commentId);
    await this.store.setItem(key, next);
    return next;
  }

  // Messages (lane M) ------------------------------------------------------------------------
  /** The viewer's threads, or `seed()` on first load (stored so later loads keep the same ids). */
  async loadThreads(userId: string, seed: () => ChatThread[]): Promise<ChatThread[]> {
    const stored = await this.store.getItem<ChatThread[] | null>(userKeys(userId).messages, null);
    if (stored) return stored;
    const seeded = seed();
    await this.store.setItem(userKeys(userId).messages, seeded);
    return seeded;
  }

  /** Replaces the viewer's threads. Rejects when storage fails so an optimistic send can roll back. */
  async saveThreads(userId: string, threads: ChatThread[]): Promise<ChatThread[]> {
    if (!(await this.store.setItem(userKeys(userId).messages, threads))) throw new Error("Couldn't store your messages.");
    return threads;
  }

  // Accounts ---------------------------------------------------------------------------------
  /** Removes everything this device stored for a deleted account. */
  async forgetUser(userId: string): Promise<void> {
    for (const key of [...Object.values(userKeys(userId)), profileKey(userId, "artist"), profileKey(userId, "producer")]) {
      await this.store.removeItem(key);
    }
    const drop = async <Item,>(key: string, mine: (item: Item) => boolean) => {
      const items = await this.store.getItem<Item[] | null>(key, null);
      if (items?.some(mine)) await this.store.setItem(key, items.filter((item) => !mine(item)));
    };
    await drop<Beat>(GLOBAL_KEYS.beats, (beat) => beat.producerId === userId);
    await drop<{ userId: string }>(GLOBAL_KEYS.feedback, (entry) => entry.userId === userId);
    await drop<{ userId: string }>(GLOBAL_KEYS.analytics, (entry) => entry.userId === userId);
    await drop<PostComment>(GLOBAL_KEYS.comments, (comment) => comment.authorId === userId);
  }
}

export interface CommentsSnapshot {
  /** Comments people added on this device, newest first. Seeded comments live in commentFixtures. */
  added: PostComment[];
  likedIds: string[];
}

const commentLikesKey = (userId: string | null) => userKeys(userId ?? "guest").likedComments;

export const mockRepository = new MockRepository();
