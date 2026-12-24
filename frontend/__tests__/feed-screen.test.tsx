import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AccessibilityInfo, StyleSheet, TextStyle, ViewStyle } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import type { Post } from "@/src/contracts/m1";
import { createFixtureSandboxRepository } from "@/src/repositories/fixtureSandboxRepository";
import { ALL_MEDIA } from "@/src/media/catalog";
import { tree, mount, cards, cardIds, isPlaying, pager, hub, tap, swipeTo, openHubWithMore } from "./feedTestUtils";

describe("lanes", () => {
  test("two text tabs, Drops selected, with an underline and no box behind them", async () => {
    await mount();
    const lanes = screen.getAllByRole("tab");
    expect(lanes.map((lane) => lane.props.accessibilityLabel)).toEqual(["Drops", "Following"]);
    expect(screen.getByRole("tab", { name: "Drops" })).toHaveProp("accessibilityState", { selected: true });
    expect(screen.getByRole("tab", { name: "Following" })).toHaveProp("accessibilityState", { selected: false });
    for (const lane of lanes) {
      const label = within(lane).getByText(lane.props.accessibilityLabel);
      const size = (StyleSheet.flatten(label.props.style) as TextStyle).fontSize!;
      expect(size).toBeGreaterThanOrEqual(13);
      expect(size).toBeLessThanOrEqual(14);
      expect((StyleSheet.flatten(lane.props.style) as ViewStyle).backgroundColor).toBeUndefined();
    }
    expect((StyleSheet.flatten(screen.getByTestId("feed-lanes").props.style) as ViewStyle).backgroundColor).toBeUndefined();
  });

  test("Drops shows everyone's posts; Following only posts by followed profiles", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    expect(cardIds()[0]).toBe("demo_fx_05");
    expect(cardIds()[1]).toBe("beat_fx_24");

    // The demo user follows Eli, Bo and Dee out of the box (SEED_FOLLOWING).
    fireEvent.press(screen.getByRole("tab", { name: "Following" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Following" })).toHaveProp("accessibilityState", { selected: true }));
    // Following filters Drops on the client and keeps paging until every page is in.
    await waitFor(() => expect((pager().props.data as Post[]).length).toBeGreaterThan(10), { timeout: 5000 });
    const posts = pager().props.data as Post[];
    expect(new Set(posts.map((post) => post.author.id))).toEqual(new Set(["profile_eli", "profile_bo", "profile_dee"]));
    expect(cardIds()[0]).toBe("beat_fx_24"); // Eli's newest
  });

  test("Drops has at least 20 posts with media, most with a product; every owner clip and beat appears", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const repo = createFixtureSandboxRepository({ scenario: { kind: "tester", profileId: "profile_cy" } });
    const page = await repo.listPosts("for_you", { limit: 50 });
    expect(page.items.length).toBeGreaterThanOrEqual(20);
    expect(page.items.every((post) => !!post.media)).toBe(true);
    expect(page.items.filter((post) => post.productId).length).toBeGreaterThan(page.items.length / 2);
    const used = new Set(page.items.map((post) => post.media!.assetId));
    for (const asset of ALL_MEDIA) expect(used.has(asset.id)).toBe(true);
    expect(new Set(page.items.map((post) => post.author.id)).size).toBeGreaterThanOrEqual(6);
  });

  test("Following with nobody followed shows an empty state that leads back to Drops", async () => {
    render(tree({ kind: "tester", profileId: "profile_cy" }, {}, (await createFixtureSandboxRepository({ scenario: { kind: "tester", profileId: "profile_cy" } }).listPosts("for_you", { limit: 50 })).items.filter((post) => post.author.id === "profile_ada")));
    act(() => { fireEvent(screen.getByTestId("artist-feed"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 760 } } }); });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    fireEvent.press(screen.getByRole("tab", { name: "Following" }));
    await waitFor(() => expect(screen.getByText("No posts from people you follow")).toBeTruthy());
    fireEvent.press(screen.getByRole("button", { name: "Browse Drops" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Drops" })).toHaveProp("accessibilityState", { selected: true }));
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
  });

  test("the pager moves exactly one post per swipe and keeps a small render window", async () => {
    await mount();
    await waitFor(() => expect(screen.getByTestId("feed-pager")).toBeTruthy());
    const list = screen.getByTestId("feed-pager");
    expect(list).toHaveProp("pagingEnabled", true);
    // iOS (the test platform) pages by itself only while no snap interval is set.
    expect(list.props.snapToInterval).toBeUndefined();
    expect(list).toHaveProp("disableIntervalMomentum", true);
    expect(list).toHaveProp("windowSize", 3);
    expect(list.props.getItemLayout(null, 2)).toEqual({ length: 760, offset: 1520, index: 2 });
  });
});

describe("horizontal swipes: edge to Profile, middle between tabs", () => {
  /** One horizontal pan on the feed, starting at `x` (the screen is 390 wide). */
  const drag = (x: number, translationX: number, velocityX = 0) => fireGestureHandler(getByGestureTestId("feed-swipe"), [
    { state: State.BEGAN, x, translationX: 0 },
    { state: State.ACTIVE, x: x + translationX / 2, translationX: translationX / 2 },
    { state: State.END, x: x + translationX, translationX, velocityX },
  ]);
  const pan = (x: number, translationX: number, velocityX = 0) => act(() => drag(x, translationX, velocityX));
  const selected = (name: string) => screen.getByRole("tab", { name }).props.accessibilityState.selected;

  test("a left swipe in the middle moves Drops to Following, and a right swipe comes back", async () => {
    const toProfile = jest.fn();
    await mount(undefined, { onOpenProfile: toProfile });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    pan(200, -140);
    await waitFor(() => expect(selected("Following")).toBe(true));
    pan(150, 140);
    await waitFor(() => expect(selected("Drops")).toBe(true));
    expect(toProfile).not.toHaveBeenCalled();
  });

  test("swiping straight back returns to Drops, even before Following is drawn", async () => {
    await mount(undefined, { onOpenProfile: jest.fn() });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    act(() => { drag(200, -140); drag(150, 140); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
    expect(selected("Drops")).toBe(true);
  });

  test("a short, slow drag springs back without changing tab; a quick flick commits", async () => {
    await mount(undefined, { onOpenProfile: jest.fn() });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    pan(200, -40, -100);
    expect(selected("Drops")).toBe(true);
    pan(200, -40, -900);
    await waitFor(() => expect(selected("Following")).toBe(true));
  });

  test("a right swipe on Drops and a left swipe on Following lead nowhere", async () => {
    await mount(undefined, { onOpenProfile: jest.fn() });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    pan(150, 160);
    expect(selected("Drops")).toBe(true);
    fireEvent.press(screen.getByRole("tab", { name: "Following" }));
    await waitFor(() => expect(selected("Following")).toBe(true));
    pan(200, -160);
    expect(selected("Following")).toBe(true);
  });

  test("a left swipe from the right edge opens the active creator from either tab", async () => {
    jest.useFakeTimers();
    try {
      const toProfile = jest.fn();
      await mount(undefined, { onOpenProfile: toProfile });
      await waitFor(() => expect(cards().length).toBeGreaterThan(0));
      pan(380, -150);
      act(() => { jest.runOnlyPendingTimers(); });
      expect(toProfile).toHaveBeenCalledTimes(1);
      expect(toProfile).toHaveBeenCalledWith("profile_cy");
      expect(selected("Drops")).toBe(true);
      fireEvent.press(screen.getByRole("tab", { name: "Following" }));
      pan(370, -150);
      act(() => { jest.runOnlyPendingTimers(); });
      expect(toProfile).toHaveBeenCalledTimes(2);
      expect(toProfile).toHaveBeenLastCalledWith("profile_eli");
    } finally {
      jest.useRealTimers();
    }
  });

  test("after paging and pausing, a flick opens the visible creator even with motion enabled", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
    const open = jest.fn();
    await mount(undefined, { onOpenProfile: open });
    await waitFor(() => expect(cards().length).toBeGreaterThan(1));
    const post = pager().props.data[1] as Post;
    swipeTo(post);
    tap(post.id);
    expect(isPlaying(post.id)).toBe(false);
    pan(380, -40, -900);
    await waitFor(() => expect(open).toHaveBeenCalledWith(post.author.id));
    expect(open).toHaveBeenCalledTimes(1);
    expect(selected("Drops")).toBe(true);
  });

  test("without a Profile handler an edge swipe just changes tab", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    pan(380, -150);
    await waitFor(() => expect(selected("Following")).toBe(true));
  });

  test("the swipe stays off while the post hub is open and never reaches the scrub strip", async () => {
    await mount(undefined, { onOpenProfile: jest.fn() });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const config = (getByGestureTestId("feed-swipe") as unknown as { config: { enabled?: boolean; hitSlop?: { bottom?: number }; failOffsetYStart?: number; failOffsetYEnd?: number } }).config;
    expect(config.hitSlop?.bottom).toBeLessThan(0);
    expect(config.enabled).not.toBe(false);
    await openHubWithMore(cardIds()[0]);
    const open = (getByGestureTestId("feed-swipe") as unknown as { config: { enabled?: boolean } }).config;
    expect(open.enabled).toBe(false);
  });
});

describe("states and offline behaviour", () => {
  test("makes no network requests with sandbox configuration absent", async () => {
    const original = global.fetch;
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;
    try {
      await mount();
      await waitFor(() => expect(cards().length).toBeGreaterThan(0));
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      global.fetch = original;
    }
  });

  test("shows the retryable error and recovers", async () => {
    await mount({ kind: "tester", profileId: "profile_cy" }, { failNext: 3 });
    await waitFor(() => expect(screen.getByText("Can't reach the feed")).toBeTruthy());
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
  });

  test("denied testers see why, without a retry loop", async () => {
    await mount({ kind: "denied", code: "revoked" });
    await waitFor(() => expect(screen.getByText("Access revoked")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  test("an empty lane shows a short empty state and the tabs stay usable", async () => {
    render(tree({ kind: "tester", profileId: "profile_cy" }, {}, []));
    act(() => { fireEvent(screen.getByTestId("artist-feed"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 760 } } }); });
    await waitFor(() => expect(screen.getByText("Nothing here yet")).toBeTruthy());
    fireEvent.press(screen.getByRole("tab", { name: "Following" }));
    await waitFor(() => expect(screen.getByText("No posts from people you follow")).toBeTruthy());
  });
});
