// Issue 42: live sign-out waits for confirmed retirement. While removal is pending or failed the
// protected UI stays covered and a Retry repeats local sign-out; Welcome opens only after success.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { EntryProvider } from "@/src/auth/EntryContext";
import { LiveSessionBridge } from "@/src/auth/LiveSessionBridge";
import { RetirementGate } from "@/src/auth/RetirementGate";
import { CreateProfileScreen } from "@/src/components/auth/CreateProfileScreen";
import { ProfileSettingsSheet } from "@/src/components/profile/ProfileSettingsSheet";
import { AppProvider } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";
import { createFakeLive, FakeLive } from "@/__tests__/support/fakeLive";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter, useLocalSearchParams: () => ({}) }));
jest.mock("@/src/components/FeedbackProvider", () => ({ useFeedback: () => ({ openFeedback: jest.fn() }) }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const ACCOUNTS = { "cy@example.com": { profileId: "profile_cy" }, "new@example.com": { profileId: null } };

function Probe() {
  const { sandboxSession, savedPosts } = useData();
  const { Text } = require("react-native") as typeof import("react-native");
  return <Text testID="probe">{`${sandboxSession?.status ?? "none"}|${savedPosts.length}`}</Text>;
}

async function mount(fake: FakeLive, node: React.ReactNode) {
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider>
        <DataProvider sandbox={fake.repository}>
          <EntryProvider>
            <LiveSessionBridge />
            <Probe />
            {node}
            <RetirementGate />
          </EntryProvider>
        </DataProvider>
      </AppProvider>
    </SafeAreaProvider>,
  );
  await act(async () => {});
}

function Sheet() {
  const [open, setOpen] = React.useState(true);
  return <ProfileSettingsSheet visible={open} onClose={() => setOpen(false)} />;
}

const welcomeCalls = () => mockRouter.replace.mock.calls.filter(([href]) => href === "/");

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe("Profile Settings sign out (live)", () => {
  test("pending: protected UI is covered, viewer data clears, Welcome waits for confirmation", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    const release = fake.holdSignOut();
    await mount(fake, <Sheet />);
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Sign out" })); });
    await waitFor(() => expect(screen.getByTestId("retirement-gate")).toBeTruthy());
    expect(screen.getByTestId("retirement-message")).toHaveTextContent(/Signing out/);
    expect(screen.queryByTestId("retirement-retry")).toBeNull();
    expect(screen.getByTestId("probe", { includeHiddenElements: true })).toHaveTextContent("signed_out|0");
    expect(welcomeCalls()).toHaveLength(0);
    await act(async () => { release(); });
    await waitFor(() => expect(welcomeCalls()).toHaveLength(1));
    expect(screen.queryByTestId("retirement-gate")).toBeNull();
    expect(fake.calls.signOut).toBe(1);
  });

  test("failure shows a reachable Retry; repeat taps do not overlap; success opens Welcome once", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    fake.failNext("signOut", "network");
    await mount(fake, <Sheet />);
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Sign out" })); });
    await waitFor(() => expect(screen.getByTestId("retirement-retry")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.getByTestId("retirement-message")).toHaveTextContent(/sign out/);
    expect(welcomeCalls()).toHaveLength(0);
    expect(fake.calls.signOut).toBe(1);

    const release = fake.holdSignOut();
    const retry = screen.getByTestId("retirement-retry");
    await act(async () => { fireEvent.press(retry); });
    await act(async () => { fireEvent.press(retry); });
    await waitFor(() => expect(fake.calls.signOut).toBe(2));
    expect(screen.queryByTestId("retirement-retry")).toBeNull(); // pending again
    expect(welcomeCalls()).toHaveLength(0);
    await act(async () => { release(); });
    await waitFor(() => expect(welcomeCalls()).toHaveLength(1));
    expect(fake.calls.signOut).toBe(2);
    expect(screen.queryByTestId("retirement-gate")).toBeNull();
  });
});

describe("Create Profile: Use another email (live)", () => {
  test("a failed retirement keeps Retry reachable and does not open Welcome", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "new@example.com" });
    fake.failNext("signOut", "network");
    await mount(fake, <CreateProfileScreen />);
    await act(async () => { fireEvent.press(screen.getByTestId("profile-other-email")); });
    await waitFor(() => expect(screen.getByTestId("retirement-retry")).toBeTruthy());
    expect(welcomeCalls()).toHaveLength(0);
    await act(async () => { fireEvent.press(screen.getByTestId("retirement-retry")); });
    await waitFor(() => expect(welcomeCalls()).toHaveLength(1));
    expect(fake.calls.signOut).toBe(2);
  });
});
