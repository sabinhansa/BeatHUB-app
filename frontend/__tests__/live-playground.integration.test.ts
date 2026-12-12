/**
 * Opt-in integration test for the device entry and live feed (issue 42) against the local
 * multi-user playground (docs/playground.md). Skipped unless both variables are set:
 *
 *   BEATHUB_PLAYGROUND_URL              API origin, for example http://127.0.0.1:54721
 *   BEATHUB_PLAYGROUND_KEY              the publishable key `playground up` printed
 *   BEATHUB_PLAYGROUND_MAILPIT          optional, default http://127.0.0.1:54724 (the host's local Mailpit)
 *
 * It signs in two independent clean sessions as the first two seeded testers (fictional accounts),
 * reads codes from the local Mailpit, and never prints a code or token. Nothing here touches a hosted project.
 */
import { createLivePreview } from "@/src/feed/livePreview";
import { createLiveSandboxRepository } from "@/src/repositories/liveSandboxRepository";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { createLiveClient } from "@/src/services/supabaseClient";
import { createMemorySessionStorage } from "@/src/services/secureSessionStorage";

const URL_ = process.env.BEATHUB_PLAYGROUND_URL ?? "";
const KEY = process.env.BEATHUB_PLAYGROUND_KEY ?? "";
const MAILPIT = process.env.BEATHUB_PLAYGROUND_MAILPIT ?? "http://127.0.0.1:54724";
const enabled = URL_ !== "" && KEY !== "";

const PRODUCER = "paper_kick@example.com";
const ARTIST = "velvet_meter@example.com";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function newestMailId(email: string) {
  const search = await (await fetch(`${MAILPIT}/api/v1/search?${new URLSearchParams({ query: `to:${email}` })}`)).json();
  return search.messages?.[0]?.ID as string | undefined;
}

async function codeFor(email: string, previous?: string): Promise<string> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const id = await newestMailId(email);
    if (id && id !== previous) {
      const detail = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json();
      const token = /<strong>(\d{6})<\/strong>/.exec(detail.HTML)?.[1];
      if (token) return token;
    }
    await sleep(250);
  }
  throw new Error(`no code arrived for ${email}`);
}

function repository() {
  const client = createLiveClient({ url: URL_, publishableKey: KEY }, createMemorySessionStorage());
  return createLiveSandboxRepository({ client, apiUrl: URL_ });
}

async function signIn(repo: ReturnType<typeof repository>, email: string) {
  const previous = await newestMailId(email);
  await repo.auth.requestCode(email);
  const token = await codeFor(email, previous);
  return repo.auth.verifyCode(email, token);
}

const failure = (run: Promise<unknown>) => run.then(() => "ok", (cause) => toRepoError(cause));

(enabled ? describe : describe.skip)("device entry and live feed against the local playground", () => {
  jest.setTimeout(120_000);

  let a: ReturnType<typeof repository>;
  let b: ReturnType<typeof repository>;
  beforeAll(() => {
    a = repository();
    b = repository();
  });

  it("rejects an address that was never invited without sending anything", async () => {
    expect(await failure(repository().auth.requestCode("playground_outside@example.com"))).toMatchObject({ code: "not_invited", retryable: false });
  });

  it("restores nothing for a clean client, then signs two clean sessions in as different testers", async () => {
    expect(await a.getSession()).toEqual({ status: "signed_out" });
    expect(await b.getSession()).toEqual({ status: "signed_out" });
    expect(await signIn(a, PRODUCER)).toMatchObject({ status: "signed_in", profile: { handle: "paper_kick" } });
    expect(await signIn(b, ARTIST)).toMatchObject({ status: "signed_in", profile: { handle: "velvet_meter" } });
    // A restart restores the same session without another code.
    expect(await a.getSession()).toMatchObject({ status: "signed_in", profile: { handle: "paper_kick" } });
  });

  it("both devices see the same seeded beats", async () => {
    const seenA = await a.listPosts("beats", { limit: 50 });
    const seenB = await b.listPosts("beats", { limit: 50 });
    expect(seenA.items.length).toBeGreaterThan(0);
    expect(seenA.items.map((post) => post.id)).toEqual(seenB.items.map((post) => post.id));
  });

  it("likes and saves are per account, idempotent, and carry server counts", async () => {
    const [beat] = (await a.listPosts("beats", { limit: 1 })).items;
    const other = await b.getPost(beat.id);
    const startA = await a.getPost(beat.id);
    try {
      const liked = await a.reactions.likePost(beat.id);
      expect(liked.viewer.liked).toBe(true);
      const again = await a.reactions.likePost(beat.id);
      expect(again.counts.likes).toBe(liked.counts.likes); // a repeat adds nothing
      const seenByB = await b.getPost(beat.id);
      expect(seenByB.viewer.liked).toBe(other.viewer.liked); // B's own flag did not move
      expect(seenByB.counts.likes).toBe(liked.counts.likes); // counts are the shared server total

      const saved = await a.reactions.saveBeat(beat.id);
      expect(saved.viewer.saved).toBe(true);
      expect((await a.reactions.listSavedBeats({ limit: 50 })).items.map((item) => item.id)).toContain(beat.id);
      expect((await b.getPost(beat.id)).viewer.saved).toBe(other.viewer.saved);
    } finally {
      if (!startA.viewer.liked) await a.reactions.unlikePost(beat.id);
      if (!startA.viewer.saved) await a.reactions.unsaveBeat(beat.id);
    }
    const restored = await a.getPost(beat.id);
    expect(restored.viewer).toEqual(startA.viewer);
    expect(restored.counts.likes).toBe(startA.counts.likes);
  });

  it("plays the signed preview, and recovers once from an expired or refused ticket", async () => {
    const [beat] = (await a.listPosts("beats", { limit: 1 })).items;
    const good = await a.auth.mediaRequest(beat.audio);
    expect(good).not.toBeNull();
    const ranged = await fetch(good!.uri, { headers: { ...good!.headers, Range: "bytes=0-0" } });
    expect([200, 206]).toContain(ranged.status);
    expect((await fetch(good!.uri)).ok).toBe(false); // no bearer, no playback

    const started: string[] = [];
    const preview = createLivePreview({
      engine: { start: async ({ uri }) => { started.push(uri); }, stop: () => undefined },
      getPost: (id) => a.getPost(id),
      mediaRequest: (ref) => a.auth.mediaRequest(ref),
    });
    // A ticket whose signature no longer verifies stands in for an expired one.
    const stale = new URL(beat.audio.url!);
    stale.searchParams.set("bh_sig", "0".repeat(64));
    expect((await fetch(stale.toString(), { headers: { ...good!.headers, Range: "bytes=0-0" } })).ok).toBe(false);
    await preview.play({ ...beat, audio: { ...beat.audio, url: stale.toString() } });
    expect(preview.state()).toMatchObject({ status: "playing" });
    expect(started).toHaveLength(1);
    expect(started[0]).not.toBe(stale.toString());
    preview.stop();

    // A ticket past its expiry is refused the same way and renewed the same way.
    const expired = new URL(beat.audio.url!);
    expired.searchParams.set("bh_exp", "1");
    started.length = 0;
    await preview.play({ ...beat, audio: { ...beat.audio, url: expired.toString() } });
    expect(preview.state()).toMatchObject({ status: "playing" });
    expect(started).toHaveLength(1);
    preview.stop();
  });

  it("sign-out ends one device only", async () => {
    await a.auth.signOut();
    expect(await a.getSession()).toEqual({ status: "signed_out" });
    expect(await failure(a.listPosts("for_you"))).toMatchObject({ code: "forbidden" });
    expect((await b.listPosts("for_you")).items.length).toBeGreaterThan(0);
    await b.auth.signOut();
  });
});
