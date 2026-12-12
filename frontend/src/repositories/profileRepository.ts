// Public profiles (lane U). Everybody has the same kind of profile, so one lookup serves the feed
// authors, Shop sellers and the older catalogue's producers. Only this module reads the profile
// fixtures; screens reach it through DataContext (`getProfile`, `profilePosts`).
import { FIXTURE_BEATS, FIXTURE_DEMOS, FIXTURE_KAIYO_POSTS, FIXTURE_PROFILES } from "@/src/data/sandboxFixtures";
import { PROFILE_DETAILS } from "@/src/data/profileFixtures";
import { SEED_PROFILES } from "@/src/data/mockData";
import { SHOP_PRODUCERS } from "@/src/data/shopFixtures";
import type { Post } from "@/src/contracts/m1";
import type { Beat, ProfileLinks } from "@/src/types";

/** The storage key every profile is read from now that roles no longer split profiles. */
export const UNIFIED_PROFILE_KEY = "producer" as const;

export interface PublicProfile {
  id: string;
  displayName: string;
  /** Without the leading @. */
  handle: string;
  bio: string;
  followers: number;
  following: number;
  plays: number;
  links: ProfileLinks;
  /** Profile photo, when one was chosen. Absent shows the generated avatar. */
  avatarUri?: string;
}

/** A beat or demo on someone's Posts grid. */
export interface ProfilePost {
  id: string;
  kind: "beat" | "demo";
  title: string;
  /** Artwork seed for FeedArtwork. */
  artId: string;
  createdAt: string;
  plays?: number;
}

const bare = (handle: string) => handle.replace(/^@/, "");

/** Resolves anyone's public profile from the fixtures and the beats already loaded. */
export function findProfile(id: string, beats: readonly Beat[] = []): PublicProfile | null {
  const seed = SEED_PROFILES[`${id}:${UNIFIED_PROFILE_KEY}`];
  const shop = SHOP_PRODUCERS.find((p) => p.id === id);
  const feed = FIXTURE_PROFILES.find((p) => p.id === id);
  const legacy = beats.find((b) => b.producerId === id);
  const details = PROFILE_DETAILS[id];
  const displayName = seed?.displayName ?? shop?.name ?? feed?.displayName ?? legacy?.producerName;
  const handle = seed?.handle ?? details?.handle ?? shop?.handle ?? feed?.handle ?? legacy?.producerHandle;
  if (!displayName || !handle) return null;
  return {
    id,
    displayName,
    handle: bare(handle),
    bio: seed?.bio ?? details?.bio ?? shop?.bio ?? "",
    followers: seed?.followers ?? details?.followers ?? shop?.followers ?? 0,
    following: seed?.following ?? details?.following ?? 0,
    plays: seed?.plays ?? details?.plays ?? 0,
    links: { ...(seed?.links ?? details?.links ?? {}) },
  };
}

const fromPost = (post: Post): ProfilePost => ({
  id: post.id,
  kind: post.kind,
  title: post.title,
  artId: post.id,
  createdAt: post.createdAt,
  plays: post.counts.likes,
});

/**
 * Published beats and demos by one profile, newest first: the fixture feed's posts, any posts the
 * feed has loaded (live), and the older catalogue's beats.
 */
export function postsBy(id: string, beats: readonly Beat[], known: readonly Post[] = [], includeFixtures = true): ProfilePost[] {
  const seen = new Set<string>();
  const out: ProfilePost[] = [];
  const add = (item: ProfilePost) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    out.push(item);
  };
  for (const post of known) if (post.author.id === id) add(fromPost(post));
  if (includeFixtures) for (const post of [...FIXTURE_BEATS, ...FIXTURE_DEMOS, ...FIXTURE_KAIYO_POSTS]) if (post.author.id === id) add(fromPost(post));
  beats
    .filter((beat) => beat.producerId === id && beat.status === "published")
    .forEach((beat, index) => add({
      id: beat.id,
      kind: "beat",
      title: beat.title,
      artId: beat.id,
      // The older catalogue has no dates: space its beats a few days apart in catalogue order.
      createdAt: new Date(Date.UTC(2026, 10, 20) - index * 3 * 86400000).toISOString(),
      plays: beat.previewClicks,
    }));
  return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}
