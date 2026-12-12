/**
 * Opt-in integration test for the live adapter against the disposable local Supabase stack
 * (project `beathub-m1-local`) seeded by `apps/web-dashboard/scripts/seed-sandbox-media.mjs`.
 * Skipped unless BEATHUB_LIVE_INTEGRATION=1. See "Local live check" in docs/frontend-architecture.md.
 *
 * Needs: the stack running and seeded, Docker on PATH (to age OTP resend limits and revoke an invite),
 * Mailpit on 54624 (to read codes) and BEATHUB_LOCAL_PUBLISHABLE_KEY set. Uses fictional accounts only.
 */
import { execFileSync } from "node:child_process";

import { createLiveSandboxRepository } from "@/src/repositories/liveSandboxRepository";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { createLiveClient } from "@/src/services/supabaseClient";
import { createMemorySessionStorage } from "@/src/services/secureSessionStorage";

const enabled = process.env.BEATHUB_LIVE_INTEGRATION === "1";
const URL_ = "http://127.0.0.1:54621";
const MAILPIT = "http://127.0.0.1:54624";
const KEY = process.env.BEATHUB_LOCAL_PUBLISHABLE_KEY ?? "";
const PRODUCER = "paper_kick@example.com";
const ARTIST = "velvet_meter@example.com";
const SEED_BEAT = "18000000-0000-4000-8000-000000000101";
const SEED_DEMO = "18000000-0000-4000-8000-000000000102";
const SEED_OLDER = "18000000-0000-4000-8000-000000000103";

const sql = (input: string) =>
  execFileSync("docker", ["exec", "-i", "supabase_db_beathub-m1-local", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-Atq"], { input, encoding: "utf8" });

async function latestCode(email: string, previous?: string) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const search = await (await fetch(`${MAILPIT}/api/v1/search?${new URLSearchParams({ query: `to:${email}` })}`)).json();
    const id = search.messages?.[0]?.ID as string | undefined;
    if (id && id !== previous) {
      const detail = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json();
      const token = /<strong>(\d{6})<\/strong>/.exec(detail.HTML)?.[1];
      if (token) return { id, token };
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`no code for ${email}`);
}

async function newestMailId(email: string) {
  const search = await (await fetch(`${MAILPIT}/api/v1/search?${new URLSearchParams({ query: `to:${email}` })}`)).json();
  return search.messages?.[0]?.ID as string | undefined;
}

function repository() {
  const client = createLiveClient({ url: URL_, publishableKey: KEY }, createMemorySessionStorage());
  return createLiveSandboxRepository({ client, apiUrl: URL_ });
}

async function signIn(repo: ReturnType<typeof repository>, email: string) {
  const previous = await newestMailId(email);
  sql(`update auth.users set recovery_sent_at = now() - interval '61 seconds' where email = '${email}';`);
  await repo.auth.requestCode(email);
  const { token } = await latestCode(email, previous);
  return repo.auth.verifyCode(email, token);
}

const failure = (run: Promise<unknown>) => run.then(() => "ok", (cause) => toRepoError(cause));

(enabled ? describe : describe.skip)("live sandbox adapter against the local stack", () => {
  jest.setTimeout(60_000);

  it("keeps a signed-out client away from the feed", async () => {
    const repo = repository();
    expect(await repo.getSession()).toEqual({ status: "signed_out" });
    expect(await failure(repo.listPosts("for_you"))).toEqual({ code: "forbidden", retryable: false });
  });

  it("rejects an address that is not on the allowlist", async () => {
    const repo = repository();
    expect(await failure(repo.auth.requestCode("stranger@example.com"))).toMatchObject({ code: "not_invited", retryable: false });
  });

  it("rejects a wrong code", async () => {
    const repo = repository();
    sql(`update auth.users set recovery_sent_at = now() - interval '61 seconds' where email = '${PRODUCER}';`);
    await repo.auth.requestCode(PRODUCER);
    expect(await failure(repo.auth.verifyCode(PRODUCER, "000000"))).toEqual({ code: "code_expired", retryable: false });
  });

  it("signs in, reads every lane with paging, plays media and signs out", async () => {
    const repo = repository();
    const session = await signIn(repo, PRODUCER);
    expect(session).toMatchObject({ status: "signed_in", profile: { handle: "paper_kick", role: "producer" } });

    const all = await repo.listPosts("for_you");
    expect(all.nextCursor).toBeNull();
    expect(all.items).toHaveLength(3);
    expect(all.items.map((post) => post.createdAt)).toEqual([...all.items.map((post) => post.createdAt)].sort().reverse());

    const first = await repo.listPosts("for_you", { limit: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    const second = await repo.listPosts("for_you", { limit: 2, cursor: first.nextCursor });
    expect([...first.items, ...second.items].map((post) => post.id)).toEqual(all.items.map((post) => post.id));
    expect(second.nextCursor).toBeNull();

    expect((await repo.listPosts("beats")).items.every((post) => post.kind === "beat")).toBe(true);
    expect((await repo.listPosts("demos")).items.map((post) => post.id)).toEqual([SEED_DEMO]);

    const beat = await repo.getPost(SEED_BEAT);
    expect(beat).toMatchObject({ kind: "beat", bpm: 92, musicalKey: "Am", genre: "Lo-fi", viewer: { liked: false, saved: true }, counts: { likes: 1, saves: 1, demos: 1 } });
    const demos = await repo.listDemosForBeat(SEED_BEAT);
    expect(demos.items.map((post) => post.id)).toEqual([SEED_DEMO]);
    expect((await repo.listDemosForBeat(SEED_OLDER)).items).toEqual([]);
    expect(await failure(repo.getPost("18000000-0000-4000-8000-0000000009ff"))).toEqual({ code: "not_found", retryable: false });
    expect(await failure(repo.listPosts("for_you", { cursor: "bogus" }))).toEqual({ code: "not_found", retryable: false });

    // Signed media: the absolute URL needs the session token, and is refused without it.
    expect(beat.audio.url).toMatch(new RegExp(`^${URL_}/storage/v1/object/authenticated/`));
    const request = await repo.auth.mediaRequest(beat.audio);
    expect(request).not.toBeNull();
    const played = await fetch(request!.uri, { headers: request!.headers });
    expect(played.status).toBe(200);
    expect((await played.arrayBuffer()).byteLength).toBe(beat.audio.bytes);
    expect((await fetch(request!.uri)).ok).toBe(false);

    await repo.auth.signOut();
    expect(await repo.getSession()).toEqual({ status: "signed_out" });
    expect(await failure(repo.listPosts("for_you"))).toEqual({ code: "forbidden", retryable: false });
    expect(await repo.auth.mediaRequest(beat.audio)).toBeNull();
  });

  it("updates the profile and restores it", async () => {
    const repo = repository();
    const session = await signIn(repo, ARTIST);
    if (session.status !== "signed_in") throw new Error("expected signed_in");
    const { profile } = session;
    const changed = await repo.auth.updateProfile({ handle: profile.handle, displayName: "Velvet Meter (test)", role: "producer", avatar: null });
    expect(changed).toMatchObject({ displayName: "Velvet Meter (test)", role: "producer" });
    await repo.auth.updateProfile({ handle: profile.handle, displayName: profile.displayName, role: profile.role, avatar: null });
    await repo.auth.signOut();
  });

  it("closes the feed after the invite is revoked", async () => {
    const repo = repository();
    await signIn(repo, ARTIST);
    expect((await repo.listPosts("for_you")).items.length).toBeGreaterThan(0);
    const status = sql(`select status from public.beta_invites where email = '${ARTIST}';`).trim();
    try {
      sql(`update public.beta_invites set status = 'revoked' where email = '${ARTIST}';`);
      expect(await failure(repo.listPosts("for_you"))).toEqual({ code: "revoked", retryable: false });
      expect(await repo.getSession()).toEqual({ status: "denied", error: { code: "revoked", retryable: false } });
      expect(await failure(repo.listPosts("for_you"))).toEqual({ code: "revoked", retryable: false });
    } finally {
      sql(`update public.beta_invites set status = '${status}' where email = '${ARTIST}';`);
    }
  });
});
