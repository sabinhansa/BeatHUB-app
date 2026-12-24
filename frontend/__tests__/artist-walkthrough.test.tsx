// Issue 34: the owner walkthrough, through the real route files and a tiny stack navigator:
// Home -> hub Save -> Profile -> Saved (two taps) -> Beat detail -> Record -> Demo detail -> edit ->
// back to the beat -> Profile -> Settings (feedback) -> a creator's public profile (Follow) -> sign out. The feed gestures and the
// hub itself are covered by feed-screen.test.tsx; here Home saves through the same `saveFromPost`.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Text } from "react-native";

import BeatDetail from "@/app/beat/[id]";
import DemoDetail from "@/app/demo/[id]";
import ArtistProfile from "@/app/artist/profile";
import PublicProfile from "@/app/profile/[id]";
import Record from "@/app/record/[id]";
import { FeedbackProvider } from "@/src/components/FeedbackProvider";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";

import { NEW_USER, Providers } from "./support/providers";

type Target = string | { pathname: string; params?: Record<string, string> };
interface Entry { path: string; id?: string }

const toEntry = (target: Target): Entry => (typeof target === "string" ? { path: target } : { path: target.pathname, id: target.params?.id });
const nav: { stack: Entry[]; set: (next: Entry[]) => void } = { stack: [], set: () => undefined };
const apply = (next: Entry[]) => { nav.stack = next; nav.set(next); };

const mockRouter = {
  push: (target: Target) => apply([...nav.stack, toEntry(target)]),
  navigate: (target: Target) => apply([...nav.stack, toEntry(target)]),
  replace: (target: Target) => apply([...nav.stack.slice(0, -1), toEntry(target)]),
  back: () => apply(nav.stack.slice(0, -1)),
  canGoBack: () => nav.stack.length > 1,
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ id: nav.stack[nav.stack.length - 1]?.id }),
  Redirect: () => null,
}));

function Navigator() {
  const [stack, setStack] = useState<Entry[]>([{ path: "/artist/feed" }]);
  useEffect(() => { nav.stack = stack; nav.set = setStack; }, [stack]);
  const top = stack[stack.length - 1];
  switch (top.path) {
    case "/artist/profile": return <ArtistProfile />;
    case "/profile/[id]": return <PublicProfile />;
    case "/beat/[id]": return <BeatDetail />;
    case "/record/[id]": return <Record />;
    case "/demo/[id]": return <DemoDetail />;
    default: return <Text testID={`screen-${top.path}`}>{top.path}</Text>;
  }
}

function HomeSave() {
  const { listPosts, saveFromPost, loadedUserId } = useData();
  useEffect(() => {
    if (loadedUserId !== NEW_USER.id) return;
    void listPosts("for_you", { limit: 50 }).then(() => saveFromPost("beat_fx_23"));
  }, [listPosts, loadedUserId, saveFromPost]);
  return null;
}

function SessionProbe() {
  const { user, role } = useApp();
  return <Text testID="session">{user ? `${user.id}:${role}` : "signed-out"}</Text>;
}

const top = () => nav.stack[nav.stack.length - 1].path;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockImplementation(() => Promise.resolve(true));
});

test("the artist walkthrough completes without a dead end", async () => {
  render(
    <Providers user={NEW_USER}>
      <FeedbackProvider>
        <Navigator />
        <HomeSave />
        <SessionProbe />
      </FeedbackProvider>
    </Providers>,
  );
  await waitFor(() => expect(screen.getByTestId("session")).toHaveTextContent("user_new:artist"));

  // Home -> Profile (tap 1) -> Saved (tap 2). The hub's save is already there.
  act(() => mockRouter.push("/artist/profile"));
  await waitFor(() => expect(screen.getByTestId("profile")).toBeTruthy());
  fireEvent.press(screen.getByRole("tab", { name: "Saved" }));
  await waitFor(() => expect(screen.getByTestId("profile-saved-beat_fx_23")).toBeTruthy());

  // Saved tile -> Beat detail -> Record.
  fireEvent.press(screen.getByTestId("profile-saved-beat_fx_23"));
  await waitFor(() => expect(screen.getByTestId("beat-detail")).toBeTruthy());
  expect(screen.getByTestId("beat-title")).toHaveProp("accessibilityLabel", "Afterglow");
  fireEvent.press(screen.getByRole("button", { name: "Record" }));
  await waitFor(() => expect(screen.getByTestId("record-screen")).toBeTruthy());
  fireEvent.press(screen.getByRole("button", { name: "Start recording" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy());
  await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Stop" })); });
  await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Keep take" })); });

  // Keep -> Demo detail (the record screen was replaced) -> edit and save.
  await waitFor(() => expect(screen.getByTestId("demo-detail")).toBeTruthy());
  expect(nav.stack.map((entry) => entry.path)).toEqual(["/artist/feed", "/artist/profile", "/beat/[id]", "/demo/[id]"]);
  fireEvent.press(screen.getByRole("button", { name: "Edit" }));
  fireEvent.changeText(screen.getByTestId("demo-notes"), "Verse two, softer");
  await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Save edits" })); });
  await waitFor(() => expect(screen.getByTestId("demo-saved")).toBeTruthy());

  // Demo -> its beat (lists the new draft) -> back twice -> Profile.
  fireEvent.press(screen.getByRole("button", { name: /^Open beat/ }));
  await waitFor(() => expect(screen.getByTestId("beat-detail")).toBeTruthy());
  expect(screen.getAllByTestId(/^beat-demo-draft_/)).toHaveLength(1);
  fireEvent.press(screen.getByRole("button", { name: "Back" }));
  await waitFor(() => expect(screen.getByTestId("demo-detail")).toBeTruthy());
  fireEvent.press(screen.getByRole("button", { name: "Back" }));
  await waitFor(() => expect(screen.getByTestId("beat-detail")).toBeTruthy());
  expect(nav.stack.map((entry) => entry.path)).toEqual(["/artist/feed", "/artist/profile", "/beat/[id]"]);
  fireEvent.press(screen.getByRole("button", { name: "Back" }));
  await waitFor(() => expect(screen.getByTestId("profile")).toBeTruthy());
  expect(top()).toBe("/artist/profile");

  // Profile shows the draft to resume; Settings -> feedback.
  expect(screen.getByTestId("profile-drafts")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Settings" }));
  fireEvent.press(screen.getByRole("button", { name: "Give feedback" }));
  await waitFor(() => expect(screen.getByLabelText("Feedback message")).toBeTruthy());
  fireEvent.changeText(screen.getByLabelText("Feedback message"), "Walkthrough works");
  await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Send" })); });
  await waitFor(() => expect(screen.getByTestId("feedback-success")).toBeTruthy());
  fireEvent.press(screen.getByRole("button", { name: "Done" }));

  // There is no role switch: Settings has feedback and sign out only.
  await waitFor(() => expect(screen.queryByTestId("feedback-sheet")).toBeNull());
  fireEvent.press(screen.getByRole("button", { name: "Settings" }));
  expect(screen.queryAllByRole("radio")).toHaveLength(0);
  fireEvent.press(screen.getByTestId("profile-settings-close"));
  await waitFor(() => expect(screen.queryByTestId("profile-settings")).toBeNull());

  // Saved beat -> its creator's public profile -> Follow -> back to your Profile.
  fireEvent.press(screen.getByRole("tab", { name: "Saved" }));
  fireEvent.press(await screen.findByTestId("profile-saved-beat_fx_23"));
  await waitFor(() => expect(screen.getByTestId("beat-detail")).toBeTruthy());
  fireEvent.press(await screen.findByTestId("detail-creator"));
  await waitFor(() => expect(screen.getByTestId("public-profile")).toBeTruthy());
  fireEvent.press(screen.getByRole("button", { name: "Follow" }));
  expect(screen.getByRole("button", { name: "Following" })).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Back" }));
  await waitFor(() => expect(screen.getByTestId("beat-detail")).toBeTruthy());
  fireEvent.press(screen.getByRole("button", { name: "Back" }));
  await waitFor(() => expect(screen.getByTestId("profile")).toBeTruthy());

  // Sign out.
  fireEvent.press(screen.getByRole("button", { name: "Settings" }));
  fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(screen.getByTestId("screen-/")).toBeTruthy());
  await waitFor(() => expect(screen.getByTestId("session")).toHaveTextContent("signed-out"));
});
