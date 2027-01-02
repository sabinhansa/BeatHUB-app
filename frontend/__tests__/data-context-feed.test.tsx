import { act, renderHook, waitFor } from "@testing-library/react-native";
import React from "react";

import { createFixtureSandboxRepository } from "@/src/repositories/fixtureSandboxRepository";
import { AppProvider } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";

function mount(profileId = "profile_cy") {
  const sandbox = createFixtureSandboxRepository({ scenario: { kind: "tester", profileId } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AppProvider><DataProvider sandbox={sandbox}>{children}</DataProvider></AppProvider>
  );
  return renderHook(() => useData(), { wrapper });
}

async function load(result: { current: ReturnType<typeof useData> }) {
  await waitFor(() => expect(result.current.sandboxSession?.status).toBe("signed_in"));
  let page!: Awaited<ReturnType<ReturnType<typeof useData>["listPosts"]>>;
  await act(async () => { page = await result.current.listPosts("for_you", { limit: 50 }); });
  return page;
}

describe("local feed actions in DataContext", () => {
  test("liking adds one to the visible count and unliking restores it, for beats and demos", async () => {
    const { result } = mount();
    const page = await load(result);
    for (const raw of [page.items.find((p) => p.kind === "beat")!, page.items.find((p) => p.kind === "demo")!]) {
      expect(result.current.withViewerState(raw).viewer.liked).toBe(false);
      act(() => result.current.setPostLiked(raw.id, true));
      const liked = result.current.withViewerState(raw);
      expect(liked.viewer.liked).toBe(true);
      expect(liked.counts.likes).toBe(raw.counts.likes + 1);
      act(() => result.current.setPostLiked(raw.id, false));
      expect(result.current.withViewerState(raw).counts.likes).toBe(raw.counts.likes);
    }
  });

  test("a like the tester already had is not counted twice", async () => {
    const { result } = mount("profile_bo");
    const page = await load(result);
    const demo = page.items.find((p) => p.id === "demo_fx_01")!;
    expect(demo.viewer.liked).toBe(true);
    act(() => result.current.setPostLiked(demo.id, true));
    expect(result.current.withViewerState(demo).counts.likes).toBe(demo.counts.likes);
    act(() => result.current.setPostLiked(demo.id, false));
    expect(result.current.withViewerState(demo).counts.likes).toBe(demo.counts.likes - 1);
  });

  test("saving a beat is idempotent and lists exactly one entry", async () => {
    const { result } = mount();
    const page = await load(result);
    const beat = page.items.find((p) => p.kind === "beat")!;
    let outcomes: string[] = [];
    act(() => { outcomes = [result.current.savePost(beat.id), result.current.savePost(beat.id)]; });
    expect(outcomes).toEqual(["saved", "already_saved"]);
    expect(result.current.savedPosts.map((p) => p.id)).toEqual([beat.id]);
    expect(result.current.withViewerState(beat).counts.saves).toBe(beat.counts.saves + 1);
    act(() => result.current.unsavePost(beat.id));
    expect(result.current.savedPosts).toEqual([]);
    expect(result.current.withViewerState(beat).counts.saves).toBe(beat.counts.saves);
  });

  test("a demo is never saved as a beat", async () => {
    const { result } = mount();
    const page = await load(result);
    const demo = page.items.find((p) => p.kind === "demo")!;
    let outcome = "";
    act(() => { outcome = result.current.savePost(demo.id); });
    expect(outcome).toBe("not_a_beat");
    expect(result.current.savedPosts).toEqual([]);
    expect(result.current.withViewerState(demo).viewer.saved).toBe(false);
  });

  test("saved beats list the newest save first and include seeded saves", async () => {
    const { result } = mount("profile_bo");
    const page = await load(result);
    const [first, second] = page.items.filter((p) => p.kind === "beat" && p.id !== "beat_fx_24");
    act(() => { result.current.savePost(first.id); result.current.savePost(second.id); });
    expect(result.current.savedPosts.map((p) => p.id)).toEqual([second.id, first.id, "beat_fx_24"]);
  });

  test("actions on posts that were never loaded are ignored", async () => {
    const { result } = mount();
    await load(result);
    act(() => { result.current.setPostLiked("beat_missing", true); });
    expect(result.current.savePost("beat_missing")).toBe("not_a_beat");
  });

  describe("post hub action contract (issue 33)", () => {
    test("saveFromPost saves a beat once, and a demo saves its source beat into the same collection", async () => {
      const { result } = mount();
      const page = await load(result);
      const demo = page.items.find((p) => p.kind === "demo" && p.beatId !== "beat_fx_24")!;
      expect(demo.kind).toBe("demo");
      const parentId = (demo.kind === "demo" && demo.beatId) || "";
      await act(async () => { await result.current.getPost(parentId); });

      let first!: ReturnType<typeof result.current.saveFromPost>;
      act(() => { first = result.current.saveFromPost("beat_fx_24"); });
      expect(first).toEqual({ outcome: "saved", beatId: "beat_fx_24" });
      act(() => { first = result.current.saveFromPost("beat_fx_24"); });
      expect(first).toEqual({ outcome: "already_saved", beatId: "beat_fx_24" });

      act(() => { first = result.current.saveFromPost(demo.id); });
      expect(first).toEqual({ outcome: "saved", beatId: parentId });
      act(() => { first = result.current.saveFromPost(demo.id); });
      expect(first.outcome).toBe("already_saved");

      expect(result.current.savedPosts.map((beat) => beat.id)).toEqual([parentId, "beat_fx_24"]);
    });

    test("saveFromPost refuses an unknown post", async () => {
      const { result } = mount();
      await load(result);
      expect(result.current.saveFromPost("nope")).toEqual({ outcome: "not_a_beat", beatId: null });
    });

    test("a report is remembered, and a block hides that person's posts until it is lifted", async () => {
      const { result } = mount();
      const page = await load(result);
      const id = page.items[0].id;
      expect(result.current.isReported(id)).toBe(false);
      await act(() => result.current.reportContent({ type: "post", id }, "spam"));
      expect(result.current.isReported(id)).toBe(true);

      const { author } = page.items[0];
      const theirs = page.items.filter((post) => post.author.id === author.id).map((post) => post.id);
      await act(() => result.current.setBlocked(author, true));
      expect([...result.current.removedPostIds].sort()).toEqual([...theirs].sort());
      expect(result.current.blockedPeople.map((person) => person.handle)).toEqual([author.handle]);
      await act(() => result.current.setBlocked(author, false));
      expect(result.current.removedPostIds.size).toBe(0);
    });
  });
});
