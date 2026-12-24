/**
 * Opt-in integration test for the social half of the live adapter (docs/feed.md) against the local
 * playground (docs/playground.md). Skipped unless BEATHUB_PLAYGROUND_URL and BEATHUB_PLAYGROUND_KEY
 * are set, like `live-playground.integration.test.ts`. It signs in two seeded, fictional testers and
 * leaves nothing behind except listening events and one share.
 */
import { createLiveSandboxRepository } from "@/src/repositories/liveSandboxRepository";
import { ContentRejectedError, toRepoError } from "@/src/repositories/sandboxRepository";
import { createMemorySessionStorage } from "@/src/services/secureSessionStorage";
import { createLiveClient } from "@/src/services/supabaseClient";
import { uuid } from "@/src/utils/uuid";

const URL_ = process.env.BEATHUB_PLAYGROUND_URL ?? "";
const KEY = process.env.BEATHUB_PLAYGROUND_KEY ?? "";
const MAILPIT = process.env.BEATHUB_PLAYGROUND_MAILPIT ?? "http://127.0.0.1:54724";
const enabled = URL_ !== "" && KEY !== "";

const newestMailId = async (email: string) => {
  const found = await (await fetch(`${MAILPIT}/api/v1/search?${new URLSearchParams({ query: `to:${email}` })}`)).json();
  return found.messages?.[0]?.ID as string | undefined;
};

async function signedIn(email: string) {
  const repo = createLiveSandboxRepository({ client: createLiveClient({ url: URL_, publishableKey: KEY }, createMemorySessionStorage()), apiUrl: URL_ });
  const previous = await newestMailId(email);
  await repo.auth.requestCode(email);
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const id = await newestMailId(email);
    if (id && id !== previous) {
      const mail = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json();
      const token = /<strong[^>]*>(\d{6})<\/strong>/.exec(mail.HTML)?.[1];
      if (token) {
        const session = await repo.auth.verifyCode(email, token);
        if (session.status !== "signed_in") throw new Error(`${email} could not sign in`);
        return { repo, social: repo.social, me: session.profile };
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`no code arrived for ${email}`);
}

const failure = (run: Promise<unknown>) => run.then(() => "ok", (cause) => toRepoError(cause).code);

(enabled ? describe : describe.skip)("social half of the live adapter against the local playground", () => {
  jest.setTimeout(60_000);
  let a: Awaited<ReturnType<typeof signedIn>>;
  let b: Awaited<ReturnType<typeof signedIn>>;
  beforeAll(async () => {
    a = await signedIn("paper_kick@example.com");
    b = await signedIn("velvet_meter@example.com");
  });

  it("follows and unfollows, and Following shows only followed creators", async () => {
    expect((await b.social.setFollowing(a.me.id, true)).viewer).toEqual({ following: true, followedBy: false });
    expect(await b.social.listFollowedIds()).toContain(a.me.id);
    expect((await a.social.getPerson(b.me.id)).viewer).toEqual({ following: false, followedBy: true });
    const followed = await b.social.listFollowedIds();
    const page = await b.social.listFeed("following", { limit: 10 });
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((post) => followed.includes(post.author.id))).toBe(true);
    expect((await b.social.setFollowing(a.me.id, false)).viewer.following).toBe(false);
  });

  it("pages Drops without repeating a post", async () => {
    const first = await b.social.listFeed("drops", { limit: 2 });
    expect(first.items).toHaveLength(2);
    const second = await b.social.listFeed("drops", { limit: 2, cursor: first.nextCursor });
    const ids = [...first.items, ...second.items].map((post) => post.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("comments, replies, likes and deletes, and only the right people may delete", async () => {
    const post = (await a.repo.profiles.listProfilePosts(a.me.id, { limit: 1 })).items[0];
    const id = uuid();
    const sent = { id, postId: post.id, text: "Drums hit hard", parentId: null };
    expect(await b.social.addComment(sent)).toMatchObject({ id, text: "Drums hit hard", author: { id: b.me.id }, viewer: { canDelete: true } });
    await b.social.addComment(sent); // a retry stores it once
    const reply = await a.social.addComment({ id: uuid(), postId: post.id, text: "Thank you", parentId: id });
    expect((await a.social.setCommentLiked(id, true)).likes).toBe(1);
    const threads = (await b.social.listComments(post.id)).items.filter((thread) => thread.id === id);
    expect(threads).toHaveLength(1);
    expect(threads[0].replies.map((item) => item.id)).toEqual([reply.id]);
    expect(await failure(b.social.deleteComment(reply.id))).not.toBe("ok");
    await a.social.deleteComment(id); // the post's creator may remove it, replies included
    expect((await b.social.listComments(post.id)).items.some((thread) => thread.id === id)).toBe(false);
    expect((await b.repo.getSession()).status).toBe("signed_in");
  });

  it("takes listening events and shares, and refuses nothing the app sends", async () => {
    const [post] = (await b.social.listFeed("drops", { limit: 1 })).items;
    const event = { id: uuid(), postId: post.id, source: "drops" as const, kind: "play" as const, playedMs: 4200, durationMs: 30_000 };
    await b.social.recordEvents([event, { id: uuid(), postId: post.id, source: "search", kind: "license_open" }]);
    await b.social.recordEvents([event]);
    await b.social.recordShare(post.id, "system");
  });

  it("searches posts and people and has something to browse", async () => {
    const found = await b.social.searchPeople("paper");
    expect(found.map((person) => person.id)).toContain(a.me.id);
    const [post] = (await b.social.listFeed("drops", { limit: 1 })).items;
    expect((await b.social.searchPosts(post.title)).items.map((item) => item.id)).toContain(post.id);
    const browse = await b.social.discover();
    expect(browse.trending.length).toBeGreaterThan(0);
    expect(browse.genres.length).toBeGreaterThan(0);
    expect(browse.people.every((person) => person.id !== b.me.id)).toBe(true);
  });

  it("maps a missing post and an empty comment to errors that keep the session", async () => {
    expect(await failure(b.social.listComments(uuid()))).toBe("not_found");
    const [post] = (await b.social.listFeed("drops", { limit: 1 })).items;
    const refused = await b.social.addComment({ id: uuid(), postId: post.id, text: "   ", parentId: null }).then(() => null, (cause) => cause);
    expect(refused).toBeTruthy();
    expect(refused).not.toBeInstanceOf(ContentRejectedError);
    expect((await b.repo.getSession()).status).toBe("signed_in");
  });
});
