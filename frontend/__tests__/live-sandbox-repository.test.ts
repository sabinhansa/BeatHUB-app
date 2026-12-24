import { LEGAL_VERSION } from "@/src/legal/content";
import { createLiveSandboxRepository, LiveClient, LiveSession, mapClientError } from "@/src/repositories/liveSandboxRepository";
import { ProfileInputError, SandboxRepositoryError, toRepoError } from "@/src/repositories/sandboxRepository";
import { createMemorySessionStorage, createSecureSessionStorage } from "@/src/services/secureSessionStorage";
import { selectSandboxRepository } from "@/src/repositories";
import { createLiveClient } from "@/src/services/supabaseClient";

const API = "https://sandbox.example.test";
const USER = "18000000-0000-4000-8000-000000000001";
const TOKEN = "access-token-for-tests";

const media = (path: string, url: string | null, durationSec: number | null = 0.05) => ({ path, url, contentType: "audio/wav", bytes: 1644, durationSec });
const wireBeat = {
  id: "b1", kind: "beat", title: "Paper Lantern", caption: null, createdAt: "2026-01-02T12:00:00.000000Z",
  author: { id: USER, handle: "paper_kick", displayName: "Paper Kick", avatar: null },
  audio: media(`${USER}/a.wav`, "/storage/v1/object/authenticated/sandbox-audio/a.wav?bh_exp=1&bh_sig=2"),
  cover: null, counts: { likes: 0, saves: 1, demos: 1 }, viewer: { liked: false, saved: true },
  bpm: 92, musicalKey: "Am", genre: "Lo-fi", mood: "Warm", tags: ["synthetic"],
};
const wireDemo = { ...wireBeat, id: "d1", kind: "demo", beatId: "b1" } as Record<string, unknown>;
for (const key of ["bpm", "musicalKey", "genre", "mood", "tags"]) delete wireDemo[key];

interface Mock {
  client: LiveClient;
  calls: { rpc: [string, Record<string, unknown> | undefined][]; signOut: number };
  state: { session: LiveSession | null; rpcReply: (fn: string) => { data: unknown; error: unknown }; profile: unknown; writeError: unknown };
}

function mock(): Mock {
  const state: Mock["state"] = {
    session: { access_token: TOKEN, user: { id: USER } },
    rpcReply: () => ({ data: null, error: null }),
    profile: { id: USER, handle: "paper_kick", display_name: "Paper Kick", avatar: null, role: "producer" },
    writeError: null,
  };
  const calls: Mock["calls"] = { rpc: [], signOut: 0 };
  const query = (result: () => { data: unknown; error: unknown }) => {
    const q: any = {
      select: () => q, eq: () => q, maybeSingle: () => q, single: () => q,
      then: (resolve: (value: unknown) => unknown) => resolve(result()),
    };
    return q;
  };
  const client: LiveClient = {
    auth: {
      signInWithIdToken: async () => ({ error: null }),
      signInWithOtp: async () => ({ error: null }),
      verifyOtp: async () => ({ error: null }),
      getSession: async () => ({ data: { session: state.session }, error: null }),
      signOut: async () => { calls.signOut += 1; state.session = null; return { error: null }; },
    },
    functions: { invoke: async () => ({ data: null, error: null }) },
    rpc: (fn, args) => {
      calls.rpc.push([fn, args]);
      return Promise.resolve(state.rpcReply(fn)) as any;
    },
    from: () => ({
      select: () => query(() => ({ data: state.profile, error: null })),
      insert: () => query(() => (state.writeError ? { data: null, error: state.writeError } : { data: state.profile, error: null })),
      update: () => query(() => (state.writeError ? { data: null, error: state.writeError } : { data: state.profile, error: null })),
    }),
  };
  return { client, calls, state };
}

const codeOf = async (run: Promise<unknown>) => run.then(() => "ok", (cause) => toRepoError(cause));

describe("live adapter: error mapping", () => {
  it.each([
    [{ code: "42501", message: "not_invited" }, "not_invited"],
    [{ code: "42501", message: "revoked" }, "revoked"],
    [{ code: "42501", message: "forbidden" }, "forbidden"],
    [{ code: "42501", message: "permission denied for function list_posts_v1" }, "forbidden"],
    [{ code: "P0002", message: "not_found" }, "not_found"],
    [{ code: "22P02", message: "invalid input syntax for type uuid" }, "not_found"],
    [{ code: "otp_expired", message: "Token has expired or is invalid" }, "code_expired"],
    [{ status: 401, message: "JWT expired" }, "forbidden"],
    [{ message: "Hook rejected: not_invited" }, "not_invited"],
    [{ message: "TypeError: Network request failed", status: 0 }, "network"],
    [{ status: 503, message: "upstream down" }, "network"],
    [new TypeError("fetch failed"), "network"],
  ])("maps %j to %s", (error, expected) => {
    expect(mapClientError(error).code).toBe(expected);
  });

  it("marks only network as retryable", () => {
    for (const code of ["not_invited", "code_expired", "revoked", "forbidden", "not_found", "network"] as const) {
      expect(new SandboxRepositoryError(code).retryable).toBe(code === "network");
    }
  });
});

describe("live adapter: reads", () => {
  it("returns pinned M1 shapes with media resolved against the API origin", async () => {
    const m = mock();
    m.state.rpcReply = () => ({ data: { items: [wireBeat, wireDemo], nextCursor: "v1|x|y" }, error: null });
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: `${API}/` });
    const page = await repo.listPosts("for_you", { cursor: "c", limit: 8 });
    expect(m.calls.rpc[0]).toEqual(["list_posts_v1", { lane: "for_you", cursor: "c", page_limit: 8 }]);
    expect(page.nextCursor).toBe("v1|x|y");
    const [beat, demo] = page.items;
    expect(beat).toMatchObject({ kind: "beat", bpm: 92, musicalKey: "Am", tags: ["synthetic"], caption: null, cover: null });
    expect(beat.audio.url).toBe(`${API}/storage/v1/object/authenticated/sandbox-audio/a.wav?bh_exp=1&bh_sig=2`);
    expect(demo).toMatchObject({ kind: "demo", beatId: "b1" });
    expect(Object.keys(beat).sort()).toEqual(["audio", "author", "bpm", "caption", "counts", "cover", "createdAt", "genre", "id", "kind", "mood", "musicalKey", "tags", "title", "viewer"]);
    expect(Object.keys(demo).sort()).toEqual(["audio", "author", "beatId", "caption", "counts", "cover", "createdAt", "id", "kind", "title", "viewer"]);
  });

  it("uses the default page size and the right RPC for getPost and listDemosForBeat", async () => {
    const m = mock();
    m.state.rpcReply = (fn) => ({ data: fn === "get_post_v1" ? wireBeat : { items: [], nextCursor: null }, error: null });
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    await repo.getPost("b1");
    expect(await repo.listDemosForBeat("b1")).toEqual({ items: [], nextCursor: null });
    expect(m.calls.rpc).toEqual([
      ["get_post_v1", { post_id: "b1" }],
      ["list_demos_for_beat_v1", { beat_id: "b1", cursor: null, page_limit: 20 }],
    ]);
  });

  it("keeps a null url and refuses foreign hosts", async () => {
    const m = mock();
    const foreign = { ...wireBeat, audio: media("p", "https://evil.example/x"), cover: media("c", null, null) };
    m.state.rpcReply = () => ({ data: foreign, error: null });
    const post = await createLiveSandboxRepository({ client: m.client, apiUrl: API }).getPost("b1");
    expect(post.audio.url).toBeNull();
    expect(post.cover?.url).toBeNull();
  });

  it("rejects malformed server data as not_found", async () => {
    const m = mock();
    m.state.rpcReply = () => ({ data: { items: [{ id: "x" }], nextCursor: null }, error: null });
    expect(await codeOf(createLiveSandboxRepository({ client: m.client, apiUrl: API }).listPosts("beats"))).toEqual({ code: "not_found", retryable: false });
  });

  it("maps RPC failures and treats a thrown transport error as retryable network", async () => {
    const m = mock();
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    m.state.rpcReply = () => ({ data: null, error: { code: "P0002", message: "not_found" } });
    expect(await codeOf(repo.getPost("missing"))).toEqual({ code: "not_found", retryable: false });
    m.client.rpc = () => Promise.reject(new TypeError("Network request failed"));
    expect(await codeOf(repo.getPost("b1"))).toEqual({ code: "network", retryable: true });
  });

  it("never calls the server without a session", async () => {
    const m = mock();
    m.state.session = null;
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    expect(await codeOf(repo.listPosts("beats"))).toEqual({ code: "forbidden", retryable: false });
    expect(m.calls.rpc).toHaveLength(0);
  });
});

describe("live adapter: session and access boundary", () => {
  it("is signed_out without a session and signed_in with an admitted profile", async () => {
    const m = mock();
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    expect(await repo.getSession()).toEqual({
      status: "signed_in",
      profile: { id: USER, handle: "paper_kick", displayName: "Paper Kick", avatar: null, role: "producer" },
    });
    m.state.session = null;
    expect(await repo.getSession()).toEqual({ status: "signed_out" });
  });

  it.each(["not_invited", "revoked"])("denies a %s session, discards tokens and keeps reads closed", async (code) => {
    const m = mock();
    m.state.rpcReply = (fn) => ({ data: fn === "sandbox_access_v1" ? code : null, error: null });
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    expect(await repo.getSession()).toEqual({ status: "denied", error: { code, retryable: false } });
    expect(m.calls.signOut).toBe(1);
    expect(m.state.session).toBeNull();
    // The denial is remembered and no feed read reaches the server.
    expect(await repo.getSession()).toEqual({ status: "denied", error: { code, retryable: false } });
    expect(await codeOf(repo.listPosts("for_you"))).toEqual({ code, retryable: false });
    expect(m.calls.rpc.filter(([fn]) => fn !== "sandbox_access_v1")).toHaveLength(0);
  });

  it("drops the session when a read is denied after revocation", async () => {
    const m = mock();
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    m.state.rpcReply = () => ({ data: null, error: { code: "42501", message: "revoked" } });
    expect(await codeOf(repo.listPosts("for_you"))).toEqual({ code: "revoked", retryable: false });
    expect(m.state.session).toBeNull();
    expect(await repo.getSession()).toEqual({ status: "denied", error: { code: "revoked", retryable: false } });
  });

  it("a delayed denial for account A leaves account B's session active and undenied", async () => {
    const m = mock();
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    let release!: (reply: { data: unknown; error: unknown }) => void;
    const rpc = m.client.rpc;
    m.client.rpc = (fn, args) => {
      if (fn !== "list_posts_v1") return rpc(fn, args);
      m.calls.rpc.push([fn, args]);
      return new Promise((resolve) => { release = resolve as typeof release; }) as any;
    };
    const pending = codeOf(repo.listPosts("for_you"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const accountB = { access_token: "token-b", user: { id: "18000000-0000-4000-8000-0000000000bb" } };
    m.state.session = accountB; // account B signed in while A's request was in flight
    release({ data: null, error: { code: "42501", message: "revoked" } });
    expect(await pending).toEqual({ code: "revoked", retryable: false });
    expect(m.calls.signOut).toBe(0);
    expect(m.state.session).toBe(accountB);
    m.client.rpc = rpc;
    expect(await repo.getSession()).toMatchObject({ status: "signed_in" }); // no cached denial leaks onto B
  });

  it("a delayed access verdict for account A does not sign out account B", async () => {
    const m = mock();
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    const accountB = { access_token: "token-b", user: { id: "18000000-0000-4000-8000-0000000000bb" } };
    let release!: (reply: { data: unknown; error: unknown }) => void;
    const rpc = m.client.rpc;
    m.client.rpc = (fn, args) => {
      if (m.state.session === accountB) return rpc(fn, args);
      return new Promise((resolve) => { release = resolve as typeof release; }) as any;
    };
    const pending = repo.getSession();
    await new Promise((resolve) => setTimeout(resolve, 0));
    m.state.session = accountB;
    release({ data: "revoked", error: null });
    expect(await pending).toMatchObject({ status: "signed_in" });
    expect(m.calls.signOut).toBe(0);
    expect(m.state.session).toBe(accountB);
  });

  it("maps an unusable session to forbidden and does not call a network failure denial", async () => {
    const m = mock();
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    m.state.rpcReply = () => ({ data: null, error: { status: 401, message: "JWT expired" } });
    expect(await repo.getSession()).toEqual({ status: "denied", error: { code: "forbidden", retryable: false } });
    const n = mock();
    n.state.rpcReply = () => ({ data: null, error: { status: 0, message: "Network request failed" } });
    await expect(createLiveSandboxRepository({ client: n.client, apiUrl: API }).getSession()).rejects.toMatchObject({ code: "network", retryable: true });
    expect(n.state.session).not.toBeNull();
  });

  it("does not return signed_in for an admitted user without a profile", async () => {
    const m = mock();
    m.state.profile = null;
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    expect(await repo.getSession()).toEqual({ status: "signed_out" });
    expect(await repo.auth.needsProfile()).toBe(true);
  });
});

describe("live adapter: sign-in, profile and logout", () => {
  it("normalizes the address, redeems the code and returns the session", async () => {
    const m = mock();
    const otp = jest.spyOn(m.client.auth, "signInWithOtp");
    const verify = jest.spyOn(m.client.auth, "verifyOtp");
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    await repo.auth.requestCode("  Paper_Kick@Example.com ");
    const session = await repo.auth.verifyCode("Paper_Kick@Example.com", " 123456 ");
    expect(otp).toHaveBeenCalledWith({ email: "paper_kick@example.com" });
    expect(verify).toHaveBeenCalledWith({ email: "paper_kick@example.com", token: "123456", type: "email" });
    expect(session.status).toBe("signed_in");
  });

  it("maps verify and request failures", async () => {
    const m = mock();
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    m.client.auth.verifyOtp = async () => ({ error: { code: "otp_expired", message: "Token has expired or is invalid" } });
    expect(await codeOf(repo.auth.verifyCode("a@b.co", "000000"))).toEqual({ code: "code_expired", retryable: false });
    m.client.auth.verifyOtp = async () => ({ error: { message: "access denied: revoked" } });
    m.state.session = null; // a failed redemption leaves no session behind
    expect(await codeOf(repo.auth.verifyCode("a@b.co", "000000"))).toEqual({ code: "revoked", retryable: false });
    expect(await repo.getSession()).toEqual({ status: "denied", error: { code: "revoked", retryable: false } });
    m.client.auth.signInWithOtp = async () => ({ error: { message: "not_invited" } });
    expect(await codeOf(repo.auth.requestCode("x@y.co"))).toEqual({ code: "not_invited", retryable: false });
    m.client.auth.signInWithOtp = async () => { throw new TypeError("Network request failed"); };
    expect(await codeOf(repo.auth.requestCode("x@y.co"))).toEqual({ code: "network", retryable: true });
  });

  it("validates profile input before any request and maps database conflicts", async () => {
    const m = mock();
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    const ok = { handle: "paper_kick", displayName: "  Paper Kick ", role: "producer" as const, avatar: null };
    await expect(repo.auth.createProfile({ ...ok, handle: "Bad Handle" })).rejects.toBeInstanceOf(ProfileInputError);
    await expect(repo.auth.updateProfile({ ...ok, displayName: "   " })).rejects.toMatchObject({ reason: "invalid_display_name" });
    await expect(repo.auth.updateProfile({ ...ok, avatar: { path: `${USER}/a.png`, url: "https://x", contentType: "image/png", bytes: 1, durationSec: null } })).rejects.toMatchObject({ reason: "invalid_avatar" });
    expect((await repo.auth.updateProfile(ok)).handle).toBe("paper_kick");
    m.state.writeError = { code: "23505", message: "duplicate key" };
    await expect(repo.auth.createProfile(ok)).rejects.toMatchObject({ reason: "handle_taken" });
    m.state.writeError = { code: "PGRST116", message: "no rows" };
    expect(await codeOf(repo.auth.updateProfile(ok))).toEqual({ code: "not_found", retryable: false });
  });

  it("logs out locally, clears the denial memory and closes reads", async () => {
    const m = mock();
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    await repo.auth.signOut();
    expect(m.calls.signOut).toBe(1);
    expect(await repo.getSession()).toEqual({ status: "signed_out" });
    expect(await codeOf(repo.getPost("b1"))).toEqual({ code: "forbidden", retryable: false });
  });

  it.each([
    ["throws", async () => { throw new Error("offline"); }],
    ["returns a retryable error", async () => ({ error: { name: "AuthRetryableFetchError", message: "fetch failed", status: 0 } })],
  ])("retires the persisted session when the client logout %s", async (_label, failing) => {
    const m = mock();
    m.client.auth.signOut = failing as never;
    m.client.retireSession = async () => { m.state.session = null; };
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    await expect(repo.auth.signOut()).resolves.toBeUndefined();
    expect(m.state.session).toBeNull();
    expect(await repo.getSession()).toEqual({ status: "signed_out" });
  });

  it("reports a failure when the session could not be removed from the device", async () => {
    const m = mock();
    m.client.auth.signOut = async () => { throw new Error("offline"); };
    m.client.retireSession = async () => { throw new Error("store locked"); };
    await expect(createLiveSandboxRepository({ client: m.client, apiUrl: API }).auth.signOut()).rejects.toMatchObject({ code: "network" });
  });

  it("a denial that began before a new sign-in of the same account does not retire the new session", async () => {
    const m = mock();
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    m.client.rpc = (async (fn: string) => (fn === "list_posts_v1" ? (await gate, { data: null, error: { code: "42501", message: "revoked", details: null, hint: null } }) : { data: null, error: null })) as never;
    const late = repo.listPosts("for_you").catch((cause) => cause);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await repo.auth.verifyCode("tester@example.com", "123456"); // the same account signs in again
    release();
    await late;
    expect(m.calls.signOut).toBe(0);
    expect(m.state.session).not.toBeNull();
  });

  it("a real Auth client with the storage adapter forgets the session on a retryable logout error", async () => {
    const storage = createMemorySessionStorage();
    const key = "beathub.sandbox.auth";
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const jwt = `h.${Buffer.from(JSON.stringify({ sub: USER, exp })).toString("base64url")}.s`;
    const stored = { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: USER, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } };
    await storage.setItem(key, JSON.stringify(stored));
    const realFetch = global.fetch;
    global.fetch = (async () => { throw new TypeError("Network request failed"); }) as never;
    try {
      const config = { url: API, publishableKey: "sb_publishable_test" };
      const client = createLiveClient(config, storage);
      // Without the repository's fallback the Auth client itself keeps the session after a failed logout.
      const bare = await client.auth.signOut({ scope: "local" });
      expect(bare.error).not.toBeNull();
      expect(await storage.getItem(key)).not.toBeNull();
      await createLiveSandboxRepository({ client, apiUrl: API }).auth.signOut();
      expect(await storage.getItem(key)).toBeNull();
      // A cold restore on the same storage stays signed out.
      const cold = createLiveSandboxRepository({ client: createLiveClient(config, storage), apiUrl: API });
      expect(await cold.getSession()).toEqual({ status: "signed_out" });
    } finally {
      global.fetch = realFetch;
    }
  });

  it("switches accounts by signing out first, then requesting a code", async () => {
    const m = mock();
    const order: string[] = [];
    m.client.auth.signOut = async () => { order.push("signOut"); m.state.session = null; return { error: null }; };
    m.client.auth.signInWithOtp = async ({ email }) => { order.push(`otp:${email}`); return { error: null }; };
    await createLiveSandboxRepository({ client: m.client, apiUrl: API }).auth.switchAccount("Other@Example.com");
    expect(order).toEqual(["signOut", "otp:other@example.com"]);
    expect(m.state.session).toBeNull();
  });
});

describe("live adapter: media tokens", () => {
  it("attaches the session token only for same-origin media", async () => {
    const m = mock();
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    const ref = media("p", "/storage/v1/object/authenticated/sandbox-audio/a.wav?bh_exp=1&bh_sig=2");
    expect(await repo.auth.mediaRequest(ref)).toEqual({
      uri: `${API}/storage/v1/object/authenticated/sandbox-audio/a.wav?bh_exp=1&bh_sig=2`,
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    expect(await repo.auth.mediaRequest(media("p", "https://evil.example/a.wav"))).toBeNull();
    expect(await repo.auth.mediaRequest(media("p", null))).toBeNull();
    m.state.session = null;
    expect(await repo.auth.mediaRequest(ref)).toBeNull();
  });

  it("never puts the token in posts, sessions, errors or logs", async () => {
    const m = mock();
    const log = jest.spyOn(console, "log").mockImplementation(() => undefined);
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    m.state.rpcReply = (fn) => ({ data: fn === "get_post_v1" ? wireBeat : null, error: null });
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    const seen = [await repo.getPost("b1"), await repo.getSession()];
    m.state.rpcReply = () => ({ data: null, error: { code: "42501", message: "revoked" } });
    seen.push(await repo.getPost("b1").catch((cause) => cause));
    expect(JSON.stringify(seen)).not.toContain(TOKEN);
    for (const spy of [log, warn, error]) expect(spy).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });
});

describe("secure session storage", () => {
  const fakeStore = () => {
    const data = new Map<string, string>();
    return {
      data,
      getItemAsync: async (key: string) => data.get(key) ?? null,
      setItemAsync: async (key: string, value: string) => { data.set(key, value); },
      deleteItemAsync: async (key: string) => { data.delete(key); },
    };
  };

  it("round-trips a large session in chunks and removes every chunk", async () => {
    const store = fakeStore();
    const storage = createSecureSessionStorage(store);
    const value = "x".repeat(5000);
    await storage.setItem("k", value);
    expect([...store.data.values()].every((part) => part.length <= 1800)).toBe(true);
    expect(await storage.getItem("k")).toBe(value);
    await storage.setItem("k", "short");
    expect(await storage.getItem("k")).toBe("short");
    await storage.removeItem("k");
    expect(store.data.size).toBe(0);
    expect(await storage.getItem("k")).toBeNull();
  });

  it("returns null for a torn write and keeps memory storage in memory", async () => {
    const store = fakeStore();
    const storage = createSecureSessionStorage(store);
    await storage.setItem("k", "y".repeat(4000));
    store.data.delete("k.1");
    expect(await storage.getItem("k")).toBeNull();
    const memory = createMemorySessionStorage();
    await memory.setItem("a", "b");
    expect(await memory.getItem("a")).toBe("b");
  });
});

describe("adapter selection", () => {
  it("defaults to fixtures with no live configuration", async () => {
    const repo = selectSandboxRepository(undefined);
    expect(repo.auth).toBeUndefined();
    expect((await repo.getSession()).status).toBe("signed_in");
  });

  it("builds the live adapter from environment values and rejects missing ones", () => {
    expect(() => selectSandboxRepository("live", undefined, {})).toThrow(/EXPO_PUBLIC_SUPABASE_URL/);
    const repo = selectSandboxRepository("live", undefined, { url: API, publishableKey: "sb_publishable_test" });
    expect(repo.auth).toBeDefined();
    expect(() => selectSandboxRepository("bogus")).toThrow(/Unsupported/);
  });
});

describe("live adapter: reactions and moderation (issue 42)", () => {
  const repoFor = (m: Mock) => createLiveSandboxRepository({ client: m.client, apiUrl: API });

  it("likes and saves call the reaction RPCs with the post id and return the server's post", async () => {
    const m = mock();
    const liked = { ...wireBeat, counts: { likes: 5, saves: 1, demos: 1 }, viewer: { liked: true, saved: true } };
    m.state.rpcReply = () => ({ data: liked, error: null });
    const { reactions } = repoFor(m);
    expect(await reactions.likePost("b1")).toMatchObject({ id: "b1", counts: { likes: 5 }, viewer: { liked: true } });
    await reactions.unlikePost("b1");
    expect(await reactions.saveBeat("d1")).toMatchObject({ kind: "beat" });
    await reactions.unsaveBeat("b1");
    expect(m.calls.rpc.map(([fn, args]) => [fn, args])).toEqual([
      ["like_post_v1", { post_id: "b1" }],
      ["unlike_post_v1", { post_id: "b1" }],
      ["save_beat_v1", { post_id: "d1" }],
      ["unsave_beat_v1", { post_id: "b1" }],
    ]);
  });

  it("a save that answers with a demo is malformed", async () => {
    const m = mock();
    m.state.rpcReply = () => ({ data: wireDemo, error: null });
    expect(await codeOf(repoFor(m).reactions.saveBeat("d1"))).toEqual({ code: "not_found", retryable: false });
  });

  it("lists saved beats with the page arguments", async () => {
    const m = mock();
    m.state.rpcReply = () => ({ data: { items: [wireBeat], nextCursor: "next" }, error: null });
    const page = await repoFor(m).reactions.listSavedBeats({ cursor: "c", limit: 50 });
    expect(page.nextCursor).toBe("next");
    expect(page.items[0].kind).toBe("beat");
    expect(m.calls.rpc[0]).toEqual(["list_saved_beats_v1", { cursor: "c", page_limit: 50 }]);
  });

  it("a removed post is not_found, and a revoked session ends the local session", async () => {
    const m = mock();
    m.state.rpcReply = () => ({ data: null, error: { code: "P0002", message: "not_found" } });
    expect(await codeOf(repoFor(m).reactions.likePost("gone"))).toEqual({ code: "not_found", retryable: false });
    m.state.rpcReply = () => ({ data: null, error: { code: "42501", message: "revoked" } });
    expect(await codeOf(repoFor(m).reactions.likePost("b1"))).toEqual({ code: "revoked", retryable: false });
    expect(m.calls.signOut).toBe(1);
  });

  it("reports, blocks and mutes use the moderation RPCs", async () => {
    const m = mock();
    const { moderation } = repoFor(m);
    await moderation.report({ type: "comment", id: "c1" }, "spam", "  note ");
    await moderation.declareListingRights("l1", { samples: "cleared", details: "Song X" });
    await moderation.setBlock("u1", true);
    await moderation.setMute("u1", false);
    expect(m.calls.rpc).toEqual([
      ["report_content_v1", { target_type: "comment", target_id: "c1", reason_code: "spam", note: "  note " }],
      ["declare_rights_v1", { target_type: "listing", target_id: "l1", samples: "cleared", sample_details: "Song X", terms_version: LEGAL_VERSION }],
      ["set_block_v1", { target_id: "u1", enabled: true }],
      ["set_mute_v1", { target_id: "u1", enabled: false }],
    ]);
  });

  it("feedback carries its id, the platform and the app version", async () => {
    const m = mock();
    await repoFor(m).sendFeedback!({ id: "f1", message: "Hi" }, { platform: "ios", appVersion: "1.0.0" });
    expect(m.calls.rpc).toEqual([["submit_feedback_v1", { feedback_id: "f1", message: "Hi", platform: "ios", app_version: "1.0.0" }]]);
  });

  it("lists blocked people without muted ones", async () => {
    const m = mock();
    const person = { id: "u1", handle: "ana", displayName: "Ana" };
    m.state.rpcReply = () => ({ data: [{ ...person, relationship: "block" }, { ...person, id: "u2", relationship: "mute" }], error: null });
    expect(await repoFor(m).moderation.listBlocked()).toEqual([person]);
  });

  it("a refused appeal does not end the session", async () => {
    const m = mock();
    m.state.rpcReply = () => ({ data: null, error: { code: "22023", message: "appeal_closed", status: 400 } });
    expect(await codeOf(repoFor(m).moderation.appeal("d1", "Please"))).toEqual({ code: "not_found", retryable: false });
    expect(m.calls.signOut).toBe(0);
  });
});

describe("profiles and Shop listings", () => {
  const wireListing = {
    id: "l1", type: "beat", status: "published", title: "Lantern", description: "", seller: { id: USER, handle: "paper_kick", displayName: "Paper Kick", avatar: null },
    artwork: { color: "#111111", ink: "#eeeeee", motif: 1 }, preview: media(`${USER}/a.wav`, "/storage/v1/object/authenticated/sandbox-audio/a.wav?bh_sig=2"), cover: null,
    previewStartSec: 4, previewLengthSec: 15, bpm: 92, musicalKey: "Am", genre: "Lo-fi", moods: ["Warm"], tags: [], contents: [], postId: "b1", currency: "usd",
    createdAt: "2026-01-02T12:00:00.000000Z", freeDownload: false, offersEnabled: true, exclusiveAvailable: true, bulkDeal: { buy: 2, free: 1 },
    options: [{ id: "basic", name: "Basic", enabled: true, priceCents: 2999, files: ["MP3"], terms: { streams: null }, deliveryDays: null, revisions: null, includes: [] }],
    counts: { plays: 3, likes: 1 },
  };
  const live = (reply: (fn: string) => { data: unknown; error: unknown }) => {
    const kit = mock();
    kit.state.rpcReply = reply;
    return { ...kit, repo: createLiveSandboxRepository({ client: kit.client, apiUrl: API }) };
  };

  it("maps a listing page and resolves preview links against the API", async () => {
    const { repo, calls } = live(() => ({ data: { items: [wireListing], nextCursor: "next" }, error: null }));
    const page = await repo.shop.listListings({ sellerId: USER, type: "beat", limit: 5 });
    expect(page.nextCursor).toBe("next");
    expect(page.items[0]).toMatchObject({ id: "l1", options: [{ id: "basic", priceCents: 2999 }], bulkDeal: { buy: 2, free: 1 } });
    expect(page.items[0].preview?.url).toBe(`${API}/storage/v1/object/authenticated/sandbox-audio/a.wav?bh_sig=2`);
    expect(calls.rpc.at(-1)).toEqual(["list_listings_v1", { seller_id: USER, listing_type: "beat", cursor: null, page_limit: 5 }]);
  });

  it("surfaces a refused listing by its reason and keeps the session", async () => {
    const { repo, calls } = live(() => ({ data: null, error: { code: "22023", message: "invalid_price" } }));
    const input = { id: "l1", type: "loop" as const, title: "x", artwork: wireListing.artwork, options: [] };
    await expect(repo.shop.saveListing(input, true)).rejects.toMatchObject({ name: "ListingInputError", reason: "invalid_price" });
    expect(calls.signOut).toBe(0);
  });

  it("maps a profile card, and the product on a post", async () => {
    const { repo } = live((fn) => ({ data: fn === "get_profile_v1"
      ? { id: USER, handle: "paper_kick", displayName: "Paper Kick", avatar: null, role: "producer", bio: "Hi", location: "", links: { spotify: "s" }, createdAt: "2026-01-01T00:00:00Z", counts: { posts: 2, listings: 1, followers: 5 } }
      : { items: [{ ...wireBeat, productId: "l1" }], nextCursor: null }, error: null }));
    expect(await repo.profiles.getProfile(USER)).toMatchObject({ bio: "Hi", links: { spotify: "s" }, counts: { posts: 2, followers: 5, plays: 0 } });
    expect((await repo.profiles.listProfilePosts(USER)).items[0].productId).toBe("l1");
  });
});

describe("live adapter: account deletion", () => {
  const credential = { appleUserId: "apple-1", identityToken: "id", nonce: "raw", authorizationCode: "code", fullName: null };
  const appleSession = (): LiveSession => ({ access_token: TOKEN, user: { id: USER, email: "a@example.com", identities: [{ provider: "apple", identity_data: { sub: "apple-1" } }] } });
  const deleted = (m: Mock) => m.calls.rpc.some(([fn]) => fn === "delete_account_v1");

  test("another Apple account is refused before it can sign in", async () => {
    const m = mock();
    m.state.session = appleSession();
    const redeem = jest.spyOn(m.client.auth, "signInWithIdToken");
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    expect(await codeOf(repo.auth.deleteAccount({ kind: "apple", credential: { ...credential, appleUserId: "apple-2" } }))).toMatchObject({ code: "wrong_account" });
    expect(redeem).not.toHaveBeenCalled();
    expect(deleted(m)).toBe(false);
  });

  test("a confirmation that ends in another account deletes nothing", async () => {
    const m = mock();
    m.state.session = appleSession();
    m.client.auth.signInWithIdToken = async () => { m.state.session = { access_token: TOKEN, user: { id: "someone-else" } }; return { error: null }; };
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    expect(await codeOf(repo.auth.deleteAccount({ kind: "apple", credential }))).toMatchObject({ code: "wrong_account" });
    expect(deleted(m)).toBe(false);
  });

  test("Apple being unreachable does not stop the deletion, and is reported", async () => {
    const m = mock();
    m.state.session = appleSession();
    m.client.functions.invoke = async () => { throw new TypeError("Network request failed"); };
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    expect(await repo.auth.deleteAccount({ kind: "apple", credential })).toEqual({ appleDisconnected: false });
    expect(deleted(m)).toBe(true);
  });

  test("a retry after a lost connection does not redeem the code twice", async () => {
    const m = mock();
    m.state.session = { access_token: TOKEN, user: { id: USER, email: "a@example.com" } };
    const redeem = jest.spyOn(m.client.auth, "verifyOtp");
    let failing = true;
    m.state.rpcReply = (fn) => (fn === "delete_account_v1" && failing ? { data: null, error: { message: "Network request failed" } } : { data: null, error: null });
    const repo = createLiveSandboxRepository({ client: m.client, apiUrl: API });
    expect(await codeOf(repo.auth.deleteAccount({ kind: "code", code: "123456" }))).toEqual({ code: "network", retryable: true });
    failing = false;
    expect(await repo.auth.deleteAccount({ kind: "code", code: "123456" })).toEqual({ appleDisconnected: null });
    expect(redeem).toHaveBeenCalledTimes(1);
  });
});

describe("live adapter: payments", () => {
  const answer = (status: number, body: unknown) => ({
    data: null, error: { message: "Edge Function returned a non-2xx status code", context: new Response(typeof body === "string" ? body : JSON.stringify(body), { status }) },
  });
  const setup = (reply: unknown) => {
    const m = mock();
    m.client.functions.invoke = jest.fn(async () => reply) as never;
    return { m, repo: createLiveSandboxRepository({ client: m.client, apiUrl: API }) };
  };
  const input = { items: [], clientKey: "k", licensee: "Cy", platform: "web", expectedCents: 0, returnTo: "beathub://" } as const;

  it("turns a refusal into its reason", async () => {
    const { repo } = setup(answer(409, { code: "listing_reserved" }));
    await expect(repo.commerce.checkout({ ...input, items: [] })).rejects.toMatchObject({ name: "CommerceError", reason: "listing_reserved" });
  });

  it.each([[502, { code: "unavailable" }], [404, { code: "NOT_FOUND", message: "Requested function was not found" }], [400, { code: "invalid_return" }], [413, "<html>"]])(
    "keeps the session when the payments function answers %s",
    async (status, body) => {
      const { m, repo } = setup(answer(status, body));
      expect(await codeOf(repo.commerce.confirm("o1", false))).toEqual({ code: "network", retryable: true });
      expect(m.calls.signOut).toBe(0);
    },
  );

  it("ends the session when access was revoked", async () => {
    const { m, repo } = setup(answer(403, { code: "revoked" }));
    expect(await codeOf(repo.commerce.payouts())).toMatchObject({ code: "revoked" });
    expect(m.calls.signOut).toBe(1);
  });

  it("only opens https payment pages and downloads from its own server", async () => {
    const page = setup({ data: { orderId: "o1", url: "javascript:alert(1)" }, error: null });
    expect(await codeOf(page.repo.commerce.checkout({ ...input, items: [] }))).toMatchObject({ code: "network" });
    const file = setup({ data: { path: "https://evil.test/x" }, error: null });
    expect(await codeOf(file.repo.commerce.download("i1", "f1"))).toMatchObject({ code: "network" });
    const own = setup({ data: { path: "/storage/v1/object/sign/x?token=1" }, error: null });
    expect(await own.repo.commerce.download("i1", "f1")).toBe(`${new URL(API).origin}/storage/v1/object/sign/x?token=1`);
  });
});
