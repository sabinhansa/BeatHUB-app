// The live adapter's social half (docs/feed.md). The live repository passes in its session-checked
// `read` and its mappers, so sign-in, denial and media rules stay in one place.
import type { ProfileCard } from "@/src/contracts/catalog";
import type { Page, PageOptions, Post } from "@/src/contracts/m1";
import type { CommentRecord, CommentThreadRecord, Person } from "@/src/contracts/social";
import type { SandboxSocial } from "@/src/repositories/sandboxRepository";
import { SandboxRepositoryError } from "@/src/repositories/sandboxRepository";

export interface LiveSocialDeps {
  guard: <Value>(run: () => PromiseLike<Value> | Value) => Promise<Value>;
  read: (fn: string, args: Record<string, unknown>) => Promise<unknown>;
  pageArgs: (options?: PageOptions) => Record<string, unknown>;
  mapPost: (value: unknown) => Post;
  mapPage: (value: unknown) => Page<Post>;
  mapCard: (value: unknown) => ProfileCard;
}

type Json = Record<string, any>;

const malformed = (): never => { throw new SandboxRepositoryError("not_found"); };
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : malformed());

function mapComment(value: unknown): CommentRecord {
  const c = (value ?? {}) as Json;
  const a = (c.author ?? {}) as Json;
  if (typeof c.id !== "string" || typeof c.postId !== "string" || typeof c.text !== "string" || typeof c.createdAt !== "string") return malformed();
  if (typeof a.id !== "string" || typeof a.handle !== "string" || typeof a.displayName !== "string") return malformed();
  return {
    id: c.id,
    postId: c.postId,
    parentId: typeof c.parentId === "string" ? c.parentId : null,
    author: { id: a.id, handle: a.handle, displayName: a.displayName, avatar: null },
    text: c.text,
    createdAt: c.createdAt,
    likes: Number(c.likes ?? 0),
    viewer: { liked: c.viewer?.liked === true, canDelete: c.viewer?.canDelete === true },
  };
}

export function createLiveSocial({ guard, read, pageArgs, mapPost, mapPage, mapCard }: LiveSocialDeps): SandboxSocial {
  const mapPerson = (value: unknown): Person => {
    const viewer = ((value ?? {}) as Json).viewer ?? {};
    return { ...mapCard(value), viewer: { following: viewer.following === true, followedBy: viewer.followedBy === true } };
  };
  const mapThread = (value: unknown): CommentThreadRecord => ({ ...mapComment(value), replies: list((value as Json).replies ?? []).map(mapComment) });

  return {
    listFeed: (feed, options) => guard(async () => mapPage(await read(feed === "drops" ? "list_drops_v1" : "list_following_v1", pageArgs(options)))),
    getPerson: (id) => guard(async () => mapPerson(await read("get_person_v1", { profile_id: id }))),
    setFollowing: (id, following) =>
      guard(async () => mapPerson(await read(following ? "follow_profile_v1" : "unfollow_profile_v1", { profile_id: id }))),
    listFollowedIds: () => guard(async () => list(await read("list_followed_ids_v1", {})).filter((id): id is string => typeof id === "string")),
    listComments: (postId, options) =>
      guard(async () => {
        const page = ((await read("list_comments_v1", { post_id: postId, ...pageArgs(options) })) ?? {}) as Json;
        return { items: list(page.items).map(mapThread), nextCursor: typeof page.nextCursor === "string" ? page.nextCursor : null };
      }),
    addComment: ({ id, postId, text, parentId }) =>
      guard(async () => mapThread(await read("add_comment_v1", { comment_id: id, post_id: postId, body: text, parent_id: parentId }))),
    deleteComment: (id) => guard(async () => { await read("delete_comment_v1", { comment_id: id }); }),
    setCommentLiked: (id, liked) => guard(async () => mapComment(await read("set_comment_like_v1", { comment_id: id, liked }))),
    recordShare: (postId, channel) => guard(async () => { await read("record_share_v1", { post_id: postId, channel }); }),
    recordEvents: (events) => guard(async () => { await read("record_feed_events_v1", { events }); }),
    searchPosts: (query, { kind = null, ...options } = {}) =>
      guard(async () => mapPage(await read("search_posts_v1", { query, post_kind: kind, ...pageArgs(options) }))),
    searchPeople: (query, limit = 20) => guard(async () => list(await read("search_people_v1", { query, page_limit: limit })).map(mapPerson)),
    discover: () =>
      guard(async () => {
        const found = ((await read("discover_v1", {})) ?? {}) as Json;
        return {
          trending: list(found.trending).map(mapPost),
          people: list(found.people).map(mapPerson),
          genres: list(found.genres).map((genre) => ({ name: String((genre as Json).name), posts: Number((genre as Json).posts ?? 0) })),
        };
      }),
  };
}
