// An in-memory stand-in for the live social adapter (docs/feed.md): follows, comments, feeds and
// search over the posts of a `createFakeLive` repository, with recorded calls and injectable failures.
import type { ProfileCard } from "@/src/contracts/catalog";
import type { Post } from "@/src/contracts/m1";
import type { CommentThreadRecord, FeedEvent, NewComment, Person } from "@/src/contracts/social";
import { FIXTURE_PROFILES } from "@/src/data/sandboxFixtures";
import type { SandboxRepository, SandboxSocial } from "@/src/repositories/sandboxRepository";

export interface FakeSocial {
  repository: SandboxRepository;
  calls: { follow: [string, boolean][]; feeds: string[]; comments: NewComment[]; deleted: string[]; shares: [string, string][]; events: FeedEvent[]; searches: string[] };
  /** The next call of a method rejects with this error. */
  failNext: (method: keyof SandboxSocial, error: Error, times?: number) => void;
  threads: Map<string, CommentThreadRecord[]>;
}

export function withFakeSocial(base: SandboxRepository, viewerId: string, seed: { follows?: string[]; comments?: Record<string, CommentThreadRecord[]> } = {}): FakeSocial {
  const follows = new Set(seed.follows);
  const threads = new Map(Object.entries(seed.comments ?? {}));
  const failures = new Map<string, { error: Error; times: number }>();
  const calls: FakeSocial["calls"] = { follow: [], feeds: [], comments: [], deleted: [], shares: [], events: [], searches: [] };
  const check = (method: keyof SandboxSocial) => {
    const entry = failures.get(method);
    if (entry && entry.times > 0) { entry.times -= 1; throw entry.error; }
  };
  const person = (id: string): Person => {
    const profile = FIXTURE_PROFILES.find((item) => item.id === id)!;
    const card: ProfileCard = { ...profile, bio: "", location: "", links: {}, createdAt: "2026-01-01T00:00:00Z", counts: { posts: 1, listings: 0, followers: follows.has(id) ? 1 : 0, following: 0, plays: 0 } };
    return { ...card, viewer: { following: follows.has(id), followedBy: false } };
  };
  // A server never sends bundled demo media, so these posts play through the live preview player.
  const strip = (post: Post): Post => ({ ...post, media: undefined });
  const everything = async () => (await base.listPosts("for_you", { limit: 50 })).items.map(strip);

  const social: SandboxSocial = {
    async listFeed(feed, options) {
      check("listFeed");
      calls.feeds.push(feed);
      if (feed === "drops") {
        const page = await base.listPosts("for_you", options);
        return { ...page, items: page.items.map(strip) };
      }
      return { items: (await everything()).filter((post) => follows.has(post.author.id)), nextCursor: null };
    },
    async getPerson(id) { check("getPerson"); return person(id); },
    async setFollowing(id, following) {
      calls.follow.push([id, following]);
      check("setFollowing");
      if (following) follows.add(id); else follows.delete(id);
      return person(id);
    },
    async listFollowedIds() { check("listFollowedIds"); return [...follows]; },
    async listComments(postId) { check("listComments"); return { items: threads.get(postId) ?? [], nextCursor: null }; },
    async addComment(comment) {
      check("addComment");
      calls.comments.push(comment);
      const author = FIXTURE_PROFILES.find((item) => item.id === viewerId)!;
      const record: CommentThreadRecord = { id: comment.id, postId: comment.postId, parentId: comment.parentId, author, text: comment.text, createdAt: new Date().toISOString(), likes: 0, viewer: { liked: false, canDelete: true }, replies: [] };
      threads.set(comment.postId, [record, ...(threads.get(comment.postId) ?? [])]);
      return record;
    },
    async deleteComment(id) {
      check("deleteComment");
      calls.deleted.push(id);
      for (const [postId, list] of threads) threads.set(postId, list.filter((thread) => thread.id !== id));
    },
    async setCommentLiked(id, liked) {
      check("setCommentLiked");
      const found = [...threads.values()].flat().find((thread) => thread.id === id)!;
      return { ...found, viewer: { ...found.viewer, liked } };
    },
    async recordShare(postId, channel) { check("recordShare"); calls.shares.push([postId, channel]); },
    async recordEvents(events) { check("recordEvents"); calls.events.push(...events); },
    async searchPosts(query) {
      check("searchPosts");
      calls.searches.push(query);
      return { items: (await everything()).filter((post) => post.title.toLowerCase().includes(query.toLowerCase())), nextCursor: null };
    },
    async searchPeople(query) {
      check("searchPeople");
      return FIXTURE_PROFILES.filter((item) => item.displayName.toLowerCase().includes(query.toLowerCase())).map((item) => person(item.id));
    },
    async discover() {
      check("discover");
      return { trending: (await everything()).slice(0, 3), people: [person("profile_eli")], genres: [{ name: "Phonk", posts: 2 }] };
    },
  };
  return {
    repository: { ...base, social },
    calls,
    failNext: (method, error, times = 1) => { failures.set(method, { error, times }); },
    threads,
  };
}
