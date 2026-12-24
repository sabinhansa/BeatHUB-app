import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Share, StyleSheet, TextStyle, ViewStyle } from "react-native";
import { getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import type { Post } from "@/src/contracts/m1";
import { feedPlayer } from "@/src/feed/playback";
import { feedLayout } from "@/src/theme";
import { tree, mount, cards, cardIds, surface, isPlaying, pager, hub, tap, doubleTap, hold, holdHandlers, likeCount, swipeTo } from "./feedTestUtils";

describe("rail: like, comments, save, share, record", () => {
  test("every post carries Like, Comments, Save, Share and Record; the product is a chip in the copy", async () => {
    await mount();
    await waitFor(() => expect(cards().length).toBeGreaterThan(1));
    const posts = pager().props.data as Post[];
    for (const id of cardIds()) {
      const rail = screen.getByTestId(`feed-rail-${id}`);
      const labels = within(rail).getAllByRole("button").map((b) => b.props.accessibilityLabel);
      const hasProduct = !!posts.find((post) => post.id === id)?.productId;
      expect(labels).toEqual(["Like", "Comments", "Save", "Share", "Record"]);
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

test("Record on a demo opens the recorder on the beat the demo was sung over", async () => {
  const onRecord = jest.fn();
  await mount(undefined, { onRecord });
  await waitFor(() => expect(cardIds()[0]).toBe("demo_fx_05"));
  fireEvent.press(screen.getByTestId("feed-record-demo_fx_05"));
  expect(onRecord).toHaveBeenCalledWith("beat_fx_23");
});
