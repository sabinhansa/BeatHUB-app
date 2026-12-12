import { act, renderHook, waitFor } from "@testing-library/react-native";
import React from "react";

import { createFixtureSandboxRepository } from "@/src/repositories/fixtureSandboxRepository";
import { SandboxAuth, SandboxRepository, SandboxRepositoryError } from "@/src/repositories/sandboxRepository";
import { AppProvider } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";

// A fixture-backed repository with a stub `auth`, so the cleanup in DataContext can be driven directly.
function build() {
  const base = createFixtureSandboxRepository({ scenario: { kind: "tester", profileId: "profile_ada" } });
  const signOut = jest.fn(async () => undefined);
  const hooks: { listPosts: SandboxRepository["listPosts"] } = { listPosts: base.listPosts };
  const auth = {
    signOut,
    verifyCode: jest.fn(async () => base.getSession()),
    mediaRequest: jest.fn(async () => ({ uri: "https://x/y", headers: { Authorization: "Bearer t" } })),
  } as unknown as SandboxAuth;
  const sandbox: SandboxRepository = { ...base, auth, listPosts: (lane, options) => hooks.listPosts(lane, options) };
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AppProvider>
      <DataProvider sandbox={sandbox}>{children}</DataProvider>
    </AppProvider>
  );
  return { ...renderHook(() => useData(), { wrapper }), signOut, hooks, base };
}

describe("DataContext access boundary with a live-style adapter", () => {
  test("logout clears cached posts, local saves and the session", async () => {
    const { result, signOut } = build();
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    let page!: Awaited<ReturnType<typeof result.current.listPosts>>;
    await act(async () => { page = await result.current.listPosts("beats", { limit: 3 }); });
    const beat = page.items[0];
    act(() => { result.current.savePost(beat.id); });
    expect(result.current.savedPosts.map((post) => post.id)).toContain(beat.id);

    await act(async () => { await result.current.sandboxAuth!.signOut(); });
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(result.current.sandboxSession).toEqual({ status: "signed_out" });
    expect(result.current.savedPosts).toEqual([]);
    // Local state for a previously cached id is gone, so a stale id cannot be re-saved.
    expect(result.current.savePost(beat.id)).toBe("not_a_beat");
  });

  test("a read that finishes after logout is dropped", async () => {
    const { result, hooks, base } = build();
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    let release!: () => void;
    hooks.listPosts = async (lane, options) => {
      await new Promise<void>((resolve) => { release = resolve; });
      return base.listPosts(lane, options);
    };
    const pending = result.current.listPosts("beats", { limit: 2 }).catch((cause) => cause);
    await act(async () => { await result.current.sandboxAuth!.signOut(); release(); });
    expect(await pending).toMatchObject({ code: "forbidden", retryable: false });
    expect(result.current.savedPosts).toEqual([]);
  });

  test("a revocation seen on a read ends the session and clears the cache", async () => {
    const { result, hooks } = build();
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    let page!: Awaited<ReturnType<typeof result.current.listPosts>>;
    await act(async () => { page = await result.current.listPosts("beats", { limit: 3 }); });
    act(() => { result.current.savePost(page.items[0].id); });
    hooks.listPosts = async () => { throw new SandboxRepositoryError("revoked"); };
    await act(async () => { await expect(result.current.listPosts("beats")).rejects.toMatchObject({ code: "revoked" }); });
    await waitFor(() => expect(result.current.sandboxSession).toEqual({ status: "denied", error: { code: "revoked", retryable: false } }));
    expect(result.current.savedPosts).toEqual([]);
  });

  test("a network failure is not treated as a denial", async () => {
    const { result, hooks } = build();
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    hooks.listPosts = async () => { throw new SandboxRepositoryError("network"); };
    await expect(result.current.listPosts("beats")).rejects.toMatchObject({ code: "network", retryable: true });
    expect(result.current.sandboxSession?.status).toBe("signed_in");
  });

  test("fixture adapters expose no auth and no media request", async () => {
    const sandbox = createFixtureSandboxRepository({ scenario: { kind: "tester", profileId: "profile_ada" } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AppProvider><DataProvider sandbox={sandbox}>{children}</DataProvider></AppProvider>
    );
    const { result } = renderHook(() => useData(), { wrapper });
    expect(result.current.sandboxAuth).toBeNull();
    expect(await result.current.mediaRequest({ path: "p", url: "/x", contentType: "audio/wav", bytes: 1, durationSec: 1 })).toBeNull();
  });
});
