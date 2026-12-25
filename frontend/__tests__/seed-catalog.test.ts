// The live demo database is seeded with the same people, posts and listings as the offline demo.
// This test builds that seed from the fixtures and fails when the committed copy has drifted.
// Rewrite it with `UPDATE_SEED=1 yarn jest seed-catalog`.
import { createHash } from "crypto";
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";

import type { Beat, Demo } from "@/src/contracts/m1";
import { FIXTURE_BEATS, FIXTURE_DEMOS, FIXTURE_KAIYO_POSTS, FIXTURE_PROFILES } from "@/src/data/sandboxFixtures";
import { SHOP_LISTINGS, SHOP_PRODUCERS } from "@/src/data/shopFixtures";
import { audioIdFor } from "@/src/data/shopPricing";
import { AUDIO, mediaById } from "@/src/media/catalog";
import { findProfile } from "@/src/repositories/profileRepository";
import { listingOptions } from "@/src/repositories/listingMapping";

const SEED = join(__dirname, "../../apps/web-dashboard/supabase/seed/catalog.json");

/** Stable ids, so seeding twice or on two machines gives the same rows. */
function uuid(kind: "profile" | "post" | "listing", id: string): string {
  const hex = createHash("sha1").update(`beathub-seed:${kind}:${id}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const AUDIO_FILES: Record<string, string> = {
  [AUDIO.george.id]: "george.mp3",
  [AUDIO.darkForest.id]: "dark-forest.mp3",
  [AUDIO.contagious.id]: "contagious.mp3",
  [AUDIO.veryMuchBass.id]: "very-much-bass.mp3",
  [AUDIO.stepTeam141.id]: "step-team-141.mp3",
  [AUDIO.doamnaDiriginta.id]: "doamna-diriginta.mp3",
  [AUDIO.swagItOut.id]: "swag-it-out.mp3",
};

const POSTS: (Beat | Demo)[] = [...FIXTURE_BEATS, ...FIXTURE_DEMOS, ...FIXTURE_KAIYO_POSTS];

/** The sound behind a post: its own audio, or for a video post the beat it promotes. */
function postAudio(post: Beat | Demo): string {
  if (post.media?.kind === "audio") return post.media.assetId;
  const product = SHOP_LISTINGS.find((listing) => listing.id === post.productId);
  return product?.audioId ?? audioIdFor(post.id);
}

function buildSeed() {
  const people = [...new Set([...FIXTURE_PROFILES.map((p) => p.id), ...SHOP_PRODUCERS.map((p) => p.id)])];
  return {
    profiles: people.map((id) => {
      const profile = findProfile(id)!;
      return {
        id: uuid("profile", id),
        handle: profile.handle,
        displayName: profile.displayName,
        role: FIXTURE_PROFILES.find((p) => p.id === id)?.role ?? "producer",
        bio: profile.bio,
        location: SHOP_PRODUCERS.find((p) => p.id === id)?.location ?? "",
        links: profile.links,
      };
    }),
    listings: SHOP_LISTINGS.map((listing) => {
      const post = FIXTURE_BEATS.find((beat) => beat.id === listing.id)
        ?? FIXTURE_KAIYO_POSTS.find((beat) => listing.type === "beat" && beat.productId === listing.id);
      return {
        id: uuid("listing", listing.id),
        sellerId: uuid("profile", listing.producerId),
        type: listing.type,
        title: listing.title,
        description: listing.description,
        genre: listing.genre,
        moods: listing.moods,
        tags: listing.tags,
        contents: listing.contents ?? [],
        bpm: listing.bpm,
        musicalKey: listing.musicalKey,
        artwork: listing.artwork,
        audioFile: listing.audioId ? AUDIO_FILES[listing.audioId] : null,
        previewStartSec: listing.previewStartSec ?? 0,
        previewLengthSec: listing.previewLengthSec ?? 30,
        postId: post ? uuid("post", post.id) : null,
        freeDownload: listing.freeDownload,
        offersEnabled: listing.offersEnabled,
        bulkDeal: listing.bulkDeal,
        createdAt: listing.createdAt,
        options: listingOptions(listing),
      };
    }),
    posts: POSTS.map((post) => ({
      id: uuid("post", post.id),
      kind: post.kind,
      authorId: uuid("profile", post.author.id),
      title: post.title,
      caption: post.caption,
      createdAt: post.createdAt,
      audioFile: AUDIO_FILES[postAudio(post)],
      /** The bundled clip this post shows. Seeded once posts can carry video. */
      videoFile: post.media?.kind === "video" ? mediaById(post.media.assetId)!.id : null,
      listingId: post.productId ? uuid("listing", post.productId) : null,
      ...(post.kind === "beat"
        ? { bpm: post.bpm, musicalKey: post.musicalKey, genre: post.genre, mood: post.mood, tags: post.tags, beatId: null }
        : { bpm: null, musicalKey: null, genre: null, mood: null, tags: null, beatId: uuid("post", post.beatId!) }),
    })),
  };
}

describe("database seed", () => {
  const seed = buildSeed();

  it("matches the offline demo", () => {
    const text = `${JSON.stringify(seed, null, 1)}\n`;
    if (process.env.UPDATE_SEED) writeFileSync(SEED, text);
    expect(JSON.parse(readFileSync(SEED, "utf8"))).toEqual(JSON.parse(text));
  });

  it("only points at rows it contains", () => {
    const ids = (rows: { id: string }[]) => new Set(rows.map((row) => row.id));
    const [profiles, listings, posts] = [ids(seed.profiles), ids(seed.listings), ids(seed.posts)];
    expect(profiles.size + listings.size + posts.size).toBe(seed.profiles.length + seed.listings.length + seed.posts.length);
    for (const listing of seed.listings) {
      expect(profiles).toContain(listing.sellerId);
      if (listing.postId) expect(posts).toContain(listing.postId);
      expect(listing.type === "service").toBe(listing.audioFile === null);
      expect(listing.options.length).toBeGreaterThan(0);
    }
    for (const post of seed.posts) {
      expect(profiles).toContain(post.authorId);
      expect(post.audioFile).toBeTruthy();
      if (post.listingId) expect(listings).toContain(post.listingId);
      if (post.beatId) expect(posts).toContain(post.beatId);
    }
  });
});
