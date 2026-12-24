// Search and discovery over the bundled demo posts, so the search screen works offline. The live
// adapter answers the same `SearchSource` from the server.
import type { Page, PageOptions, Post } from "@/src/contracts/m1";
import type { Person, SearchSource } from "@/src/contracts/social";
import { FIXTURE_PROFILES } from "@/src/data/sandboxFixtures";
import { findProfile } from "@/src/repositories/profileRepository";
import { MAX_PAGE_LIMIT } from "@/src/repositories/sandboxRepository";
import { normalizeSearch } from "@/src/repositories/shopRepository";

type ListPosts = (lane: "for_you", options?: PageOptions) => Promise<Page<Post>>;

const words = (query: string) => normalizeSearch(query).split(" ").filter((word) => word && word !== "bpm");

const textMatches = (text: string, word: string) => {
  const spaced = normalizeSearch(text);
  return spaced.includes(word) || spaced.replace(/ /g, "").includes(word);
};

function postMatches(post: Post, query: string[]): boolean {
  const beat = post.kind === "beat" ? post : null;
  const text = [post.title, post.caption, post.author.displayName, post.author.handle, beat?.genre, beat?.mood, beat?.musicalKey, ...(beat?.tags ?? [])].filter(Boolean).join(" ");
  return query.every((word) => textMatches(text, word) || (!!beat && /^\d{2,3}$/.test(word) && Math.abs(beat.bpm - Number(word)) <= 2));
}

function toPerson(id: string): Person[] {
  const profile = FIXTURE_PROFILES.find((item) => item.id === id);
  const details = findProfile(id);
  if (!profile || !details) return [];
  return [{
    ...profile, bio: details.bio, location: "", links: details.links, createdAt: "",
    counts: { posts: 0, listings: 0, followers: details.followers, following: details.following, plays: details.plays },
    viewer: { following: false, followedBy: false },
  }];
}

export function createFixtureSearch(listPosts: ListPosts): SearchSource {
  const all = async (): Promise<Post[]> => {
    const posts: Post[] = [];
    let cursor: string | null = null;
    do {
      const page: Page<Post> = await listPosts("for_you", { cursor, limit: MAX_PAGE_LIMIT });
      posts.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);
    return posts;
  };
  const popular = (a: Post, b: Post) => b.counts.likes - a.counts.likes;
  return {
    async searchPosts(query, { kind = null } = {}) {
      const wanted = words(query);
      if (!wanted.length) return { items: [], nextCursor: null };
      const items = (await all()).filter((post) => (!kind || post.kind === kind) && postMatches(post, wanted)).sort(popular);
      return { items, nextCursor: null };
    },
    async searchPeople(query, limit = 20) {
      const wanted = words(query);
      if (!wanted.length) return [];
      return FIXTURE_PROFILES
        .filter((profile) => wanted.every((word) => textMatches(`${profile.handle} ${profile.displayName}`, word)))
        .slice(0, limit)
        .flatMap((profile) => toPerson(profile.id));
    },
    async discover() {
      const posts = await all();
      const genres = new Map<string, number>();
      for (const post of posts) if (post.kind === "beat") genres.set(post.genre, (genres.get(post.genre) ?? 0) + 1);
      const authors = [...new Set([...posts].sort(popular).map((post) => post.author.id))];
      return {
        trending: [...posts].sort(popular).slice(0, 10),
        people: authors.flatMap(toPerson).slice(0, 10),
        genres: [...genres].map(([name, count]) => ({ name, posts: count })).sort((a, b) => b.posts - a.posts).slice(0, 12),
      };
    },
  };
}
