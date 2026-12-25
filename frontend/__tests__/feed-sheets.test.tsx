import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import React from "react";
import { AccessibilityInfo, Modal, Share, StyleSheet, TextStyle } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { FeedScreen } from "@/src/components/feed/FeedScreen";
import { ToastProvider } from "@/src/components/ToastProvider";
import type { Post } from "@/src/contracts/m1";
import * as focus from "@/src/feed/focus";
import { feedPlayer } from "@/src/feed/playback";
import { createFixtureSandboxRepository } from "@/src/repositories/fixtureSandboxRepository";
import { AppProvider } from "@/src/store/AppContext";
import { DataProvider } from "@/src/store/DataContext";
import { metrics, mount, cards, cardIds, firstId, surface, pager, hub, tap, openHubWithMore, waitDismissed } from "./feedTestUtils";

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
    expect(screen.getByTestId("saved-probe")).toHaveTextContent(demo.kind === "demo" ? demo.beatId! : "");
  });

  test("Report asks for a reason once the hub has gone, then offers to block", async () => {
    await mount();
    await waitFor(() => expect(screen.getByTestId("feed-comments-beat_fx_24")).toBeTruthy());
    await openHubWithMore("beat_fx_24");
    fireEvent.press(screen.getByTestId("post-hub-report"));
    fireEvent.press(await screen.findByTestId("report-harassment"));
    expect(await screen.findByTestId("report-done")).toHaveTextContent(/Thanks for telling us/);
    fireEvent.press(screen.getByTestId("report-block"));
    // Their post leaves the feed at once.
    await waitFor(() => expect((pager().props.data as Post[]).some((post) => post.id === "beat_fx_24")).toBe(false));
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
