// Shell alignment (issue 33, PM TikTok review): feedback and sign out live in one Profile settings
// sheet, and the sheet closes by Back, scrim, handle or swipe down. Everybody has the same profile
// type, so there is no role picker (lane U).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { AccessibilityInfo, Modal } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ProfileSettingsSheet } from "@/src/components/profile/ProfileSettingsSheet";
import { AppProvider, DEMO_USER, useApp } from "@/src/store/AppContext";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), navigate: jest.fn() };
const mockOpenFeedback = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/src/components/FeedbackProvider", () => ({ useFeedback: () => ({ openFeedback: mockOpenFeedback }) }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

function Harness({ onDismissed }: { onDismissed?: () => void }) {
  const { loginAs } = useApp();
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => { loginAs(DEMO_USER, "artist"); }, [loginAs]);
  return (
    <>
      <ProfileOpener onOpen={() => setOpen(true)} />
      <ProfileSettingsSheet visible={open} onClose={() => setOpen(false)} onDismissed={onDismissed} />
    </>
  );
}

function ProfileOpener({ onOpen }: { onOpen: () => void }) {
  const { Pressable, Text } = jest.requireActual("react-native");
  return <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={onOpen}><Text>Settings</Text></Pressable>;
}

async function mount(onDismissed?: () => void) {
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider><Harness onDismissed={onDismissed} /></AppProvider>
    </SafeAreaProvider>,
  );
  await act(async () => {});
  fireEvent.press(screen.getByRole("button", { name: "Settings" }));
  expect(screen.getByTestId("profile-settings")).toBeTruthy();
}

let reduceMotion = true;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  // Most cases close synchronously (Reduce Motion); one case below runs the animated close.
  reduceMotion = true;
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockImplementation(() => Promise.resolve(reduceMotion));
});

describe("Profile settings sheet", () => {
  test("holds feedback and sign out, and no role switch", async () => {
    await mount();
    expect(screen.queryByTestId("settings-role")).toBeNull();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.queryByText(/Producer|Artist|Demo role/)).toBeNull();
    expect(screen.getByRole("button", { name: "Give feedback" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Beta Review" })).toBeNull();
  });

  test("with the tester flag on, Beta Review opens from Settings for anyone", async () => {
    const flag = process.env.EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW;
    process.env.EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW = "true";
    try {
      await mount();
      fireEvent.press(screen.getByRole("button", { name: "Beta Review" }));
      await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/admin"), { timeout: 6000 });
    } finally {
      process.env.EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW = flag;
    }
  });

  test("with motion on, the sheet animates closed before feedback opens", async () => {
    reduceMotion = false;
    await mount();
    fireEvent.press(screen.getByRole("button", { name: "Give feedback" }));
    expect(mockOpenFeedback).not.toHaveBeenCalled();
    expect(screen.getByTestId("profile-settings")).toBeTruthy(); // still animating out
    await waitFor(() => expect(mockOpenFeedback).toHaveBeenCalledTimes(1), { timeout: 10000 });
  }, 20000);

  test("with Reduce Motion, the sheet closes at once and feedback opens", async () => {
    await mount();
    fireEvent.press(screen.getByRole("button", { name: "Give feedback" }));
    await waitFor(() => expect(mockOpenFeedback).toHaveBeenCalledTimes(1), { timeout: 6000 });
    expect(screen.queryByTestId("profile-settings")).toBeNull();
  });

  test("sign out clears the session and returns to Welcome", async () => {
    await mount();
    fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"), { timeout: 6000 });
  });

  test.each([
    ["the handle's Close action", () => fireEvent.press(screen.getByTestId("profile-settings-close"))],
    ["a scrim tap", () => fireEvent.press(screen.getByTestId("profile-settings-scrim", { includeHiddenElements: true }))],
    ["system Back", () => screen.UNSAFE_getByType(Modal).props.onRequestClose()],
    ["a swipe down", () => fireGestureHandler(getByGestureTestId("profile-settings-pan"), [
      { state: State.BEGAN, translationY: 0 },
      { state: State.ACTIVE, translationY: 40 },
      { state: State.END, translationY: 120, velocityY: 200 },
    ])],
  ])("closes on %s and then calls onDismissed", async (_, close) => {
    const onDismissed = jest.fn();
    await mount(onDismissed);
    act(() => close());
    await waitFor(() => expect(onDismissed).toHaveBeenCalled(), { timeout: 6000 });
    expect(screen.queryByTestId("profile-settings")).toBeNull();
    expect(onDismissed).toHaveBeenCalledTimes(1);
  });

  test("a short drag springs back instead of closing", async () => {
    await mount();
    act(() => fireGestureHandler(getByGestureTestId("profile-settings-pan"), [
      { state: State.BEGAN, translationY: 0 },
      { state: State.ACTIVE, translationY: 20 },
      { state: State.END, translationY: 30, velocityY: 100 },
    ]));
    expect(screen.getByTestId("profile-settings")).toBeTruthy();
  });
});
