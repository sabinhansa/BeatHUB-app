// Issue 33: the TikTok-like feed, the post hub and their PM pass/fail gates.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import React from "react";
import { AccessibilityInfo, FlatList, Text } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { FeedScreen } from "@/src/components/feed/FeedScreen";
import { ToastProvider } from "@/src/components/ToastProvider";
import type { Post } from "@/src/contracts/m1";
import { feedPlayer } from "@/src/feed/playback";
import { createFixtureSandboxRepository, FixtureScenario } from "@/src/repositories/fixtureSandboxRepository";
import { AppProvider } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

function SavedProbe() {
  const { savedPosts } = useData();
  return <Text testID="saved-probe">{savedPosts.map((beat) => beat.id).join(",")}</Text>;
}

interface MountOptions {
  failNext?: number;
  onOpenDetails?: (id: string) => void;
  focused?: boolean;
  onOpenProfile?: (id: string) => void;
  onRecord?: (beatId: string) => void;
}

function tree(scenario: FixtureScenario, options: MountOptions, posts?: Post[]) {
  const sandbox = createFixtureSandboxRepository({ scenario, failNext: options.failNext, posts });
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider>
        <DataProvider sandbox={sandbox}>
          <ToastProvider>
            <FeedScreen bottomInset={0} focused={options.focused ?? true} onOpenDetails={options.onOpenDetails} onOpenProfile={options.onOpenProfile} onRecord={options.onRecord ?? (() => undefined)} />
            <SavedProbe />
          </ToastProvider>
        </DataProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}

async function mount(scenario: FixtureScenario = { kind: "tester", profileId: "profile_cy" }, options: MountOptions = {}) {
  const utils = render(tree(scenario, options));
  // Flush the fixture repository promises before checking the loading state.
  await act(async () => {
    fireEvent(screen.getByTestId("artist-feed"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 760 } },
    });
  });
  await waitFor(() => expect(screen.queryByText("Loading the feed…")).toBeNull(), { timeout: 3000 });
  return utils;
}

/** The tab people are on. The other one is hidden, so queries skip it. */
const page = () => within(screen.getByTestId(/^feed-page-/));
const cards = () => screen.queryAllByTestId(/^feed-card-/);
const cardIds = () => cards().map((card) => String(card.props.testID).replace("feed-card-", ""));
const firstId = (kind: "beat" | "demo") => cardIds().find((id) => id.startsWith(`${kind}_fx`))!;
const surface = (id: string) => screen.getByTestId(`feed-surface-${id}`);
const isPlaying = (id: string) => surface(id).props.accessibilityState.selected === true;
const pager = () => page().UNSAFE_getAllByType(FlatList)[0];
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

export { metrics, tree, mount, cards, cardIds, firstId, surface, isPlaying, pager, hub, tap, doubleTap, hold, holdHandlers, likeCount, swipeTo, openHubWithMore, waitDismissed };
