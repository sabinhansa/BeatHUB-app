import { renderHook, waitFor } from "@testing-library/react-native";
import React from "react";

import { createFixtureSandboxRepository, FixtureScenario } from "@/src/repositories/fixtureSandboxRepository";
import { AppProvider } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";

function mount(scenario: FixtureScenario, failNext = 0) {
  const sandbox = createFixtureSandboxRepository({ scenario, failNext });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AppProvider>
      <DataProvider sandbox={sandbox}>{children}</DataProvider>
    </AppProvider>
  );
  return renderHook(() => useData(), { wrapper });
}

describe("DataContext sandbox adapter", () => {
  test("exposes the signed-in session and paged reads from the injected adapter", async () => {
    const { result } = mount({ kind: "tester", profileId: "profile_bo" });
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    const page = await result.current.listPosts("beats", { limit: 5 });
    expect(page.items).toHaveLength(5);
    expect(page.nextCursor).not.toBeNull();
    expect((await result.current.getPost("beat_fx_24")).viewer.saved).toBe(true);
  });

  test("exposes denied and signed-out states and refuses reads", async () => {
    const denied = mount({ kind: "denied", code: "revoked" });
    await waitFor(() => expect(denied.result.current.sandboxSession).toEqual({ status: "denied", error: { code: "revoked", retryable: false } }));
    await expect(denied.result.current.listPosts("beats")).rejects.toMatchObject({ code: "revoked" });

    const out = mount({ kind: "signed_out" });
    await waitFor(() => expect(out.result.current.sandboxSession).toEqual({ status: "signed_out" }));
    await expect(out.result.current.listDemosForBeat("beat_fx_24")).rejects.toMatchObject({ code: "forbidden" });
  });

  test("retries transient network failures transparently", async () => {
    const { result } = mount({ kind: "tester", profileId: "profile_ada" }, 2);
    await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
    expect((await result.current.listPosts("demos")).items.length).toBeGreaterThan(0);
  });
});
