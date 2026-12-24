// docs/feed.md: follows, comments, the two feeds, shares and search on a live session (fake server).
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { AppState, Share } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { LiveSessionBridge } from "@/src/auth/LiveSessionBridge";
import { FeedScreen } from "@/src/components/feed/FeedScreen";
import { SearchScreen } from "@/src/components/search/SearchScreen";
import type { CommentThreadRecord } from "@/src/contracts/social";
import { ContentRejectedError, SandboxRepositoryError } from "@/src/repositories/sandboxRepository";
import { ToastProvider } from "@/src/components/ToastProvider";
import { AppProvider } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";
import { createFakeLive } from "@/__tests__/support/fakeLive";
import { FakeSocial, withFakeSocial } from "@/__tests__/support/fakeSocial";

/** Moves the preview player to a new position, as a device does while it plays. */
let mockMove: (seconds: number) => void;
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: jest.fn(), push: jest.fn() }), usePathname: () => "/", useSegments: () => [] }));
jest.mock("@/src/feed/expoAudioEngine", () => {
  const { createEmitter } = jest.requireActual("@/src/feed/clock");
  const emitter = createEmitter();
  mockMove = emitter.emit;
  const clock = { getDuration: () => 30, getTime: () => 0, subscribe: emitter.subscribe, hold: () => undefined, seek: () => undefined };
  return { createExpoAudioEngine: () => ({ start: async () => undefined, stop: () => undefined, clock }) };
});
const realFetch = global.fetch;
beforeEach(() => { global.fetch = jest.fn(async () => ({ ok: true, status: 206 }) as Response) as unknown as typeof fetch; });
afterEach(() => jest.restoreAllMocks());
afterAll(() => { global.fetch = realFetch; });

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const VIEWER = "profile_cy";
const network = () => new SandboxRepositoryError("network");

type Data = ReturnType<typeof useData>;
let data: Data;
function Probe() { data = useData(); return null; }

const server = (seed?: Parameters<typeof withFakeSocial>[2]) =>
  withFakeSocial(createFakeLive({ "cy@example.com": { profileId: VIEWER } }, { startSignedInAs: "cy@example.com" }).repository, VIEWER, seed);

async function mount(fake: FakeSocial, children: React.ReactNode) {
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider><DataProvider sandbox={fake.repository}><LiveSessionBridge /><Probe /><ToastProvider>{children}</ToastProvider></DataProvider></AppProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(data.sandboxSession?.status).toBe("signed_in"));
  await act(async () => undefined);
}

const search = { onBack: jest.fn(), onOpenPost: jest.fn(), onOpenProfile: jest.fn() };
const cards = () => screen.queryAllByTestId(/^feed-card-/).map((card) => String(card.props.testID).replace("feed-card-", ""));
async function mountFeed(fake: FakeSocial) {
  await mount(fake, <FeedScreen bottomInset={0} />);
  act(() => { fireEvent(screen.getByTestId("artist-feed"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 760 } } }); });
  await waitFor(() => expect(cards().length).toBeGreaterThan(0));
}

const comment = (id: string, postId: string, canDelete = false): CommentThreadRecord => ({
  id, postId, parentId: null, author: { id: "profile_eli", handle: "elimarlowe", displayName: "Eli Marlowe", avatar: null },
  text: `text ${id}`, createdAt: "2026-12-01T10:00:00Z", likes: 2, viewer: { liked: false, canDelete }, replies: [],
});

describe("follows", () => {
  test("start from the server's list, and quick taps end on the last wanted state", async () => {
    const fake = server({ follows: ["profile_eli"] });
    await mount(fake, null);
    await waitFor(() => expect(data.isFollowing("profile_eli")).toBe(true));
    await act(async () => { data.setFollowing("profile_ada", true); data.setFollowing("profile_ada", false); data.setFollowing("profile_ada", true); });
    await waitFor(() => expect(fake.calls.follow.at(-1)).toEqual(["profile_ada", true]));
    expect(data.isFollowing("profile_ada")).toBe(true);
  });

  test("a follow the server refuses is undone and reported", async () => {
    const fake = server();
    await mount(fake, null);
    fake.failNext("setFollowing", new SandboxRepositoryError("rate_limited"));
    const failed = jest.fn();
    await act(async () => { data.setFollowing("profile_ada", true, failed); });
    await waitFor(() => expect(failed).toHaveBeenCalledTimes(1));
    expect(data.isFollowing("profile_ada")).toBe(false);
    expect(data.sandboxSession?.status).toBe("signed_in");
  });
});

describe("feeds", () => {
  test("Drops reads the ranked feed and Following reads its own, afresh each time it opens", async () => {
    const fake = server({ follows: ["profile_eli"] });
    await mountFeed(fake);
    expect(new Set(fake.calls.feeds)).toEqual(new Set(["drops"]));
    const press = async (lane: string) => { await act(async () => { fireEvent.press(screen.getByTestId(`feed-lane-${lane}`)); }); };
    await press("following");
    await waitFor(() => expect(fake.calls.feeds.filter((feed) => feed === "following")).toHaveLength(1));
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    await press("for_you");
    await press("following");
    await waitFor(() => expect(fake.calls.feeds.filter((feed) => feed === "following")).toHaveLength(2));
  });

  test("pulling down keeps the posts when the refresh fails", async () => {
    const fake = server();
    await mountFeed(fake);
    const before = cards();
    const reads = fake.calls.feeds.length;
    const control = () => screen.getByTestId("feed-pager").props.refreshControl;
    await act(async () => { control().props.onRefresh(); });
    expect(fake.calls.feeds.length).toBe(reads + 1);
    fake.failNext("listFeed", new SandboxRepositoryError("rate_limited"));
    await act(async () => { control().props.onRefresh(); });
    await waitFor(() => expect(control().props.refreshing).toBe(false));
    expect(cards()).toEqual(before);
  });
});

describe("listening", () => {
  const visitFollowingThenLeave = async (plays: boolean) => {
    const change = jest.spyOn(AppState, "addEventListener");
    const fake = server({ follows: ["profile_eli"] });
    await mountFeed(fake);
    await act(async () => { fireEvent.press(screen.getByTestId("feed-lane-following")); });
    await waitFor(() => expect(fake.calls.feeds).toContain("following"));
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    await act(async () => {
      for (const second of [1, 2, 3]) {
        if (plays) mockMove(second);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    });
    await act(async () => { fireEvent.press(screen.getByTestId("feed-lane-for_you")); });
    await act(async () => { for (const [event, handler] of change.mock.calls) if (event === "change") handler("background"); });
    return fake;
  };

  test("a listen belongs to the tab it was heard on, and goes out with the app in the background", async () => {
    const fake = await visitFollowingThenLeave(true);
    expect(fake.calls.events.map((event) => event.source)).toEqual(expect.arrayContaining(["following"]));
    const heard = fake.calls.events.filter((event) => event.source === "following");
    const posts = await fake.repository.listPosts("for_you", { limit: 50 });
    for (const { postId } of heard) expect(posts.items.find((post) => post.id === postId)?.author.id).toBe("profile_eli");
  });

  test("a preview that never moves is not a listen", async () => {
    expect((await visitFollowingThenLeave(false)).calls.events).toEqual([]);
  });
});

describe("shares", () => {
  test("a share counts only when the system sheet says it was sent", async () => {
    const fake = server();
    await mountFeed(fake);
    const [id] = cards();
    const sheet = jest.spyOn(Share, "share").mockResolvedValueOnce({ action: Share.dismissedAction }).mockResolvedValueOnce({ action: Share.sharedAction });
    await act(async () => { fireEvent.press(screen.getByTestId(`feed-share-${id}`)); });
    expect(fake.calls.shares).toEqual([]);
    await act(async () => { fireEvent.press(screen.getByTestId(`feed-share-${id}`)); });
    expect(sheet).toHaveBeenCalledTimes(2);
    expect(fake.calls.shares).toEqual([[id, "system"]]);
  });
});

describe("comments", () => {
  const POST = "beat_fx_24";
  const texts = () => data.listComments(POST).map(({ comment: c }) => c.text);

  test("load from the server, post, like and delete", async () => {
    const fake = server({ comments: { [POST]: [comment("c1", POST)] } });
    await mount(fake, null);
    expect(data.commentsStatus(POST)).toBe("loading");
    await act(async () => { data.loadComments(POST); });
    await waitFor(() => expect(texts()).toEqual(["text c1"]));
    await act(async () => { await data.addComment(POST, "  love this  "); });
    expect(texts()).toEqual(["love this", "text c1"]);
    expect(data.commentCountFor(POST)).toBe(2);
    await act(async () => { data.setCommentLiked("c1", true); });
    expect(data.listComments(POST)[1].comment).toMatchObject({ liked: true, likes: 3, canDelete: false });
    const own = data.listComments(POST)[0].comment;
    expect(own.canDelete).toBe(true);
    await act(async () => { await data.deleteComment(POST, own.id); });
    expect(texts()).toEqual(["text c1"]);
    expect(fake.calls.deleted).toEqual([own.id]);
  });

  test("a rejected comment and a failed delete both go back to what the server has", async () => {
    const fake = server({ comments: { [POST]: [comment("c1", POST, true)] } });
    await mount(fake, null);
    await act(async () => { data.loadComments(POST); });
    fake.failNext("addComment", new ContentRejectedError());
    await act(async () => { await expect(data.addComment(POST, "bad words")).rejects.toBeInstanceOf(ContentRejectedError); });
    expect(texts()).toEqual(["text c1"]);
    fake.failNext("deleteComment", new SandboxRepositoryError("rate_limited"));
    await act(async () => { await expect(data.deleteComment(POST, "c1")).rejects.toBeTruthy(); });
    expect(texts()).toEqual(["text c1"]);
  });

  test("the sheet offers a retry when comments cannot load", async () => {
    const fake = server();
    await mountFeed(fake);
    const [id] = cards();
    fake.threads.set(id, [comment("c9", id)]);
    fake.failNext("listComments", network(), 3);
    await act(async () => { fireEvent.press(screen.getByTestId(`feed-comments-${id}`)); });
    await act(async () => { fireEvent.press(await screen.findByTestId("comments-retry")); });
    expect(await screen.findByText("text c9")).toBeTruthy();
  });
});

describe("search", () => {
  test("browses trending, creators and genres, and a genre starts a search", async () => {
    const fake = server();
    await mount(fake, <SearchScreen {...search} />);
    fireEvent.press(await screen.findByTestId("search-genre-Phonk"));
    expect(screen.getByTestId("search-field").props.value).toBe("Phonk");
    await waitFor(() => expect(fake.calls.searches).toEqual(["Phonk"]));
  });

  test("finds people and posts, follows from the results, and opens them", async () => {
    const fake = server();
    await mount(fake, <SearchScreen {...search} />);
    fireEvent.changeText(screen.getByTestId("search-field"), "E");
    fireEvent.changeText(screen.getByTestId("search-field"), "Eli");
    fireEvent.press(await screen.findByTestId("search-person-profile_eli"));
    expect(search.onOpenProfile).toHaveBeenCalledWith("profile_eli");
    expect(fake.calls.searches).toEqual(["Eli"]); // typing on replaces the earlier search
    await act(async () => { fireEvent.press(screen.getByTestId("search-follow-profile_eli")); });
    expect(fake.calls.follow).toEqual([["profile_eli", true]]);
    expect(screen.getByRole("button", { name: "Following" })).toBeTruthy();
  });

  test("shows no results, and a retry after an error", async () => {
    const fake = server();
    await mount(fake, <SearchScreen {...search} />);
    fireEvent.changeText(screen.getByTestId("search-field"), "zzzz");
    expect(await screen.findByTestId("search-none")).toBeTruthy();
    fake.failNext("searchPosts", new SandboxRepositoryError("rate_limited"));
    fireEvent.changeText(screen.getByTestId("search-field"), "neon");
    fireEvent.press(await screen.findByTestId("search-retry"));
    expect(await screen.findByText("Neon Alley")).toBeTruthy();
  });
});
