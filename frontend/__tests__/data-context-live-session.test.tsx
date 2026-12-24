import { act, renderHook, waitFor } from "@testing-library/react-native";
import React from "react";

import { SandboxRepositoryError } from "@/src/repositories/sandboxRepository";
import { feedPlayer } from "@/src/feed/playback";
import { AppProvider } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";
import { createFakeLive, FakeLive, GOOD_CODE } from "@/__tests__/support/fakeLive";

const ACCOUNTS = {
  "cy@example.com": { profileId: "profile_cy" },
  "dex@example.com": { profileId: "profile_dex" },
  "bo@example.com": { profileId: "profile_bo" },
  "gone@example.com": { profileId: "profile_dee", verdict: "revoked" as const },
};

function mount(fake: FakeLive) {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AppProvider><DataProvider sandbox={fake.repository}>{children}</DataProvider></AppProvider>
  );
  return renderHook(() => useData(), { wrapper });
}

async function firstBeat(result: ReturnType<typeof mount>["result"]) {
  let page!: Awaited<ReturnType<typeof result.current.listPosts>>;
  await act(async () => { page = await result.current.listPosts("beats", { limit: 4 }); });
  return page.items[0];
}

describe("session restore", () => {
  test("a stored valid session restores to signed_in without any sign-in call", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const { result } = mount(fake);
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    expect(fake.calls.requestCode).toEqual([]);
    expect(fake.calls.verifyCode).toEqual([]);
  });

  test("a revoked stored session resolves to denied with the mapped code", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "gone@example.com" });
    const { result } = mount(fake);
    await waitFor(() => expect(result.current.sandboxSession).toEqual({ status: "denied", error: { code: "revoked", retryable: false } }));
  });

  test("an offline restore reports network and recovers with restoreSession", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    fake.failNext("getSession", "network");
    const { result } = mount(fake);
    await waitFor(() => expect(result.current.sandboxSession).toEqual({ status: "denied", error: { code: "network", retryable: true } }));
    await act(async () => { await result.current.restoreSession(); });
    expect(result.current.sandboxSession?.status).toBe("signed_in");
  });

  test("an admitted account without a profile is flagged as profile pending until it creates one", async () => {
    const fake = createFakeLive({ "new@example.com": { profileId: null } }, { startSignedInAs: "new@example.com" });
    const { result } = mount(fake);
    await waitFor(() => expect(result.current.sandboxSession).toEqual({ status: "signed_out" }));
    await waitFor(() => expect(result.current.profilePending).toBe(true));
    await act(async () => {
      await result.current.sandboxAuth!.createProfile({ handle: "fresh_tester", displayName: "Fresh", role: "producer", avatar: null });
    });
    expect(result.current.profilePending).toBe(false);
    expect(result.current.sandboxSession).toMatchObject({ status: "signed_in", profile: { handle: "fresh_tester", role: "producer" } });
  });
});

describe("sign-out and account switching", () => {
  test("sign-out clears cached posts, likes and saves, and silences playback", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const { result } = mount(fake);
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    const beat = await firstBeat(result);
    act(() => { result.current.savePost(beat.id); result.current.setPostLiked(beat.id, true); });
    feedPlayer.play(beat.id);
    await waitFor(() => expect(fake.calls.save).toEqual([beat.id]));

    await act(async () => { await result.current.sandboxAuth!.signOut(); });
    expect(fake.calls.signOut).toBe(1);
    expect(feedPlayer.current()).toBeNull();
    expect(result.current.sandboxSession).toEqual({ status: "signed_out" });
    expect(result.current.savedPosts).toEqual([]);
    expect(result.current.withViewerState(beat).viewer).toEqual(beat.viewer); // the like override is gone
    expect(result.current.savePost(beat.id)).toBe("not_a_beat");
  });

  test("a second account on the same device never sees the first account's likes or saves", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const { result } = mount(fake);
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    const beat = await firstBeat(result);
    act(() => { result.current.savePost(beat.id); result.current.setPostLiked(beat.id, true); });
    await waitFor(() => expect(fake.calls.like).toEqual([beat.id]));
    await waitFor(() => expect(result.current.savedPosts.map((post) => post.id)).toContain(beat.id));

    await act(async () => { await result.current.sandboxAuth!.signOut(); });
    await act(async () => { await result.current.sandboxAuth!.verifyCode("dex@example.com", GOOD_CODE); });
    expect(result.current.sandboxSession).toMatchObject({ status: "signed_in", profile: { id: "profile_dex" } });
    await waitFor(() => expect(result.current.savedPosts).toEqual([]));

    const again = await firstBeat(result);
    expect(again.id).toBe(beat.id);
    expect(result.current.withViewerState(again).viewer).toEqual({ liked: false, saved: false });
    expect(result.current.savedPosts).toEqual([]);
  });

  test("a revocation seen on a reaction ends the session and clears the cache", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const { result } = mount(fake);
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    const beat = await firstBeat(result);
    fake.failNext("like", "revoked");
    act(() => { result.current.setPostLiked(beat.id, true); });
    await waitFor(() => expect(result.current.sandboxSession).toEqual({ status: "denied", error: { code: "revoked", retryable: false } }));
    expect(result.current.savedPosts).toEqual([]);
  });
});

describe("delayed work from a previous account", () => {
  function deferred<Value>() {
    let resolve!: (value: Value) => void;
    let reject!: (cause: unknown) => void;
    const promise = new Promise<Value>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  }
  function mountWith(repository: ReturnType<typeof createFakeLive>["repository"]) {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AppProvider><DataProvider sandbox={repository}>{children}</DataProvider></AppProvider>
    );
    return renderHook(() => useData(), { wrapper });
  }
  async function switchToDex(result: ReturnType<typeof mount>["result"]) {
    await act(async () => { await result.current.sandboxAuth!.signOut(); });
    await act(async () => { await result.current.sandboxAuth!.verifyCode("dex@example.com", GOOD_CODE); });
    expect(result.current.sandboxSession).toMatchObject({ status: "signed_in", profile: { id: "profile_dex" } });
  }

  test("a pending feed denial for account A leaves account B signed in", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const slow = deferred<never>();
    let calls = 0;
    const repository = { ...fake.repository, listPosts: (...args: Parameters<typeof fake.repository.listPosts>) => (calls++ === 0 ? slow.promise : fake.repository.listPosts(...args)) };
    const { result } = mountWith(repository);
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    let outcome: unknown;
    act(() => { result.current.listPosts("beats").catch((cause) => { outcome = cause; }); });
    await switchToDex(result);
    await act(async () => { slow.reject(new SandboxRepositoryError("revoked")); await slow.promise.catch(() => undefined); });
    await waitFor(() => expect(outcome).toBeInstanceOf(SandboxRepositoryError));
    expect(result.current.sandboxSession).toMatchObject({ status: "signed_in", profile: { id: "profile_dex" } });
    await act(async () => { await result.current.listPosts("beats"); });
    expect(result.current.sandboxSession?.status).toBe("signed_in");
  });

  test("a retry of account A's like that fails after B signs in never writes under B", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const first = deferred<never>();
    let attempts = 0;
    const reactions = { ...fake.repository.reactions!, likePost: (id: string) => { attempts += 1; return attempts === 1 ? first.promise : fake.repository.reactions!.likePost(id); } };
    const { result } = mountWith({ ...fake.repository, reactions });
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    const beat = await firstBeat(result);
    act(() => { result.current.setPostLiked(beat.id, true); });
    await waitFor(() => expect(attempts).toBe(1));
    await switchToDex(result);
    await act(async () => { first.reject(new SandboxRepositoryError("network")); await first.promise.catch(() => undefined); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(attempts).toBe(1); // the retry was fenced off
    expect(fake.calls.like).toEqual([]);
    const again = await firstBeat(result);
    expect(result.current.withViewerState(again).viewer.liked).toBe(false);
    expect(result.current.sandboxSession?.status).toBe("signed_in");
  });

  test("a leftover writer for A does not swallow B's like on the same post", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const first = deferred<never>();
    let attempts = 0;
    const reactions = { ...fake.repository.reactions!, likePost: (id: string) => { attempts += 1; return attempts === 1 ? first.promise : fake.repository.reactions!.likePost(id); } };
    const { result } = mountWith({ ...fake.repository, reactions });
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    const beat = await firstBeat(result);
    act(() => { result.current.setPostLiked(beat.id, true); });
    await waitFor(() => expect(attempts).toBe(1));
    await switchToDex(result);
    const again = await firstBeat(result);
    act(() => { result.current.setPostLiked(again.id, true); });
    await waitFor(() => expect(fake.calls.like).toEqual([beat.id]));
    await waitFor(() => expect(result.current.withViewerState(again).viewer.liked).toBe(true));
    first.resolve(undefined as never);
  });

  test("a restore that resolves after a newer sign-in does not replace it", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const slow = deferred<Awaited<ReturnType<typeof fake.repository.getSession>>>();
    let calls = 0;
    const repository = { ...fake.repository, getSession: () => (calls++ === 0 ? slow.promise : fake.repository.getSession()) };
    const { result } = mountWith(repository);
    await act(async () => { await result.current.sandboxAuth!.verifyCode("dex@example.com", GOOD_CODE); });
    expect(result.current.sandboxSession).toMatchObject({ status: "signed_in", profile: { id: "profile_dex" } });
    await act(async () => { slow.resolve({ status: "signed_out" }); await slow.promise; });
    expect(result.current.sandboxSession).toMatchObject({ status: "signed_in", profile: { id: "profile_dex" } });
  });

  test("a restore that fails after a newer sign-in does not publish its network error", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const slow = deferred<never>();
    let calls = 0;
    const repository = { ...fake.repository, getSession: () => (calls++ === 0 ? slow.promise : fake.repository.getSession()) };
    const { result } = mountWith(repository);
    await act(async () => { await result.current.sandboxAuth!.verifyCode("dex@example.com", GOOD_CODE); });
    await act(async () => { slow.reject(new SandboxRepositoryError("network")); await slow.promise.catch(() => undefined); });
    expect(result.current.sandboxSession).toMatchObject({ status: "signed_in", profile: { id: "profile_dex" } });
  });

  test("a manual restore that outlives a sign-out leaves the signed-out state alone", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const slow = deferred<Awaited<ReturnType<typeof fake.repository.getSession>>>();
    let calls = 0;
    const repository = { ...fake.repository, getSession: () => (calls++ === 1 ? slow.promise : fake.repository.getSession()) };
    const { result } = mountWith(repository);
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    let pending!: Promise<void>;
    act(() => { pending = result.current.restoreSession(); });
    await act(async () => { await result.current.sandboxAuth!.signOut(); });
    await act(async () => { slow.resolve({ status: "denied", error: { code: "revoked", retryable: false } }); await pending; });
    expect(result.current.sandboxSession).toEqual({ status: "signed_out" });
  });

  test("a sign-in of the same account stays authoritative when the old session's completion arrives late", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const slow = deferred<Awaited<ReturnType<typeof fake.repository.getSession>>>();
    let calls = 0;
    const repository = { ...fake.repository, getSession: () => (calls++ === 0 ? slow.promise : fake.repository.getSession()) };
    const { result } = mountWith(repository);
    await act(async () => { await result.current.sandboxAuth!.signOut(); });
    await act(async () => { await result.current.sandboxAuth!.verifyCode("cy@example.com", GOOD_CODE); });
    await act(async () => { slow.resolve({ status: "denied", error: { code: "revoked", retryable: false } }); await slow.promise; });
    expect(result.current.sandboxSession).toMatchObject({ status: "signed_in", profile: { id: "profile_cy" } });
  });

  test("a revocation of the current session still ends it", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const { result } = mount(fake);
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    fake.failNext("listPosts", "revoked");
    await act(async () => { await result.current.listPosts("beats").catch(() => undefined); });
    expect(result.current.sandboxSession).toEqual({ status: "denied", error: { code: "revoked", retryable: false } });
  });
});

describe("live likes, saves and removed posts", () => {
  async function ready(fake: FakeLive) {
    const view = mount(fake);
    await waitFor(() => expect(view.result.current.sandboxSession?.status).toBe("signed_in"));
    return view;
  }

  test("like writes once, shows the server's counts and is idempotent for repeats", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const { result } = await ready(fake);
    const beat = await firstBeat(result);
    const before = result.current.withViewerState(beat).counts.likes;
    act(() => { result.current.setPostLiked(beat.id, true); result.current.setPostLiked(beat.id, true); });
    await waitFor(() => expect(fake.calls.like.length).toBeGreaterThanOrEqual(1));
    await waitFor(() => expect(result.current.withViewerState(beat)).toMatchObject({ viewer: { liked: true } }));
    expect(fake.calls.like).toEqual([beat.id]); // the repeat did not write again
    expect(result.current.withViewerState(beat).counts.likes).toBe(before + 1);
    act(() => { result.current.setPostLiked(beat.id, false); });
    await waitFor(() => expect(fake.calls.unlike).toEqual([beat.id]));
    await waitFor(() => expect(result.current.withViewerState(beat).counts.likes).toBe(before));
  });

  test("rapid like then unlike settles on the last wanted state", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const { result } = await ready(fake);
    const beat = await firstBeat(result);
    act(() => { result.current.setPostLiked(beat.id, true); });
    act(() => { result.current.setPostLiked(beat.id, false); });
    await waitFor(() => expect(result.current.withViewerState(beat).viewer.liked).toBe(false));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(result.current.withViewerState(beat).viewer.liked).toBe(false);
  });

  test("a failed like rolls back and reports once", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const { result } = await ready(fake);
    const beat = await firstBeat(result);
    const failed = jest.fn();
    fake.failNext("like", "network", 3); // withRetry gives a network error three tries
    act(() => { result.current.setPostLiked(beat.id, true, failed); });
    await waitFor(() => expect(failed).toHaveBeenCalledTimes(1));
    expect(result.current.withViewerState(beat).viewer.liked).toBe(false);
  });

  test("save and unsave go to the server, once per change, and Saved reflects them", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const { result } = await ready(fake);
    const beat = await firstBeat(result);
    let outcomes: string[] = [];
    act(() => { outcomes = [result.current.savePost(beat.id), result.current.savePost(beat.id)]; });
    expect(outcomes).toEqual(["saved", "already_saved"]);
    await waitFor(() => expect(fake.calls.save).toEqual([beat.id]));
    expect(result.current.savedPosts.map((post) => post.id)).toContain(beat.id);
    act(() => { result.current.unsavePost(beat.id); });
    await waitFor(() => expect(fake.calls.unsave).toEqual([beat.id]));
    expect(result.current.savedPosts.map((post) => post.id)).not.toContain(beat.id);
  });

  test("the account's saved beats load when the session starts", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "bo@example.com" });
    const { result } = await ready(fake);
    await waitFor(() => expect(fake.calls.listSaved).toBe(1));
    await waitFor(() => expect(result.current.savedPosts.map((post) => post.id)).toEqual(["beat_fx_24"]));
  });

  test("a post the server no longer returns is dropped without an error", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const { result } = await ready(fake);
    const beat = await firstBeat(result);
    fake.remove(beat.id);
    act(() => { result.current.setPostLiked(beat.id, true); });
    await waitFor(() => expect(result.current.removedPostIds.has(beat.id)).toBe(true));
    expect(result.current.sandboxSession?.status).toBe("signed_in");
  });

  test("reports and blocks go to the server, and a failed one leaves nothing behind", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const { result } = await ready(fake);
    const beat = await firstBeat(result);
    await act(() => result.current.reportContent({ type: "post", id: beat.id }, "hate"));
    expect(fake.calls.report).toEqual([["post", beat.id, "hate"]]);
    expect(result.current.isReported(beat.id)).toBe(true);
    fake.failNext("block", "network", 3);
    await act(() => expect(result.current.setBlocked(beat.author, true)).rejects.toMatchObject({ code: "network" }));
    expect(result.current.isBlocked(beat.author.id)).toBe(false);
    await act(() => result.current.setBlocked(beat.author, true));
    expect(fake.calls.block).toEqual([[beat.author.id, true]]);
    await act(() => result.current.refreshBlocked());
    expect(result.current.isBlocked(beat.author.id)).toBe(true);

    const other = (await result.current.listPosts("beats", { limit: 4 })).items[1];
    fake.failNext("report", "not_found");
    await act(() => expect(result.current.reportContent({ type: "post", id: other.id }, "spam")).rejects.toMatchObject({ code: "not_found" }));
    expect(result.current.isReported(other.id)).toBe(false);
    expect(result.current.removedPostIds.has(other.id)).toBe(true);
  });
});

describe("fixture adapters keep their local behaviour", () => {
  test("no reactions or moderation seam: likes and saves stay in memory, no sign-in state is pending", async () => {
    const { createFixtureSandboxRepository } = jest.requireActual("@/src/repositories/fixtureSandboxRepository") as typeof import("@/src/repositories/fixtureSandboxRepository");
    const sandbox = createFixtureSandboxRepository({ scenario: { kind: "tester", profileId: "profile_ada" } });
    expect(sandbox.reactions).toBeUndefined();
    expect(sandbox.moderation).toBeUndefined();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AppProvider><DataProvider sandbox={sandbox}>{children}</DataProvider></AppProvider>
    );
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    const page = await result.current.listPosts("beats", { limit: 2 });
    act(() => { result.current.setPostLiked(page.items[0].id, true); });
    expect(result.current.withViewerState(page.items[0]).viewer.liked).toBe(true);
    expect(result.current.sandboxAuth).toBeNull();
    expect(result.current.profilePending).toBe(false);
  });
});
