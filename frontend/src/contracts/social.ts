// Feed contract: follows, comments, shares, listening signals, search and discovery, as the `*_v1`
// functions in docs/feed.md return them.
import type { Page, PageOptions, Post, Profile } from "@/src/contracts/m1";
import type { ProfileCard } from "@/src/contracts/catalog";

/** How the signed-in user and somebody else follow each other. */
export interface FollowState {
  following: boolean;
  followedBy: boolean;
}

/** A profile card with the caller's follow state. */
export type Person = ProfileCard & { viewer: FollowState };

/** The personal feeds next to the chronological lanes in m1.ts. */
export type FeedName = "drops" | "following";

export interface CommentRecord {
  id: string;
  postId: string;
  /** Threads are one level deep: a reply points at the top-level comment. */
  parentId: string | null;
  author: Pick<Profile, "id" | "handle" | "displayName" | "avatar">;
  text: string;
  createdAt: string;
  /** Everyone's likes, the caller's included. */
  likes: number;
  viewer: { liked: boolean; canDelete: boolean };
}

/** A top-level comment with its replies, oldest first. */
export interface CommentThreadRecord extends CommentRecord {
  replies: CommentRecord[];
}

export interface NewComment {
  /** Made by the app, so sending the same comment again stores it once. */
  id: string;
  postId: string;
  text: string;
  parentId: string | null;
}

export type ShareChannel = "chat" | "system";

export type ListenSource = "drops" | "following" | "search" | "profile" | "detail";

/** One thing somebody did with a post. The server learns the Drops order from these. */
export type FeedEvent = { id: string; postId: string; source: ListenSource } & (
  | { kind: "play"; playedMs: number; durationMs: number | null }
  | { kind: "license_open" }
);

export interface SearchOptions extends PageOptions {
  kind?: Post["kind"] | null;
}

export interface Genre {
  name: string;
  posts: number;
}

/** What the search screen shows before anything is typed. */
export interface Discovery {
  trending: Post[];
  people: Person[];
  genres: Genre[];
}

export interface SearchSource {
  searchPosts(query: string, options?: SearchOptions): Promise<Page<Post>>;
  searchPeople(query: string, limit?: number): Promise<Person[]>;
  discover(): Promise<Discovery>;
}
