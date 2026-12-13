// Seeded comments for the fixture feed (lane E). Deterministic per post: the same post always gets
// the same people saying the same things, so screenshots and tests stay stable. Times are offsets
// from when the module loads, so the demo always reads "2h", "1d" and so on.
import { FIXTURE_BEATS, FIXTURE_DEMOS } from "@/src/data/sandboxFixtures";
import type { PostComment } from "@/src/types/comments";

interface Commenter {
  id: string;
  name: string;
  handle: string;
}

const PEOPLE: Commenter[] = [
  { id: "c_maya", name: "Maya Torres", handle: "mayasings" },
  { id: "c_jonah", name: "Jonah Reid", handle: "jonahwrites" },
  { id: "c_priya", name: "Priya Shah", handle: "priyavox" },
  { id: "c_tomas", name: "Tomás Ibarra", handle: "tomas.ib" },
  { id: "c_kenji", name: "Kenji Mori", handle: "kenjiloops" },
  { id: "c_amara", name: "Amara Obi", handle: "amaraobi" },
  { id: "c_lena", name: "Lena Fischer", handle: "lenaf" },
  { id: "c_marcus", name: "Marcus Bell", handle: "marcusbars" },
  { id: "c_sofia", name: "Sofia Romano", handle: "sofiaromano" },
  { id: "c_dev", name: "Dev Patel", handle: "devonthekeys" },
  { id: "c_noor", name: "Noor Haddad", handle: "noorhaddad" },
  { id: "c_ellis", name: "Ellis Grant", handle: "ellisg" },
  { id: "c_rosa", name: "Rosa Lindqvist", handle: "rosalind" },
  { id: "c_kwame", name: "Kwame Asante", handle: "kwameflow" },
  { id: "c_hana", name: "Hana Kim", handle: "hanakim.mp3" },
  { id: "c_luca", name: "Luca Moretti", handle: "lucamoretti" },
];

const BEAT_LINES = [
  "“Two minutes of pure pressure.” That is the review. Wrote a verse on it already",
  "The bounce on this is unreal",
  "Already wrote a hook to this in my notes app",
  "That switch at the second half got me",
  "Drums are so clean. What kit is this?",
  "Need this for my EP, sending a DM",
  "Played this five times in a row",
  "The 808 slide is perfect",
  "This would go crazy with a female vocal",
  "Mix is so warm, love the low end",
  "Can I get the stems for this one?",
  "Exactly the mood I was looking for tonight",
  "Writing a verse to this right now",
  "Those chords are beautiful",
  "Underrated producer, this needs more plays",
  "Is the exclusive still available?",
  "Leased it. Track drops next month",
  "Melody is stuck in my head all day",
  "Space in this arrangement is perfect for vocals",
];

const DEMO_LINES = [
  "Your tone fits this beat perfectly",
  "That second line gave me chills",
  "Please finish this one",
  "The harmonies at the end are so good",
  "Flow is crazy on the switch",
  "Need the full version on Spotify",
  "Raw take and it still hits",
  "This hook is going to be everywhere",
  "Love how relaxed this sounds",
  "Run it back, the delivery is perfect",
];

const CREATOR_REPLIES = [
  "Appreciate you, more like this coming soon",
  "Thank you! Stems are in the trackout license",
  "Glad it landed. Tag me when you drop it",
  "That means a lot, thanks for listening",
  "Yes, the exclusive is still open",
];

const ARTIST_REPLIES = [
  "Thank you so much, full version soon",
  "Means a lot, it was one take",
  "Working on it this week",
];

/** Small deterministic hash so every post gets its own stable mix. */
function seedOf(text: string): number {
  let seed = 7;
  for (let index = 0; index < text.length; index += 1) seed = (seed * 31 + text.charCodeAt(index)) % 100003;
  return seed;
}

const MINUTE = 60_000;

function iso(minutesAgo: number, now: number): string {
  return new Date(now - minutesAgo * MINUTE).toISOString();
}

interface SeedPost {
  id: string;
  kind: "beat" | "demo";
  likes: number;
  author: { id: string; handle: string; displayName: string };
}

function commentsForPost(post: SeedPost, now: number): PostComment[] {
  const seed = seedOf(post.id);
  const lines = post.kind === "beat" ? BEAT_LINES : DEMO_LINES;
  // Popular posts get a longer thread; everything has at least a few.
  const count = Math.min(14, 3 + (seed % 7) + Math.floor(post.likes / 300));
  const comments: PostComment[] = [];
  for (let n = 0; n < count; n += 1) {
    const person = PEOPLE[(seed + n * 5) % PEOPLE.length];
    const text = lines[(seed + n * 7) % lines.length];
    const minutesAgo = 12 + ((seed + n * 97) % 4000);
    comments.push({
      id: `cm_${post.id}_${n}`,
      postId: post.id,
      parentId: null,
      authorId: person.id,
      authorName: person.name,
      authorHandle: person.handle,
      text,
      createdAt: iso(minutesAgo, now),
      likes: ((seed + n * 13) % 9) * ((n % 3) + 1) + (n === 0 ? 24 : 0),
    });
  }
  // The creator answers one or two comments on roughly half the posts.
  if (seed % 2 === 0 || post.likes > 300) {
    const replies = post.kind === "beat" ? CREATOR_REPLIES : ARTIST_REPLIES;
    const targets = seed % 3 === 0 ? [0, 2] : [0];
    targets
      .filter((index) => index < comments.length)
      .forEach((index, order) => {
        const parent = comments[index];
        const parentMinutes = (now - Date.parse(parent.createdAt)) / MINUTE;
        comments.push({
          id: `cm_${post.id}_r${index}`,
          postId: post.id,
          parentId: parent.id,
          authorId: post.author.id,
          authorName: post.author.displayName,
          authorHandle: post.author.handle,
          text: replies[(seed + order) % replies.length],
          createdAt: iso(Math.max(2, Math.round(parentMinutes * 0.6)), now),
          likes: (seed + index) % 6,
        });
      });
  }
  return comments;
}

function buildFixtures(now: number): Record<string, PostComment[]> {
  const posts: SeedPost[] = [...FIXTURE_BEATS, ...FIXTURE_DEMOS].map((post) => ({
    id: post.id,
    kind: post.kind,
    likes: post.counts.likes,
    author: post.author,
  }));
  return Object.fromEntries(posts.map((post) => [post.id, commentsForPost(post, now)]));
}

/** Seeded comments by post id. Posts outside the fixture set start empty. */
export const FIXTURE_COMMENTS: Record<string, PostComment[]> = buildFixtures(Date.now());

export function fixtureCommentsFor(postId: string): PostComment[] {
  return FIXTURE_COMMENTS[postId] ?? [];
}
