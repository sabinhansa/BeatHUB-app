import { createLiveSandboxRepository, LiveClient, LiveSession } from "@/src/repositories/liveSandboxRepository";
import { createSecureSessionStorage } from "@/src/services/secureSessionStorage";
import { createLiveClient } from "@/src/services/supabaseClient";

const API = "https://sandbox.example.test";
const KEY = "beathub.sandbox.auth";
const A = "18000000-0000-4000-8000-00000000000a";
const B = "18000000-0000-4000-8000-00000000000b";

const jwt = (id: string) => `h.${Buffer.from(JSON.stringify({ sub: id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.s`;
const wireSession = (id: string) => ({
  access_token: jwt(id), refresh_token: `r-${id}`, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
});

/** A disposable SecureStore stand-in with a little latency, so interleavings are real. */
function fakeStore() {
  const map = new Map<string, string>();
  const state = { failDelete: false };
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));
  return {
    map, state,
    store: {
      getItemAsync: async (k: string) => { await tick(); return map.get(k) ?? null; },
      setItemAsync: async (k: string, v: string) => { await tick(); map.set(k, v); },
      deleteItemAsync: async (k: string) => { await tick(); if (state.failDelete) throw new Error("store locked"); map.delete(k); },
    },
  };
}

interface Net { logoutGate: Promise<void> | null; verifyGate: Promise<void> | null; logoutFails: boolean; log: string[]; denyRpc: string | null }

function setup() {
  const secure = fakeStore();
  const storage = createSecureSessionStorage(secure.store as never);
  const net: Net = { logoutGate: null, verifyGate: null, logoutFails: false, log: [], denyRpc: null };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const realFetch = global.fetch;
  global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/auth/v1/logout")) {
      net.log.push("logout:start");
      await net.logoutGate;
      if (net.logoutFails) throw new TypeError("Network request failed");
      net.log.push("logout:end");
      return new Response(null, { status: 204 });
    }
    if (url.includes("/auth/v1/verify")) {
      const email = JSON.parse(String(init?.body)).email as string;
      net.log.push(`verify:start:${email}`);
      await net.verifyGate;
      net.log.push(`verify:end:${email}`);
      return json(wireSession(email.startsWith("a") ? A : B));
    }
    if (url.includes("/rpc/sandbox_access_v1")) return json(net.denyRpc);
    if (url.includes("/rest/v1/profiles")) {
      return json({ id: A, handle: "tester_x", display_name: "Tester", avatar: null, role: "producer" });
    }
    return json({}, 404);
  }) as never;
  const client = createLiveClient({ url: API, publishableKey: "sb_publishable_test" }, storage);
  const repo = createLiveSandboxRepository({ client, apiUrl: API });
  const persisted = async () => {
    const raw = await storage.getItem(KEY);
    return raw ? (JSON.parse(raw) as { user: { id: string } }).user.id : null;
  };
  const gate = () => {
    let open!: () => void;
    const p = new Promise<void>((resolve) => { open = resolve; });
    return { p, open };
  };
  return { repo, secure, net, persisted, gate, restore: () => { global.fetch = realFetch; } };
}

const wait = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

describe("live auth transitions overlap (real Auth client, SecureStore wrapper)", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => { t = setup(); jest.spyOn(console, "error").mockImplementation(() => undefined); });
  afterEach(() => { t.restore(); jest.restoreAllMocks(); });

  it.each([["the same account", "a@example.test", A], ["a different account", "b@example.test", B]])(
    "a logout in flight finishes before a later login for %s persists",
    async (_label, email, id) => {
      await t.repo.auth.verifyCode("a@example.test", "123456");
      expect(await t.persisted()).toBe(A);
      const hold = t.gate();
      t.net.logoutGate = hold.p;
      t.net.log.length = 0;
      const out = t.repo.auth.signOut();
      await wait();
      const login = t.repo.auth.verifyCode(email, "123456");
      await wait();
      expect(t.net.log).toEqual(["logout:start"]); // the login has not reached the network
      hold.open();
      await out;
      const session = await login;
      expect(t.net.log).toEqual(["logout:start", "logout:end", `verify:start:${email}`, `verify:end:${email}`]);
      expect(session.status).toBe("signed_in");
      expect(await t.persisted()).toBe(id);
    },
  );

  it.each([["the same account", "a@example.test"], ["a different account", "b@example.test"]])(
    "a login in flight for %s does not survive an explicit logout requested after it",
    async (_label, email) => {
      await t.repo.auth.verifyCode("a@example.test", "123456");
      const hold = t.gate();
      t.net.verifyGate = hold.p;
      const login = t.repo.auth.verifyCode(email, "123456").catch((cause) => cause);
      await wait();
      const out = t.repo.auth.signOut();
      await wait();
      hold.open();
      await login;
      await out;
      expect(await t.persisted()).toBeNull();
      expect(await t.repo.getSession()).toEqual({ status: "signed_out" });
    },
  );

  it("a denial cleanup already running finishes before a later login persists, and the login survives", async () => {
    await t.repo.auth.verifyCode("a@example.test", "123456");
    const hold = t.gate();
    t.net.logoutGate = hold.p;
    t.net.denyRpc = "revoked";
    const denied = t.repo.getSession();
    await wait();
    expect(t.net.log).toContain("logout:start"); // cleanup is running
    t.net.denyRpc = null;
    const login = t.repo.auth.verifyCode("b@example.test", "123456");
    await wait();
    expect(t.net.log.filter((l) => l.startsWith("verify:start"))).toHaveLength(1); // only the first sign-in
    hold.open();
    expect(await denied).toMatchObject({ status: "denied" });
    expect((await login).status).toBe("signed_in");
    expect(await t.persisted()).toBe(B);
  });

  it("retires the session offline, and a store failure is retryable with the sign-out still usable", async () => {
    await t.repo.auth.verifyCode("a@example.test", "123456");
    t.net.logoutFails = true;
    t.secure.state.failDelete = true;
    await expect(t.repo.auth.signOut()).rejects.toMatchObject({ code: "network", retryable: true });
    expect(await t.persisted()).toBe(A);
    t.secure.state.failDelete = false;
    await expect(t.repo.auth.signOut()).resolves.toBeUndefined();
    expect(await t.persisted()).toBeNull();
    expect(await t.repo.getSession()).toEqual({ status: "signed_out" });
  });

  it("a later login after a failed offline sign-out works once the session is retired", async () => {
    await t.repo.auth.verifyCode("a@example.test", "123456");
    t.net.logoutFails = true;
    await t.repo.auth.signOut();
    expect(await t.persisted()).toBeNull();
    t.net.logoutFails = false;
    expect((await t.repo.auth.verifyCode("b@example.test", "123456")).status).toBe("signed_in");
    expect(await t.persisted()).toBe(B);
  });
});

describe("live adapter: retirement is confirmed by a trustworthy read", () => {
  const session: LiveSession = { access_token: "t", user: { id: A } };
  const client = (read: () => { data: { session: LiveSession | null } | null; error: unknown }): LiveClient => ({
    auth: {
      signInWithIdToken: async () => ({ error: null }),
      signInWithOtp: async () => ({ error: null }),
      verifyOtp: async () => ({ error: null }),
      getSession: async () => read() as never,
      signOut: async () => ({ error: null }),
    },
    functions: { invoke: async () => ({ data: null, error: null }) },
    rpc: async () => ({ data: null, error: null }),
    from: () => { throw new Error("unused"); },
  });

  it("surfaces a retryable failure when getSession errors with no session", async () => {
    const repo = createLiveSandboxRepository({ client: client(() => ({ data: { session: null }, error: { message: "storage unreadable" } })), apiUrl: API });
    await expect(repo.auth.signOut()).rejects.toMatchObject({ code: "network", retryable: true });
  });

  it("confirms retirement from an error-free read with no session", async () => {
    const repo = createLiveSandboxRepository({ client: client(() => ({ data: { session: null }, error: null })), apiUrl: API });
    await expect(repo.auth.signOut()).resolves.toBeUndefined();
  });

  it("fails when a session is still present after logout", async () => {
    const repo = createLiveSandboxRepository({ client: client(() => ({ data: { session }, error: null })), apiUrl: API });
    await expect(repo.auth.signOut()).rejects.toMatchObject({ code: "network" });
  });
});
