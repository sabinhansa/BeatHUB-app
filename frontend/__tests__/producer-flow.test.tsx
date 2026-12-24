// Creator walkthrough (issue 35, lane U): everybody has the same profile, so Studio folded into
// Profile. Profile, Post a beat, edit and save a draft, reopen it from Drafts, open a response,
// return to Profile, Beta Review outcome. The router is a small in-memory stack so the real screens
// navigate each other; data goes through the real DataProvider and MockRepository (AsyncStorage mock).
import { beatEditorRoute } from "@/src/navigation/routes";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import BetaReview from "@/app/admin";
import MyProfile from "@/app/artist/profile";
import BeatEditor from "@/app/beat-editor";
import Response from "@/app/response/[id]";
import { feedPlayer } from "@/src/feed/playback";
import { AppProvider, DEMO_USER } from "@/src/store/AppContext";
import { DataProvider } from "@/src/store/DataContext";

type Target = string | { pathname: string; params?: Record<string, string> };
interface Entry { pathname: string; params: Record<string, string> }

let stack: Entry[] = [];
let setStackState: (next: Entry[]) => void = () => {};
const toEntry = (target: Target): Entry => (typeof target === "string" ? { pathname: target, params: {} } : { pathname: target.pathname, params: target.params ?? {} });

const mockRouter = {
  push: (target: Target) => setStackState([...stack, toEntry(target)]),
  replace: (target: Target) => setStackState([...stack.slice(0, -1), toEntry(target)]),
  back: () => setStackState(stack.slice(0, -1)),
  canGoBack: () => stack.length > 1,
  navigate: (target: Target) => setStackState([...stack, toEntry(target)]),
};
let mockParams: Record<string, string> = {};
const mockShowToast = jest.fn();
jest.mock("@/src/components/ToastProvider", () => ({ useToast: () => ({ showToast: mockShowToast }) }));
jest.mock("@/src/components/FeedbackProvider", () => ({ useFeedback: () => ({ openFeedback: jest.fn() }) }));
jest.mock("react-native-keyboard-controller", () => require("react-native-keyboard-controller/jest"));
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  Redirect: () => null,
}));

const SCREENS: Record<string, React.ComponentType> = {
  "/artist/profile": MyProfile,
  "/beat-editor": BeatEditor,
  "/response/[id]": Response,
  "/admin": BetaReview,
};

function Navigator() {
  const [entries, setEntries] = React.useState<Entry[]>([{ pathname: "/artist/profile", params: {} }]);
  stack = entries;
  setStackState = setEntries;
  const top = entries[entries.length - 1];
  mockParams = top.params;
  const Current = SCREENS[top.pathname];
  return <Current />;
}

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

const NEWCOMER = { id: "mock:new@beathub.app", email: "new@beathub.app", name: "new", handle: "@new" };

async function mount(user = DEMO_USER, readyId = "profile-posts", role: "artist" | "producer" = "artist") {
  // The stored role no longer matters: both see the same Profile.
  await AsyncStorage.setItem("bh.v2.session", JSON.stringify({ user, role }));
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider>
        <DataProvider>
          <Navigator />
        </DataProvider>
      </AppProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(screen.getByTestId(readyId)).toBeTruthy());
}

/** What the tab bar's Create > Post a beat does (shell.test.tsx covers the menu itself). */
const createPostABeat = () => act(() => mockRouter.push(beatEditorRoute() as Target));

const flag = process.env.EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  process.env.EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW = "true";
  stack = [{ pathname: "/artist/profile", params: {} }];
});
afterEach(() => {
  jest.useRealTimers();
  feedPlayer.stop();
  process.env.EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW = flag;
});

describe("Profile replaces Studio", () => {
  test("your beats and demos share Posts, with no waitlist stats", async () => {
    await mount();
    expect(await screen.findByTestId("profile-post-beat_01")).toBeTruthy();
    expect(screen.getByTestId("profile-post-draft_seed_1")).toBeTruthy();
    expect(screen.queryByText(/waitlist|previews/i)).toBeNull();
    // Only your beats are listed.
    expect(screen.queryByTestId("profile-post-beat_02")).toBeNull();
  });

  test("a stored producer role lands on the very same Profile", async () => {
    await mount(DEMO_USER, "profile-posts", "producer");
    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(["Posts", "Shop", "Saved", "Purchases"]);
  });

  test("someone with no posts gets one empty state and can still post a beat", async () => {
    await mount(NEWCOMER, "profile-posts-empty");
    expect(screen.getByText("No posts yet")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Post a beat" }));
    await waitFor(() => expect(screen.getByTestId("beat-editor")).toBeTruthy());
  });
});

describe("walkthrough", () => {
  test("Profile → Post a beat → save a draft → reopen it → response → back → Beta Review outcome", async () => {
    await mount();

    // Create > Post a beat
    createPostABeat();
    await waitFor(() => expect(screen.getByTestId("beat-editor")).toBeTruthy());

    // Validation: a draft needs a title, and nothing is saved without one.
    fireEvent.press(screen.getByTestId("editor-save"));
    await waitFor(() => expect(screen.getByTestId("editor-title-error")).toBeTruthy());
    expect(screen.getByText("Add a beat title.")).toBeTruthy();
    expect(screen.getByTestId("beat-editor")).toBeTruthy();

    // Fix it, pick a bundled cover and preview, save.
    fireEvent.changeText(screen.getByTestId("editor-title"), "Walkthrough Beat");
    fireEvent.changeText(screen.getByTestId("editor-bpm"), "128");
    fireEvent.press(screen.getByTestId("editor-genre-Trap"));
    fireEvent.press(screen.getByTestId("editor-cover-3"));
    fireEvent.press(screen.getByTestId("editor-preview-slow-burn"));
    fireEvent.press(screen.getByTestId("editor-save"));

    await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith("Draft saved.", "success"));

    // Back on Profile with the new draft in the Drafts row.
    await waitFor(() => expect(screen.getByTestId("profile-posts")).toBeTruthy());
    const draft = await screen.findByLabelText("Resume beat draft Walkthrough Beat");
    expect(draft).toBeTruthy();

    // Reopen it: the saved values are there.
    fireEvent.press(draft);
    await waitFor(() => expect(screen.getByTestId("beat-editor")).toBeTruthy());
    expect(screen.getByTestId("editor-title").props.value).toBe("Walkthrough Beat");
    expect(screen.getByTestId("editor-bpm").props.value).toBe("128");
    expect(screen.getByTestId("editor-cover-3")).toHaveProp("accessibilityState", { checked: true });
    expect(screen.getByTestId("editor-preview-slow-burn")).toHaveProp("accessibilityState", { checked: true, disabled: false });
    fireEvent.press(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.getByTestId("profile-posts")).toBeTruthy());

    // Open a response on one of your beats, play the demo, return.
    act(() => mockRouter.push({ pathname: "/response/[id]", params: { id: "resp_01" } }));
    await waitFor(() => expect(screen.getByTestId("producer-response")).toBeTruthy());
    expect(screen.getByText(/Nova Cain/)).toBeTruthy();
    fireEvent.press(screen.getByTestId("demo-player-toggle"));
    await waitFor(() => expect(feedPlayer.current()).toBe("response:resp_01"));
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.getByTestId("profile-posts")).toBeTruthy());
    expect(feedPlayer.current()).toBeNull();

    // Beta Review (opened from Settings in the app): decline one, approve the next, then the queue shows what is left.
    act(() => mockRouter.push("/admin"));
    await waitFor(() => expect(screen.getByTestId("beta-item")).toBeTruthy());
    expect(screen.getByText("1 of 3 pending")).toBeTruthy();
    fireEvent.press(screen.getByTestId("beta-next"));
    expect(screen.getByText("2 of 3 pending")).toBeTruthy();
    fireEvent.press(screen.getByTestId("beta-decline"));
    await waitFor(() => expect(screen.getByTestId("beta-outcome")).toBeTruthy());
    expect(screen.getByText("Declined “Glass Towers”.")).toBeTruthy();
    expect(screen.getByText(/of 2 pending/)).toBeTruthy();
    fireEvent.press(screen.getByTestId("beta-approve"));
    await waitFor(() => expect(screen.getByText(/Approved/)).toBeTruthy());
    fireEvent.press(screen.getByTestId("beta-approve"));
    await waitFor(() => expect(screen.getByTestId("beta-empty")).toBeTruthy());

    // Way back.
    fireEvent.press(screen.getByTestId("beta-empty-back"));
    await waitFor(() => expect(screen.getByTestId("profile-posts")).toBeTruthy());
  });
});

describe("response view", () => {
  test("plays on one tap, advances, pauses, and stops when it ends", async () => {
    await mount();
    jest.useFakeTimers();
    act(() => mockRouter.push({ pathname: "/response/[id]", params: { id: "resp_02" } }));
    await waitFor(() => expect(screen.getByTestId("producer-response")).toBeTruthy());
    fireEvent.press(screen.getByTestId("demo-player-toggle"));
    act(() => { jest.advanceTimersByTime(3000); });
    expect(screen.getByText("0:03 / 0:18")).toBeTruthy();
    fireEvent.press(screen.getByTestId("demo-player-toggle"));
    expect(feedPlayer.current()).toBeNull();
    act(() => { jest.advanceTimersByTime(5000); });
    expect(screen.getByText("0:03 / 0:18")).toBeTruthy();
  });

  test("a response that is not yours shows recovery with one Home action", async () => {
    await mount();
    act(() => mockRouter.push({ pathname: "/response/[id]", params: { id: "resp_04" } }));
    await waitFor(() => expect(screen.getByTestId("response-not-found")).toBeTruthy());
    expect(screen.getByTestId("route-recovery-home")).toBeTruthy();
  });
});

describe("beat editor", () => {
  test("rejects an out-of-range BPM and keeps the form", async () => {
    await mount();
    createPostABeat();
    await waitFor(() => expect(screen.getByTestId("beat-editor")).toBeTruthy());
    fireEvent.changeText(screen.getByTestId("editor-title"), "Too Fast");
    fireEvent.changeText(screen.getByTestId("editor-bpm"), "999");
    fireEvent.press(screen.getByTestId("editor-save"));
    await waitFor(() => expect(screen.getByText("Use a BPM between 40 and 260.")).toBeTruthy());
    expect(screen.getByTestId("editor-title").props.value).toBe("Too Fast");
  });

  test("an unknown beat id shows recovery", async () => {
    await mount();
    act(() => mockRouter.push({ pathname: "/beat-editor", params: { id: "beat_missing" } }));
    await waitFor(() => expect(screen.getByTestId("editor-not-found")).toBeTruthy());
  });
});

describe("Beta Review", () => {
  test("is not reachable without the flag", async () => {
    await mount();
    process.env.EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW = "false";
    act(() => mockRouter.push("/admin"));
    // The screen redirects (mocked Redirect renders nothing) instead of showing the queue.
    expect(screen.queryByTestId("beta-item")).toBeNull();
    expect(screen.queryByTestId("beta-review")).toBeNull();
  });
});
