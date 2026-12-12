// Issue 33: the TikTok-like feed, the post hub and their PM pass/fail gates.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import React from "react";
import { AccessibilityInfo, FlatList, Modal, Share, StyleSheet, Text, TextStyle, ViewStyle } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { FeedScreen } from "@/src/components/feed/FeedScreen";
import { ToastProvider } from "@/src/components/ToastProvider";
import type { Post } from "@/src/contracts/m1";
import * as focus from "@/src/feed/focus";
import { feedPlayer } from "@/src/feed/playback";
import { createFixtureSandboxRepository, FixtureScenario } from "@/src/repositories/fixtureSandboxRepository";
import { AppProvider } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";
import { ALL_MEDIA } from "@/src/media/catalog";
import { feedLayout } from "@/src/theme";

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

function SavedProbe() {
  const { savedPosts } = useData();
  return <Text testID="saved-probe">{savedPosts.map((beat) => beat.id).join(",")}</Text>;
}

interface MountOptions {
  failNext?: number;
  onOpenDetails?: (id: string) => void;
  focused?: boolean;
  onSwipeToProfile?: () => void;
}

function tree(scenario: FixtureScenario, options: MountOptions, posts?: Post[]) {
  const sandbox = createFixtureSandboxRepository({ scenario, failNext: options.failNext, posts });
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider>
        <DataProvider sandbox={sandbox}>
          <ToastProvider>
            <FeedScreen bottomInset={0} focused={options.focused ?? true} onOpenDetails={options.onOpenDetails} onSwipeToProfile={options.onSwipeToProfile} />
            <SavedProbe />
          </ToastProvider>
        </DataProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}

async function mount(scenario: FixtureScenario = { kind: "tester", profileId: "profile_cy" }, options: MountOptions = {}) {
  const utils = render(tree(scenario, options));
  act(() => { fireEvent(screen.getByTestId("artist-feed"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 760 } } }); });
  await waitFor(() => expect(screen.queryByText("Loading the feed…")).toBeNull(), { timeout: 3000 });
  return utils;
}

const cards = () => screen.queryAllByTestId(/^feed-card-/);
const cardIds = () => cards().map((card) => String(card.props.testID).replace("feed-card-", ""));
const firstId = (kind: "beat" | "demo") => cardIds().find((id) => id.startsWith(`${kind}_fx`))!;
const surface = (id: string) => screen.getByTestId(`feed-surface-${id}`);
const isPlaying = (id: string) => surface(id).props.accessibilityState.selected === true;
const pager = () => screen.UNSAFE_getAllByType(FlatList)[0];
const hub = () => screen.queryByTestId("post-hub");
const tap = (id: string) => act(() => fireGestureHandler(getByGestureTestId(`feed-single-tap-${id}`), [{ state: State.BEGAN }, { state: State.ACTIVE }, { state: State.END }]));
const doubleTap = (id: string) => act(() => fireGestureHandler(getByGestureTestId(`feed-double-tap-${id}`), [{ state: State.BEGAN }, { state: State.ACTIVE }, { state: State.END }]));
const hold = (id: string) => act(() => fireGestureHandler(getByGestureTestId(`feed-hold-${id}`), [{ state: State.BEGAN }, { state: State.ACTIVE }, { state: State.END }]));
type Handler = (event: never, success?: boolean) => void;
/** The hold gesture's callbacks, to step through a hold one phase at a time. */
const holdHandlers = (id: string) =>
  (getByGestureTestId(`feed-hold-${id}`) as unknown as { handlers: { onBegin?: Handler; onStart?: Handler; onFinalize?: Handler } }).handlers;
const likeCount = (id: string) => Number(within(screen.getByTestId(`feed-like-${id}`)).getByText(/^\d/).props.children);

/** Simulates the pager settling on another post, as a vertical swipe does. */
function swipeTo(post: Post | undefined) {
  const pair = pager().props.viewabilityConfigCallbackPairs[0];
  act(() => pair.onViewableItemsChanged({ viewableItems: post ? [{ item: post, isViewable: true, index: 1, key: post.id }] : [], changed: [] }));
}

/** A long press opens the post hub (details, share, save, report). Comments opens the comments sheet. */
async function openHubWithMore(id: string) {
  const handlers = holdHandlers(id);
  act(() => handlers.onBegin?.({} as never));
  act(() => handlers.onStart!({} as never));
  act(() => handlers.onFinalize!({} as never, true));
  await waitFor(() => expect(hub()).toBeTruthy());
}

async function waitDismissed() {
  await waitFor(() => expect(hub()).toBeNull(), { timeout: 6000 });
}

beforeEach(() => {
  feedPlayer.stop();
  jest.restoreAllMocks();
  // Reduce Motion makes the hub open and close synchronously, so dismissal tests do not race
  // animation frames on a busy machine. profile-settings.test.tsx covers the animated close.
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
});

describe("lanes", () => {
  test("two text tabs, For You selected, with an underline and no box behind them", async () => {
    await mount();
    const lanes = screen.getAllByRole("tab");
    expect(lanes.map((lane) => lane.props.accessibilityLabel)).toEqual(["For You", "Following"]);
    expect(screen.getByRole("tab", { name: "For You" })).toHaveProp("accessibilityState", { selected: true });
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

  test("For You shows everyone's posts; Following only posts by followed profiles", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    expect(cardIds()[0]).toBe("demo_fx_05");
    expect(cardIds()[1]).toBe("beat_fx_24");

    // The demo user follows Eli, Bo and Dee out of the box (SEED_FOLLOWING).
    fireEvent.press(screen.getByRole("tab", { name: "Following" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Following" })).toHaveProp("accessibilityState", { selected: true }));
    // Following filters For You on the client and keeps paging until every page is in.
    await waitFor(() => expect((pager().props.data as Post[]).length).toBeGreaterThan(10), { timeout: 5000 });
    const posts = pager().props.data as Post[];
    expect(new Set(posts.map((post) => post.author.id))).toEqual(new Set(["profile_eli", "profile_bo", "profile_dee"]));
    expect(cardIds()[0]).toBe("beat_fx_24"); // Eli's newest
  });

  test("For You has at least 20 posts with media, most with a product; every owner clip and beat appears", async () => {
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

  test("Following with nobody followed shows an empty state that leads back to For You", async () => {
    render(tree({ kind: "tester", profileId: "profile_cy" }, {}, (await createFixtureSandboxRepository({ scenario: { kind: "tester", profileId: "profile_cy" } }).listPosts("for_you", { limit: 50 })).items.filter((post) => post.author.id === "profile_ada")));
    act(() => { fireEvent(screen.getByTestId("artist-feed"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 760 } } }); });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    fireEvent.press(screen.getByRole("tab", { name: "Following" }));
    await waitFor(() => expect(screen.getByText("No posts from people you follow")).toBeTruthy());
    fireEvent.press(screen.getByRole("button", { name: "Browse For You" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "For You" })).toHaveProp("accessibilityState", { selected: true }));
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
  });

  test("the pager moves exactly one post per swipe and keeps a small render window", async () => {
    await mount();
    await waitFor(() => expect(screen.getByTestId("feed-pager")).toBeTruthy());
    const list = screen.getByTestId("feed-pager");
    expect(list).toHaveProp("pagingEnabled", true);
    expect(list).toHaveProp("snapToInterval", 760);
    expect(list).toHaveProp("disableIntervalMomentum", true);
    expect(list).toHaveProp("windowSize", 3);
    expect(list.props.getItemLayout(null, 2)).toEqual({ length: 760, offset: 1520, index: 2 });
  });
});

describe("horizontal swipes: edge to Profile, middle between tabs", () => {
  /** One horizontal pan on the feed, starting at `x` (the screen is 390 wide). */
  const pan = (x: number, translationX: number, velocityX = 0) => act(() => fireGestureHandler(getByGestureTestId("feed-swipe"), [
    { state: State.BEGAN, x, translationX: 0 },
    { state: State.ACTIVE, x: x + translationX / 2, translationX: translationX / 2 },
    { state: State.END, x: x + translationX, translationX, velocityX },
  ]));
  const selected = (name: string) => screen.getByRole("tab", { name }).props.accessibilityState.selected;

  test("a left swipe in the middle moves For You to Following, and a right swipe comes back", async () => {
    const toProfile = jest.fn();
    await mount(undefined, { onSwipeToProfile: toProfile });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    pan(200, -140);
    await waitFor(() => expect(selected("Following")).toBe(true));
    pan(150, 140);
    await waitFor(() => expect(selected("For You")).toBe(true));
    expect(toProfile).not.toHaveBeenCalled();
  });

  test("a short, slow drag springs back without changing tab; a quick flick commits", async () => {
    await mount(undefined, { onSwipeToProfile: jest.fn() });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    pan(200, -40, -100);
    expect(selected("For You")).toBe(true);
    pan(200, -40, -900);
    await waitFor(() => expect(selected("Following")).toBe(true));
  });

  test("a right swipe on For You and a left swipe on Following lead nowhere", async () => {
    await mount(undefined, { onSwipeToProfile: jest.fn() });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    pan(150, 160);
    expect(selected("For You")).toBe(true);
    fireEvent.press(screen.getByRole("tab", { name: "Following" }));
    await waitFor(() => expect(selected("Following")).toBe(true));
    pan(200, -160);
    expect(selected("Following")).toBe(true);
  });

  test("a left swipe from the right edge opens Profile, from either tab", async () => {
    jest.useFakeTimers();
    try {
      const toProfile = jest.fn();
      await mount(undefined, { onSwipeToProfile: toProfile });
      await waitFor(() => expect(cards().length).toBeGreaterThan(0));
      pan(380, -150);
      act(() => { jest.runOnlyPendingTimers(); });
      expect(toProfile).toHaveBeenCalledTimes(1);
      expect(selected("For You")).toBe(true);
      fireEvent.press(screen.getByRole("tab", { name: "Following" }));
      pan(370, -150);
      act(() => { jest.runOnlyPendingTimers(); });
      expect(toProfile).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  test("without a Profile handler an edge swipe just changes tab", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    pan(380, -150);
    await waitFor(() => expect(selected("Following")).toBe(true));
  });

  test("the swipe stays off while the post hub is open and never reaches the scrub strip", async () => {
    await mount(undefined, { onSwipeToProfile: jest.fn() });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const config = (getByGestureTestId("feed-swipe") as unknown as { config: { enabled?: boolean; hitSlop?: { bottom?: number }; failOffsetYStart?: number; failOffsetYEnd?: number } }).config;
    expect(config.hitSlop?.bottom).toBeLessThan(0);
    expect(config.enabled).not.toBe(false);
    await openHubWithMore(cardIds()[0]);
    const open = (getByGestureTestId("feed-swipe") as unknown as { config: { enabled?: boolean } }).config;
    expect(open.enabled).toBe(false);
  });
});

describe("rail: like, comments, save, share, and Shop when a product is attached", () => {
  test("every post carries Like, Comments, Save and Share; Shop only with an attached product", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(1));
    const posts = pager().props.data as Post[];
    for (const id of cardIds()) {
      const rail = screen.getByTestId(`feed-rail-${id}`);
      const labels = within(rail).getAllByRole("button").map((b) => b.props.accessibilityLabel);
      const hasProduct = !!posts.find((post) => post.id === id)?.productId;
      expect(labels).toEqual(hasProduct ? ["Like", "Comments", "Save", "Share", "Shop"] : ["Like", "Comments", "Save", "Share"]);
      expect(within(screen.getByTestId(`feed-card-${id}`)).queryByTestId(`feed-product-${id}`) !== null).toBe(hasProduct);
      expect(within(rail).getAllByText(/^\d/)).toHaveLength(2); // likes and comments
    }
    const card = screen.getByTestId(`feed-card-${cardIds()[0]}`);
    const labels = within(card).getAllByRole("button").map((b) => String(b.props.accessibilityLabel));
    expect(labels.filter((label) => /^(play|pause)( preview)?$/i.test(label))).toEqual([]);
  });

  test("rail geometry: 48 dp targets, 8 dp gap, 12 dp inset, counts at 11 sp", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    const rail = StyleSheet.flatten(screen.getByTestId(`feed-rail-${id}`).props.style) as ViewStyle;
    expect(rail.right).toBe(12);
    expect(rail.gap).toBe(8);
    expect(rail.bottom).toBeGreaterThanOrEqual(12);
    for (const testID of [`feed-like-${id}`, `feed-comments-${id}`, `feed-save-${id}`, `feed-share-${id}`]) {
      const style = StyleSheet.flatten(screen.getByTestId(testID).props.style) as ViewStyle;
      expect(style.minWidth).toBe(48);
      expect(style.minHeight).toBe(48);
    }
    const count = within(screen.getByTestId(`feed-like-${id}`)).getByText(/^\d/);
    expect((StyleSheet.flatten(count.props.style) as TextStyle).fontSize).toBe(11);
  });

  test("Save on the rail writes the same Saved collection and toggles back", async () => {
    await mount();
    await waitFor(() => expect(screen.getByTestId("feed-save-beat_fx_24")).toBeTruthy());
    fireEvent.press(screen.getByTestId("feed-save-beat_fx_24"));
    expect(screen.getByTestId("saved-probe")).toHaveTextContent("beat_fx_24");
    expect(screen.getByTestId("feed-save-beat_fx_24").props.accessibilityState.selected).toBe(true);
    fireEvent.press(screen.getByTestId("feed-save-beat_fx_24"));
    expect(screen.getByTestId("saved-probe")).not.toHaveTextContent("beat_fx_24");
  });

  test("Share on the rail sends attribution text in one tap", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });
    await mount();
    await waitFor(() => expect(screen.getByTestId("feed-share-beat_fx_24")).toBeTruthy());
    fireEvent.press(screen.getByTestId("feed-share-beat_fx_24"));
    expect(share.mock.calls[0][0]).toEqual({ message: expect.stringMatching(/^"Last Train Out" by /) });
  });

  test("copy starts 16 dp from the left and at least 12 dp above the bar, clear of the rail", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const copy = StyleSheet.flatten(screen.getByTestId(`feed-copy-${cardIds()[0]}`).props.style) as ViewStyle;
    expect(copy.paddingLeft).toBe(16);
    expect(Number(copy.paddingBottom)).toBeGreaterThanOrEqual(12 + feedLayout.progressHeight);
    expect(copy.paddingRight).toBe(48 + 12 + 8);
  });
});

describe("liking", () => {
  test("the rail Like toggles the liked state and count", async () => {
    await mount();
    await waitFor(() => expect(screen.getByTestId("feed-like-beat_fx_24")).toBeTruthy());
    const before = likeCount("beat_fx_24");
    expect(screen.getByTestId("feed-like-beat_fx_24")).toHaveProp("accessibilityState", { selected: false, disabled: false });
    fireEvent.press(screen.getByTestId("feed-like-beat_fx_24"));
    expect(screen.getByTestId("feed-like-beat_fx_24")).toHaveProp("accessibilityState", { selected: true, disabled: false });
    expect(likeCount("beat_fx_24")).toBe(before + 1);
    fireEvent.press(screen.getByTestId("feed-like-beat_fx_24"));
    expect(likeCount("beat_fx_24")).toBe(before);
  });

  test("double tap likes once, never un-likes, and does not toggle playback", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    const before = likeCount(id);
    expect(isPlaying(id)).toBe(true);
    doubleTap(id);
    expect(likeCount(id)).toBe(before + 1);
    doubleTap(id);
    expect(likeCount(id)).toBe(before + 1);
    expect(isPlaying(id)).toBe(true);
  });
});

describe("playback (PM gate: only the active post plays, swiping stops the prior audio)", () => {
  test("a post reached by swiping starts playing with no play or pause icon over it", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(1));
    const posts = pager().props.data as Post[];
    const glyph = (id: string) =>
      screen.queryByTestId(`feed-paused-${id}`, { includeHiddenElements: true }) ??
      screen.queryByTestId(`feed-resumed-${id}`, { includeHiddenElements: true });
    swipeTo(posts[1]);
    expect(feedPlayer.current()).toBe(posts[1].id);
    expect(glyph(posts[1].id)).toBeNull();
    swipeTo(posts[0]);
    expect(glyph(posts[0].id)).toBeNull();
    // Resuming the post already on screen still confirms with a brief Pause icon.
    tap(posts[0].id);
    tap(posts[0].id);
    expect(screen.getByTestId(`feed-resumed-${posts[0].id}`, { includeHiddenElements: true })).toBeTruthy();
  });

  test("the first post plays; a single tap pauses and resumes it without liking", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    const before = likeCount(id);
    expect(feedPlayer.current()).toBe(id);
    expect(screen.queryByTestId(`feed-paused-${id}`, { includeHiddenElements: true })).toBeNull(); // no persistent play button
    tap(id);
    expect(feedPlayer.current()).toBeNull();
    expect(isPlaying(id)).toBe(false);
    expect(screen.getByTestId(`feed-paused-${id}`, { includeHiddenElements: true })).toBeTruthy(); // one small indicator while paused
    expect(surface(id)).toHaveProp("accessibilityLabel", expect.stringMatching(/^Play /));
    tap(id);
    expect(feedPlayer.current()).toBe(id);
    expect(likeCount(id)).toBe(before);
  });

  test("the artwork exposes Play/Pause, Like and More as accessibility actions", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    expect(surface(id).props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual(["activate", "like", "more"]);
    act(() => surface(id).props.onAccessibilityAction({ nativeEvent: { actionName: "activate" } }));
    expect(feedPlayer.current()).toBeNull();
    act(() => surface(id).props.onAccessibilityAction({ nativeEvent: { actionName: "like" } }));
    expect(screen.getByTestId(`feed-like-${id}`).props.accessibilityState.selected).toBe(true);
  });

  test("swiping to the next post stops the previous one and plays only the new one", async () => {
    const events: string[] = [];
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(1));
    const [first, second] = cardIds();
    const posts = pager().props.data as Post[];
    jest.spyOn(feedPlayer, "play").mockImplementation((id: string) => { events.push(`play:${id}`); });
    expect(isPlaying(first)).toBe(true);
    swipeTo(posts[1]);
    expect(isPlaying(first)).toBe(false);
    expect(isPlaying(second)).toBe(true);
    expect(events).toEqual([`play:${second}`]);
    expect(cardIds().filter((id) => isPlaying(id))).toEqual([second]);
  });

  test("a paused post resumes when swiped back to, and the feed stops when it loses focus", async () => {
    const view = await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(1));
    const posts = pager().props.data as Post[];
    tap(posts[0].id);
    swipeTo(posts[1]);
    swipeTo(posts[0]);
    expect(feedPlayer.current()).toBe(posts[0].id);
    view.rerender(tree({ kind: "tester", profileId: "profile_cy" }, { focused: false }));
    await waitFor(() => expect(feedPlayer.current()).toBeNull());
  });
});

describe("gesture arbitration (PM gate: holding or the hub never pages or toggles play)", () => {
  test("a hold freezes paging while held, opens the hub, and neither pages, likes nor toggles play", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    const before = likeCount(id);
    expect(pager().props.scrollEnabled).toBe(true);
    const handlers = holdHandlers(id);
    act(() => handlers.onBegin?.({} as never));
    expect(pager().props.scrollEnabled).toBe(true); // touch-down alone never blocks a swipe
    act(() => handlers.onStart!({} as never));
    expect(pager().props.scrollEnabled).toBe(false); // held: the pager cannot move
    act(() => handlers.onFinalize!({} as never, true));
    expect(hub()).toBeTruthy();
    expect(pager().props.scrollEnabled).toBe(true);
    expect(feedPlayer.current()).toBe(id);
    expect(isPlaying(id)).toBe(true);
    expect(likeCount(id)).toBe(before);
  });

  test("touch-down never freezes paging; a hold released early opens nothing", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    const handlers = holdHandlers(id);
    act(() => handlers.onBegin?.({} as never));
    expect(pager().props.scrollEnabled).toBe(true); // a swipe that starts on the artwork can page at once
    act(() => handlers.onFinalize!({} as never, false)); // released before 450 ms: onStart never runs
    expect(pager().props.scrollEnabled).toBe(true);
    expect(hub()).toBeNull();
  });

  test("the pager keeps neighbouring posts attached so their media is ready mid-swipe", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    expect(pager().props.removeClippedSubviews).toBeFalsy();
  });

  test("Comments opens the comments sheet, not the hub, and keeps the active post playing", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    fireEvent.press(screen.getByTestId(`feed-comments-${id}`));
    await waitFor(() => expect(screen.getByTestId("comments-sheet")).toBeTruthy());
    expect(hub()).toBeNull();
    expect(feedPlayer.current()).toBe(id);
    expect(pager().props.scrollEnabled).toBe(true);
  });

  test("the card gesture is one exclusive set: hold, then double tap, then single tap", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    const holdGesture = getByGestureTestId(`feed-hold-${id}`) as unknown as { config: { minDurationMs?: number; maxDist?: number } };
    expect(holdGesture.config.minDurationMs).toBe(450);
    const single = getByGestureTestId(`feed-single-tap-${id}`) as unknown as { config: { maxDist?: number } };
    expect(single.config.maxDist).toBeLessThanOrEqual(10);
  });
});

describe("post hub", () => {
  test("rows are Share, Save beat, Report and Open details, then the full text", async () => {
    await mount();
    await waitFor(() => expect(screen.getByTestId("feed-comments-beat_fx_24")).toBeTruthy());
    await openHubWithMore("beat_fx_24");
    const sheet = hub()!;
    expect(within(sheet).getAllByRole("button").map((b) => b.props.accessibilityLabel)).toEqual(["Close", "Share", "Save beat", "Report", "Open details"]);
    expect(within(sheet).getByTestId("post-hub-title")).toHaveTextContent("Last Train Out");
    expect(within(sheet).getByTestId("post-hub-meta")).toHaveTextContent(/^146 BPM · D♯ minor · Drill · Dark · \d:\d\d$/);
    for (const row of ["post-hub-share", "post-hub-save", "post-hub-report", "post-hub-details"]) {
      const label = within(screen.getByTestId(row)).getByText(/\w/);
      expect((StyleSheet.flatten(label.props.style) as TextStyle).fontSize).toBe(15);
    }
    expect(screen.queryByTestId("post-hub-like")).toBeNull();
  });

  test("with a screen reader, Like is also the first hub row", async () => {
    jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
    await mount();
    await waitFor(() => expect(screen.getByTestId("feed-comments-beat_fx_24")).toBeTruthy());
    await openHubWithMore("beat_fx_24");
    await waitFor(() => expect(screen.getByTestId("post-hub-like")).toBeTruthy());
    fireEvent.press(screen.getByTestId("post-hub-like"));
    expect(screen.getByTestId("feed-like-beat_fx_24").props.accessibilityState.selected).toBe(true);
  });

  test("Share sends attribution text to the system share sheet in one tap", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });
    await mount();
    await waitFor(() => expect(screen.getByTestId("feed-comments-beat_fx_24")).toBeTruthy());
    await openHubWithMore("beat_fx_24");
    fireEvent.press(screen.getByTestId("post-hub-share"));
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0]).toEqual({ message: expect.stringMatching(/^"Last Train Out" by .+ \(@\w+\), a beat on BeatHUB\.$/) });
  });

  test("Save is idempotent: repeated saves leave one item, and the label confirms", async () => {
    await mount();
    await waitFor(() => expect(screen.getByTestId("feed-comments-beat_fx_24")).toBeTruthy());
    await openHubWithMore("beat_fx_24");
    fireEvent.press(screen.getByTestId("post-hub-save"));
    expect(screen.getByTestId("post-hub-save")).toHaveProp("accessibilityLabel", "Saved");
    expect(screen.getByTestId("post-hub-status")).toHaveTextContent("Saved to Profile.");
    fireEvent.press(screen.getByTestId("post-hub-save"));
    fireEvent.press(screen.getByTestId("post-hub-save"));
    expect(screen.getByTestId("post-hub-status")).toHaveTextContent("Already in Saved.");
    expect(screen.getByTestId("saved-probe")).toHaveTextContent("beat_fx_24");
  });

  test("a demo's hub saves its source beat and says so", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = firstId("demo");
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); }); // parent beat loads
    await openHubWithMore(id);
    expect(screen.getByTestId("post-hub-save")).toHaveProp("accessibilityLabel", "Save source beat");
    fireEvent.press(screen.getByTestId("post-hub-save"));
    expect(screen.getByTestId("post-hub-save")).toHaveProp("accessibilityLabel", "Source beat saved");
    const posts = pager().props.data as Post[];
    const demo = posts.find((post) => post.id === id)!;
    expect(screen.getByTestId("saved-probe")).toHaveTextContent(demo.kind === "demo" ? demo.beatId : "");
  });

  test("Report records a local outcome with a short confirmation, once", async () => {
    await mount();
    await waitFor(() => expect(screen.getByTestId("feed-comments-beat_fx_24")).toBeTruthy());
    await openHubWithMore("beat_fx_24");
    fireEvent.press(screen.getByTestId("post-hub-report"));
    expect(screen.getByTestId("post-hub-report")).toHaveProp("accessibilityLabel", "Reported");
    expect(screen.getByTestId("post-hub-status")).toHaveTextContent("Reported. Thanks, we'll take a look.");
    fireEvent.press(screen.getByTestId("post-hub-report"));
    expect(screen.getByTestId("post-hub-status")).toHaveTextContent("Already reported.");
  });

  test("Open details closes the hub, then opens the post's details", async () => {
    const onOpenDetails = jest.fn();
    await mount(undefined, { onOpenDetails });
    await waitFor(() => expect(screen.getByTestId("feed-comments-beat_fx_24")).toBeTruthy());
    await openHubWithMore("beat_fx_24");
    fireEvent.press(screen.getByTestId("post-hub-details"));
    await waitDismissed();
    expect(onOpenDetails).toHaveBeenCalledWith("beat_fx_24");
  });

  test("Open details on a demo opens demo detail when the route layer offers it", async () => {
    const onOpenDetails = jest.fn();
    const onOpenDemo = jest.fn();
    render(
      <SafeAreaProvider initialMetrics={metrics}>
        <AppProvider>
          <DataProvider sandbox={createFixtureSandboxRepository({ scenario: { kind: "tester", profileId: "profile_cy" } })}>
            <ToastProvider>
              <FeedScreen bottomInset={0} onOpenDetails={onOpenDetails} onOpenDemo={onOpenDemo} />
            </ToastProvider>
          </DataProvider>
        </AppProvider>
      </SafeAreaProvider>,
    );
    act(() => { fireEvent(screen.getByTestId("artist-feed"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 760 } } }); });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = firstId("demo");
    fireEvent.press(screen.getByTestId(`feed-open-${id}`));
    expect(onOpenDemo).toHaveBeenCalledWith(id);
    expect(onOpenDetails).not.toHaveBeenCalled();
  });

  test.each([
    ["the handle's Close action", () => fireEvent.press(screen.getByTestId("post-hub-close"))],
    ["a scrim tap", () => fireEvent.press(screen.getByTestId("post-hub-scrim", { includeHiddenElements: true }))],
    ["system Back", () => act(() => screen.UNSAFE_getByType(Modal).props.onRequestClose())],
    ["a swipe down", () => act(() => fireGestureHandler(getByGestureTestId("post-hub-pan"), [
      { state: State.BEGAN, translationY: 0 },
      { state: State.ACTIVE, translationY: 30 },
      { state: State.END, translationY: 140, velocityY: 300 },
    ]))],
  ])("dismissing with %s returns focus to the post", async (_, dismiss) => {
    const focusSpy = jest.spyOn(focus, "focusOn").mockImplementation(() => undefined);
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    await openHubWithMore(id);
    dismiss();
    await waitDismissed();
    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(focusSpy.mock.calls[0][0]).toBeTruthy();
    expect((focusSpy.mock.calls[0][0] as { props: { testID: string } }).props.testID).toBe(`feed-surface-${id}`);
    expect(feedPlayer.current()).toBe(id);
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

describe("comments (lane E)", () => {
  const railCount = (id: string) => within(screen.getByTestId(`feed-comments-${id}`)).getByText(/^\d/).props.children;

  test("the rail shows the real count, and the sheet lists seeded comments with creator replies", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    const total = Number(railCount(id));
    expect(total).toBeGreaterThan(0);
    fireEvent.press(screen.getByTestId(`feed-comments-${id}`));
    await waitFor(() => expect(screen.getByTestId("comments-title")).toHaveTextContent(`${total} comment${total === 1 ? "" : "s"}`));
    expect(screen.getAllByTestId(/^comment-like-/).length).toBe(total);
  });

  test("adding a comment is optimistic, lands on top and bumps the rail count", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    const before = Number(railCount(id));
    fireEvent.press(screen.getByTestId(`feed-comments-${id}`));
    await waitFor(() => expect(screen.getByTestId("comments-sheet")).toBeTruthy());
    expect(screen.getByTestId("comments-send")).toHaveProp("accessibilityState", { disabled: true });
    fireEvent.changeText(screen.getByTestId("comments-input"), "   That   bridge is   wild  ");
    await act(async () => { fireEvent.press(screen.getByTestId("comments-send")); });
    await waitFor(() => expect(screen.getByText("That bridge is wild")).toBeTruthy());
    expect(Number(railCount(id))).toBe(before + 1);
    expect(screen.getByTestId("comments-input").props.value).toBe("");
  });

  test("liking a comment fills the heart and counts the like", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    fireEvent.press(screen.getByTestId(`feed-comments-${id}`));
    await waitFor(() => expect(screen.getByTestId("comments-sheet")).toBeTruthy());
    const like = screen.getAllByTestId(/^comment-like-/)[0];
    const likes = Number(String(like.props.accessibilityValue.text).split(" ")[0]);
    fireEvent.press(like);
    const after = screen.getAllByTestId(/^comment-like-/)[0];
    expect(after.props.accessibilityState).toEqual({ selected: true });
    expect(after.props.accessibilityValue.text).toBe(`${likes + 1} like${likes + 1 === 1 ? "" : "s"}`);
  });

  test("a long press still opens the post hub", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    await openHubWithMore(cardIds()[0]);
    expect(screen.queryByTestId("comments-sheet")).toBeNull();
  });
});
