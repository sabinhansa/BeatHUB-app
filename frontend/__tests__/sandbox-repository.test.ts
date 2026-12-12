import type { Post } from "@/src/contracts/m1";
import { FIXTURE_BEATS, FIXTURE_DEMOS, FIXTURE_KAIYO_POSTS, FIXTURE_PROFILES } from "@/src/data/sandboxFixtures";

/** Every beat-kind post: the fixture beats plus the demo user's posts of the owner's beats (lane S). */
const ALL_BEATS = [...FIXTURE_BEATS, ...FIXTURE_KAIYO_POSTS];
import { createFixtureSandboxRepository } from "@/src/repositories/fixtureSandboxRepository";
import { selectSandboxRepository } from "@/src/repositories";
import { SandboxRepositoryError, withRetry } from "@/src/repositories/sandboxRepository";

const tester = (profileId: string, extra: { posts?: Post[]; failNext?: number } = {}) =>
  createFixtureSandboxRepository({ scenario: { kind: "tester", profileId }, ...extra });

async function codeOf(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (cause) {
    return cause instanceof SandboxRepositoryError ? { code: cause.code, retryable: cause.retryable } : cause;
  }
  return "no error";
}

describe("sandbox fixtures", () => {
  test("satisfy contract limits and contain no production values", () => {
    expect(FIXTURE_PROFILES.every((p) => /^[a-z0-9_]{3,24}$/.test(p.handle))).toBe(true);
    expect(FIXTURE_BEATS.every((b) => (b.audio.durationSec ?? 0) <= 90)).toBe(true);
    expect(FIXTURE_DEMOS.every((d) => (d.audio.durationSec ?? 0) <= 60)).toBe(true);
    const text = JSON.stringify([FIXTURE_PROFILES, FIXTURE_BEATS, FIXTURE_DEMOS]);
    expect(text).not.toMatch(/supabase\.co|@[a-z0-9-]+\.(com|app|io)|price|licen[cs]e/i);
    for (const url of text.match(/https?:\/\/[^"]+/g) ?? []) expect(new URL(url).hostname).toBe("fixtures.invalid");
  });
});

describe("sandbox session states", () => {
  test("signed out reads are refused", async () => {
    const repo = createFixtureSandboxRepository({ scenario: { kind: "signed_out" } });
    expect(await repo.getSession()).toEqual({ status: "signed_out" });
    expect(await codeOf(() => repo.listPosts("beats"))).toEqual({ code: "forbidden", retryable: false });
    expect(await codeOf(() => repo.getPost("beat_fx_01"))).toEqual({ code: "forbidden", retryable: false });
  });

  test.each(["not_invited", "revoked", "code_expired"] as const)("denied (%s) is surfaced and never retried", async (code) => {
    const repo = createFixtureSandboxRepository({ scenario: { kind: "denied", code } });
    expect(await repo.getSession()).toEqual({ status: "denied", error: { code, retryable: false } });
    const run = jest.fn(() => repo.listPosts("for_you"));
    await expect(withRetry(run)).rejects.toMatchObject({ code, retryable: false });
    expect(run).toHaveBeenCalledTimes(1);
  });

  test("unknown tester is treated as not invited", async () => {
    const repo = tester("profile_unknown");
    expect(await repo.getSession()).toEqual({ status: "denied", error: { code: "not_invited", retryable: false } });
    expect(await codeOf(() => repo.listPosts("beats"))).toEqual({ code: "not_invited", retryable: false });
  });

  test("selection rejects unsupported data sources", () => {
    expect(() => selectSandboxRepository("bogus")).toThrow(/Unsupported/);
    expect(() => selectSandboxRepository("live", undefined, {})).toThrow(/EXPO_PUBLIC_SUPABASE_URL/);
    expect(selectSandboxRepository("fixture")).toBeDefined();
  });
});

describe("independent tester state", () => {
  test("viewer flags are per tester while counts stay shared", async () => {
    const [ada, bo, cy] = await Promise.all(["profile_ada", "profile_bo", "profile_cy"].map((id) => tester(id).getPost("beat_fx_24")));
    expect(ada.viewer).toEqual({ liked: true, saved: false });
    expect(bo.viewer).toEqual({ liked: false, saved: true });
    expect(cy.viewer).toEqual({ liked: false, saved: false });
    expect(ada.counts).toEqual(bo.counts);
    expect(ada.counts.demos).toBe(4);
  });

  test("mutating a returned post does not leak into another read", async () => {
    const repo = tester("profile_bo");
    const first = await repo.getPost("demo_fx_01");
    first.viewer.liked = false;
    expect((await repo.getPost("demo_fx_01")).viewer.liked).toBe(true);
  });
});

describe("paged reads", () => {
  test("pages beats newest first without gaps or duplicates", async () => {
    const repo = tester("profile_ada");
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    const times: string[] = [];
    do {
      const page = await repo.listPosts("beats", { cursor, limit: 10 });
      expect(page.items.every((p) => p.kind === "beat")).toBe(true);
      seen.push(...page.items.map((p) => p.id));
      times.push(...page.items.map((p) => p.createdAt));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(Math.ceil(ALL_BEATS.length / 10));
    expect(seen).toHaveLength(ALL_BEATS.length);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen[0]).toBe("beat_fx_24");
    expect(times).toEqual([...times].sort().reverse());
  });

  test("last full page has no cursor, default limit is 20, limits are bounded", async () => {
    const repo = tester("profile_ada");
    expect((await repo.listPosts("beats", { limit: ALL_BEATS.length })).nextCursor).toBeNull();
    expect((await repo.listPosts("beats")).items).toHaveLength(20);
    expect(await codeOf(() => repo.listPosts("beats", { limit: 51 }))).toMatchObject({ code: "not_found" });
    expect(await codeOf(() => repo.listPosts("beats", { limit: 0 }))).toMatchObject({ code: "not_found" });
    expect(await codeOf(() => repo.listPosts("beats", { cursor: "garbage" }))).toMatchObject({ code: "not_found" });
  });

  test("lanes: demos only, mixed for_you", async () => {
    const repo = tester("profile_cy");
    expect((await repo.listPosts("demos")).items.every((p) => p.kind === "demo")).toBe(true);
    const mixed = (await repo.listPosts("for_you", { limit: 50 })).items;
    expect(mixed).toHaveLength(ALL_BEATS.length + FIXTURE_DEMOS.length);
    expect(mixed[0].kind).toBe("demo");
  });

  test("demos for a beat are paged, and an unknown beat is not_found", async () => {
    const repo = tester("profile_ada");
    const first = await repo.listDemosForBeat("beat_fx_24", { limit: 3 });
    expect(first.items).toHaveLength(3);
    const second = await repo.listDemosForBeat("beat_fx_24", { cursor: first.nextCursor, limit: 3 });
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect(await codeOf(() => repo.listDemosForBeat("beat_missing"))).toEqual({ code: "not_found", retryable: false });
    expect(await codeOf(() => repo.listDemosForBeat("demo_fx_01"))).toMatchObject({ code: "not_found" });
  });

  test("a beat with no demos returns an empty page", async () => {
    const page = await tester("profile_ada").listDemosForBeat("beat_fx_01");
    expect(page).toEqual({ items: [], nextCursor: null });
  });
});

describe("empty results", () => {
  test("every read returns an empty page rather than failing", async () => {
    const repo = tester("profile_ada", { posts: [] });
    for (const lane of ["for_you", "beats", "demos"] as const) {
      expect(await repo.listPosts(lane)).toEqual({ items: [], nextCursor: null });
    }
    expect(await codeOf(() => repo.getPost("beat_fx_01"))).toMatchObject({ code: "not_found" });
  });
});

describe("retries", () => {
  test("network failures are retryable and recover", async () => {
    const repo = tester("profile_ada", { failNext: 2 });
    expect(await codeOf(() => repo.listPosts("beats"))).toEqual({ code: "network", retryable: true });
    repo.failNext(2);
    const page = await withRetry(() => repo.listPosts("beats"), 3);
    expect(page.items.length).toBeGreaterThan(0);
  });

  test("gives up after the attempt budget and surfaces the network error", async () => {
    const repo = tester("profile_ada", { failNext: 5 });
    const run = jest.fn(() => repo.listPosts("beats"));
    await expect(withRetry(run, 3)).rejects.toMatchObject({ code: "network", retryable: true });
    expect(run).toHaveBeenCalledTimes(3);
  });
});
