// Issue 42: the feed on a live session (fake live adapter): states, removed posts, ticket recovery.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/src/components/ToastProvider";
import { FeedScreen } from "@/src/components/feed/FeedScreen";
import { feedPlayer } from "@/src/feed/playback";
import { clearMediaCache } from "@/src/media/mediaCache";
import { AppProvider } from "@/src/store/AppContext";
import { DataProvider } from "@/src/store/DataContext";
import { createFakeLive, FakeLive } from "@/__tests__/support/fakeLive";

jest.mock("@/src/feed/expoAudioEngine", () => ({
  createExpoAudioEngine: () => ({ start: jest.fn(async () => undefined), stop: jest.fn() }),
}));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const ACCOUNTS = { "cy@example.com": { profileId: "profile_cy" } };

const { downloadAsync } = jest.requireMock("expo-file-system/legacy");
let ticketStatus = 200;
const answer = async (_url: string, uri: string) => ({ uri, status: ticketStatus });

beforeEach(() => {
  ticketStatus = 200;
  clearMediaCache();
  downloadAsync.mockReset();
  downloadAsync.mockImplementation(answer);
});

async function mount(fake: FakeLive) {
  const utils = render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider>
        <DataProvider sandbox={fake.repository}>
          <ToastProvider><FeedScreen bottomInset={0} /></ToastProvider>
        </DataProvider>
      </AppProvider>
    </SafeAreaProvider>,
  );
  act(() => { fireEvent(screen.getByTestId("artist-feed"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 760 } } }); });
  return utils;
}

const cardIds = () => screen.queryAllByTestId(/^feed-card-/).map((card) => String(card.props.testID).replace("feed-card-", ""));

describe("live feed", () => {
  test("loads the paged live feed and likes through the live repository", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    await mount(fake);
    await waitFor(() => expect(cardIds().length).toBeGreaterThan(0));
    const id = cardIds()[0];
    await act(async () => { fireEvent.press(screen.getByTestId(`feed-like-${id}`)); });
    await waitFor(() => expect(fake.calls.like).toEqual([id]));
  });

  test("an error shows a retry that reloads the feed", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    fake.failNext("listPosts", "network", 3);
    await mount(fake);
    await waitFor(() => expect(screen.getByTestId("feed-error")).toBeTruthy());
    await act(async () => { fireEvent.press(screen.getByTestId("feed-retry")); });
    await waitFor(() => expect(cardIds().length).toBeGreaterThan(0));
  });

  test("an expired ticket is renewed once and the preview resumes without any message", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    let asked = 0;
    downloadAsync.mockImplementation(async (_url: string, uri: string) => {
      asked += 1;
      return { uri, status: asked > 1 ? 200 : 403 }; // first ticket refused, the renewed one works
    });
    await mount(fake);
    await waitFor(() => expect(cardIds().length).toBeGreaterThan(0));
    await waitFor(() => expect(asked).toBeGreaterThanOrEqual(2));
    expect(screen.queryByTestId("feed-preview-issue")).toBeNull();
  });

  test("a ticket that stays refused shows one quiet line with Retry", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    ticketStatus = 403;
    await mount(fake);
    await waitFor(() => expect(screen.getByTestId("feed-preview-issue")).toBeTruthy());
    expect(screen.getByText("Preview unavailable.")).toBeTruthy();
    ticketStatus = 200;
    await act(async () => { fireEvent.press(screen.getByTestId("feed-preview-retry")); });
    await waitFor(() => expect(screen.queryByTestId("feed-preview-issue")).toBeNull());
  });

  test("a post the server removed disappears from the pager without a crash", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    ticketStatus = 403;
    await mount(fake);
    await waitFor(() => expect(cardIds().length).toBeGreaterThan(1));
    const [first, second] = cardIds();
    fake.remove(first);
    const retry = await screen.findByTestId("feed-preview-retry");
    await act(async () => { fireEvent.press(retry); });
    await waitFor(() => expect(cardIds()).not.toContain(first));
    expect(cardIds()).toContain(second);
  });

  test("the stand-in feed player still tracks the active post on live", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    await mount(fake);
    await waitFor(() => expect(feedPlayer.current()).not.toBeNull());
  });
});
