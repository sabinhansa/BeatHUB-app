// Issue 42: a denial whose local session removal cannot be confirmed is a retryable failure, the
// denial of the earlier session survives the retry, and a later OTP login works after success.
import { createLiveSandboxRepository, LiveClient, LiveSession } from "@/src/repositories/liveSandboxRepository";

const API = "https://sandbox.example.test";
const A = "18000000-0000-4000-8000-00000000000a";

function setup() {
  const state = {
    session: { access_token: "fixture-token", user: { id: A } } as LiveSession | null,
    verdict: "revoked" as string | null,
    readError: null as { message: string } | null,
    logoutFails: true,
    removeFails: true,
    accessChecks: 0,
    otp: null as null | "throw" | { error: { message: string; code?: string } },
  };
  const row = { id: A, handle: "cy_tester", display_name: "Cy", avatar: null, role: "artist" };
  const query: any = {
    select: () => query,
    eq: () => query,
    single: () => query,
    maybeSingle: () => query,
    then: (ok: (value: unknown) => unknown) => Promise.resolve({ data: row, error: null }).then(ok),
  };
  const client: LiveClient = {
    auth: {
      signInWithIdToken: async () => ({ error: null }),
      signInWithOtp: async () => ({ error: null }),
      verifyOtp: async () => {
        if (state.otp === "throw") throw new Error("Failed to fetch");
        if (state.otp) return state.otp;
        state.session = { access_token: "new-token", user: { id: A } };
        return { error: null };
      },
      getSession: async () => ({ data: { session: state.session }, error: null }),
      signOut: async () => {
        if (state.logoutFails) return { error: { message: "Failed to fetch" } };
        state.session = null;
        return { error: null };
      },
    },
    retireSession: async () => {
      if (state.removeFails) throw new Error("storage unavailable");
      state.session = null;
    },
    functions: { invoke: async () => ({ data: null, error: null }) },
    rpc: async (fn) => {
      if (fn === "sandbox_access_v1") { state.accessChecks += 1; return { data: state.verdict, error: null }; }
      return { data: null, error: state.readError };
    },
    from: () => ({ select: () => query, insert: () => query, update: () => query }),
  };
  return { state, repo: createLiveSandboxRepository({ client, apiUrl: API }) };
}

const REVOKED = { status: "denied", error: { code: "revoked", retryable: false } };

describe("denial cleanup (live adapter)", () => {
  test("logout and storage removal both fail: getSession is a retryable failure and the session is still stored", async () => {
    const { state, repo } = setup();
    await expect(repo.getSession()).rejects.toMatchObject({ code: "network", retryable: true });
    expect(state.session).not.toBeNull();
  });

  test("retry keeps the earlier denial even if the server verdict changed, then succeeds once removal works", async () => {
    const { state, repo } = setup();
    await expect(repo.getSession()).rejects.toMatchObject({ retryable: true });
    state.verdict = null; // a server that would now admit the account must not undo the denial
    await expect(repo.getSession()).rejects.toMatchObject({ code: "network", retryable: true });
    expect(state.accessChecks).toBe(1); // the retry repeated removal only
    state.removeFails = false;
    await expect(repo.getSession()).resolves.toEqual(REVOKED);
    expect(state.session).toBeNull();
    await expect(repo.getSession()).resolves.toEqual(REVOKED);
  });

  test("a denied read with failed removal is a retryable denial, and a retry serves nothing", async () => {
    const { state, repo } = setup();
    state.verdict = null;
    state.readError = { message: "forbidden" };
    await expect(repo.listPosts("beats")).rejects.toMatchObject({ code: "forbidden", retryable: true });
    state.readError = null; // the server would now answer, but the denial stands
    await expect(repo.listPosts("beats")).rejects.toMatchObject({ code: "forbidden", retryable: true });
    state.removeFails = false;
    await expect(repo.listPosts("beats")).rejects.toMatchObject({ code: "forbidden", retryable: false });
    expect(state.session).toBeNull();
  });

  test("a rejected or failed OTP keeps the unconfirmed denial and retries removal without a new access check", async () => {
    const { state, repo } = setup();
    await expect(repo.getSession()).rejects.toMatchObject({ retryable: true });
    state.verdict = null; // the server would now allow the account
    const original = state.session;
    for (const failure of [{ error: { message: "otp_expired", code: "otp_expired" } }, "throw"] as const) {
      state.otp = failure;
      await expect(repo.auth.verifyCode("cy@example.test", "000000")).rejects.toBeDefined();
      expect(state.session).toBe(original); // the old session was not replaced
      await expect(repo.getSession()).rejects.toMatchObject({ code: "network", retryable: true });
      await expect(repo.listPosts("beats")).rejects.toMatchObject({ code: "revoked", retryable: true });
    }
    expect(state.accessChecks).toBe(1);
    state.removeFails = false;
    await expect(repo.getSession()).resolves.toEqual(REVOKED);
    expect(state.session).toBeNull();
    expect(state.accessChecks).toBe(1);
    const cold = createLiveSandboxRepository({ client: setupClientReading(state), apiUrl: API });
    await expect(cold.getSession()).resolves.toEqual({ status: "signed_out" });
    state.otp = null;
    await expect(repo.auth.verifyCode("cy@example.test", "123456")).resolves.toMatchObject({ status: "signed_in" });
    expect(state.session).not.toBeNull();
  });

  test("successful retirement leaves a cold restore signed out, and a later OTP login proceeds", async () => {
    const { state, repo } = setup();
    state.logoutFails = false;
    await expect(repo.getSession()).resolves.toEqual(REVOKED);
    expect(state.session).toBeNull();
    // A cold restore reads the same storage: no session remains.
    const cold = createLiveSandboxRepository({ client: setupClientReading(state), apiUrl: API });
    await expect(cold.getSession()).resolves.toEqual({ status: "signed_out" });
    state.verdict = null;
    state.removeFails = false;
    await expect(repo.auth.verifyCode("cy@example.test", "123456")).resolves.toMatchObject({ status: "signed_in" });
    expect(state.session).not.toBeNull();
  });
});

function setupClientReading(state: { session: LiveSession | null }): LiveClient {
  return {
    auth: {
      signInWithIdToken: async () => ({ error: null }),
      signInWithOtp: async () => ({ error: null }),
      verifyOtp: async () => ({ error: null }),
      getSession: async () => ({ data: { session: state.session }, error: null }),
      signOut: async () => ({ error: null }),
    },
    functions: { invoke: async () => ({ data: null, error: null }) },
    rpc: async () => ({ data: null, error: null }),
    from: () => { throw new Error("unused"); },
  };
}
