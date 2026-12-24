// Sample notifications for the fixture demo. Everyone and everything in them exists in the other
// fixtures, so each row opens something real.
import { chatProfile } from "@/src/data/messageFixtures";
import { FIXTURE_DEMOS, FIXTURE_KAIYO_POSTS } from "@/src/data/sandboxFixtures";
import type { AppNotification } from "@/src/types/messages";

export function seedNotifications(now: number = Date.now()): AppNotification[] {
  const [post, second = post] = FIXTURE_KAIYO_POSTS;
  const demo = FIXTURE_DEMOS[0];
  const seeds: [minutesAgo: number, read: boolean, kind: string, actorId: string, actorCount: number, targetType: string, targetId: string, preview: string | null][] = [
    [6, false, "offer_received", "profile_eli", 1, "conversation", "th_profile_eli", null],
    [48, false, "like", "profile_ada", 14, "post", post.id, post.title],
    [190, true, "comment", "profile_cy", 1, "post", post.id, "That switch-up at the end is wild"],
    [1500, true, "demo", demo.author.id, 1, "post", demo.id, demo.title],
    [2900, true, "follow", "profile_bo", 3, "profile", "profile_bo", null],
    [4400, true, "like", "profile_dee", 9, "post", second.id, second.title],
  ];
  return seeds.map(([minutesAgo, read, kind, actorId, actorCount, targetType, targetId, preview], index) => ({
    id: `note_${index}`, kind, actor: chatProfile(actorId) ?? null, actorCount, targetType, targetId, preview, read,
    createdAt: new Date(now - minutesAgo * 60_000).toISOString(),
  }));
}
