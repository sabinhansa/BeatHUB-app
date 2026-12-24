import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { createFakeLive, FakeLive, GOOD_CODE } from "@/__tests__/support/fakeLive";
import { EntryProvider } from "@/src/auth/EntryContext";
import { LiveSessionBridge } from "@/src/auth/LiveSessionBridge";
import { RetirementGate } from "@/src/auth/RetirementGate";
import { AccountScreen } from "@/src/components/account/AccountScreen";
import { DeleteAccountScreen } from "@/src/components/account/DeleteAccountScreen";
import { CreateProfileScreen } from "@/src/components/auth/CreateProfileScreen";
import { SignInScreen } from "@/src/components/auth/SignInScreen";
import { ToastProvider } from "@/src/components/ToastProvider";
import { AppProvider, useApp } from "@/src/store/AppContext";
import { DataProvider } from "@/src/store/DataContext";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), canGoBack: jest.fn(() => false) };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("expo-crypto", () => ({
  randomUUID: () => "raw-nonce",
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: jest.fn(async (_algorithm: string, value: string) => `hash(${value})`),
}));
jest.mock("expo-apple-authentication", () => {
  const { Pressable } = jest.requireActual("react-native");
  return {
    isAvailableAsync: jest.fn(async () => true),
    signInAsync: jest.fn(),
    AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
    AppleAuthenticationButtonType: { CONTINUE: 1 },
    AppleAuthenticationButtonStyle: { WHITE: 0 },
    AppleAuthenticationButton: ({ onPress, testID }: { onPress: () => void; testID: string }) => <Pressable onPress={onPress} testID={testID} accessibilityRole="button" />,
  };
});
const signInAsync = AppleAuthentication.signInAsync as jest.Mock;

const appleReply = (user: string, rest = {}) => ({ user, identityToken: "id-token", authorizationCode: "auth-code", fullName: null, ...rest });
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const ACCOUNTS = {
  "cy@example.com": { profileId: "profile_cy" },
  "ada@example.com": { profileId: "profile_ada", apple: "apple-ada" },
  "new@example.com": { profileId: null, apple: "apple-new" },
};

function Who() {
  const { Text } = jest.requireActual("react-native");
  return <Text testID="who">{useApp().user?.id ?? "nobody"}</Text>;
}

async function mount(node: React.ReactNode, fake: FakeLive) {
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider>
        <DataProvider sandbox={fake.repository}>
          <ToastProvider>
            <EntryProvider>
              <LiveSessionBridge />
              <Who />
              {node}
              <RetirementGate />
            </EntryProvider>
          </ToastProvider>
        </DataProvider>
      </AppProvider>
    </SafeAreaProvider>,
  );
  await act(async () => {});
}
const press = async (testID: string) => { await act(async () => { fireEvent.press(screen.getByTestId(testID)); }); };
const type = (testID: string, text: string) => fireEvent.changeText(screen.getByTestId(testID), text);
const who = () => screen.getByTestId("who").props.children;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe("Sign in with Apple", () => {
  test("signs in, and Apple signs the hashed nonce", async () => {
    signInAsync.mockResolvedValue(appleReply("apple-ada"));
    await mount(<SignInScreen />, createFakeLive(ACCOUNTS));
    await press("sign-in-apple");
    await waitFor(() => expect(who()).toBe("profile_ada"));
    expect(signInAsync.mock.calls[0][0].nonce).toBe("hash(raw-nonce)");
    expect(mockRouter.replace).toHaveBeenCalledWith("/artist/feed");
  });

  test("closing the Apple sheet is not an error", async () => {
    signInAsync.mockRejectedValue(Object.assign(new Error("canceled"), { code: "ERR_REQUEST_CANCELED" }));
    await mount(<SignInScreen />, createFakeLive(ACCOUNTS));
    await press("sign-in-apple");
    expect(screen.queryByTestId("sign-in-error")).toBeNull();
    expect(screen.getByTestId("sign-in-send")).not.toBeDisabled();
  });

  test("a new person goes to profile creation with the name Apple shared", async () => {
    signInAsync.mockResolvedValue(appleReply("apple-new", { fullName: { givenName: "Nova", familyName: "Reyes" } }));
    const fake = createFakeLive(ACCOUNTS);
    function Flow() {
      const [creating, setCreating] = React.useState(false);
      mockRouter.replace.mockImplementation((path: string) => { if (path === "/create-profile") setCreating(true); });
      return creating ? <CreateProfileScreen /> : <SignInScreen />;
    }
    await mount(<Flow />, fake);
    await press("sign-in-apple");
    await waitFor(() => expect(screen.getByTestId("profile-name").props.value).toBe("Nova Reyes"));
    mockRouter.replace.mockReset();
  });
});

describe("handle check while typing", () => {
  test("shows a taken handle, then a free one", async () => {
    await mount(<CreateProfileScreen />, createFakeLive(ACCOUNTS, { startSignedInAs: "new@example.com" }));
    type("profile-handle", "adanightshift");
    await waitFor(() => expect(screen.getByTestId("profile-handle-status")).toHaveTextContent("That handle is taken."));
    type("profile-handle", "fresh_face");
    expect(screen.queryByTestId("profile-handle-status")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("profile-handle-status")).toHaveTextContent("@fresh_face is free."));
  });

  test("a failed check says nothing and does not block the button", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "new@example.com" });
    fake.failNext("handleAvailable", "network", 5);
    await mount(<CreateProfileScreen />, fake);
    type("profile-handle", "fresh_face");
    type("profile-name", "Fresh");
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 400)); });
    expect(screen.queryByTestId("profile-handle-status")).toBeNull();
    await press("profile-continue");
    await waitFor(() => expect(who()).toBe("profile_new_1"));
  });

  test("the profile is not created when the terms could not be recorded", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "new@example.com" });
    fake.failNext("acceptTerms", "network");
    await mount(<CreateProfileScreen />, fake);
    type("profile-handle", "fresh_face");
    type("profile-name", "Fresh");
    await press("profile-continue");
    expect(screen.getByText("Can't reach BeatHUB.")).toBeTruthy();
    expect(who()).toBe("nobody");
  });
});

describe("Account", () => {
  test("shows the address and signs out on all devices", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    await mount(<AccountScreen />, fake);
    expect(screen.getByText("cy@example.com")).toBeTruthy();
    await press("account-sign-out-everywhere");
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
    expect(fake.calls.signOutEverywhere).toBe(1);
    expect(who()).toBe("nobody");
  });

  test("stays signed in when the server can't be reached", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    fake.failNext("signOutEverywhere", "network");
    await mount(<AccountScreen />, fake);
    await press("account-sign-out-everywhere");
    expect(screen.getByText("Couldn't sign out everywhere. Try again.")).toBeTruthy();
    expect(who()).toBe("profile_cy");
    expect(fake.calls.signOut).toBe(0);
  });
});

describe("Delete account", () => {
  test("an email account needs a code, and a wrong one deletes nothing", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    await AsyncStorage.setItem("bh.v2.users.profile_cy.savedBeatIds", "[]");
    await mount(<DeleteAccountScreen />, fake);
    await press("delete-start");
    expect(fake.calls.requestDeletionCode).toBe(1);
    expect(screen.getByTestId("delete-confirm")).toBeDisabled();
    type("delete-code-input", "000000");
    await press("delete-confirm");
    expect(screen.getByText("That code expired or was already used.")).toBeTruthy();
    expect(fake.calls.deleted).toEqual([]);
    expect(who()).toBe("profile_cy");

    type("delete-code-input", GOOD_CODE);
    // Hold the sign-out so the gate that covers the app is seen, as it is with a real server.
    const release = fake.holdSignOut();
    await press("delete-confirm");
    await waitFor(() => expect(screen.getByTestId("retirement-gate")).toBeTruthy());
    await act(async () => { release(); });
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
    expect(fake.calls.deleted).toEqual(["cy@example.com"]);
    expect(fake.calls.signOut).toBe(1);
    expect(who()).toBe("nobody");
    expect((await AsyncStorage.getAllKeys()).filter((key) => key.includes("profile_cy"))).toEqual([]);
  });

  test("a lost connection keeps the account and offers Retry", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    await mount(<DeleteAccountScreen />, fake);
    await press("delete-start");
    fake.failNext("deleteAccount", "network");
    type("delete-code-input", GOOD_CODE);
    await press("delete-confirm");
    expect(who()).toBe("profile_cy");
    await press("delete-code-error-retry");
    await waitFor(() => expect(fake.calls.deleted).toEqual(["cy@example.com"]));
  });

  test("an Apple account confirms with Apple; another Apple account is refused", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "ada@example.com" });
    await mount(<DeleteAccountScreen />, fake);
    signInAsync.mockResolvedValue(appleReply("somebody-else"));
    await press("delete-start");
    expect(screen.getByText("That's a different Apple account.")).toBeTruthy();
    expect(fake.calls.deleted).toEqual([]);

    signInAsync.mockResolvedValue(appleReply("apple-ada", { authorizationCode: null }));
    await press("delete-start");
    await waitFor(() => expect(fake.calls.deleted).toEqual(["ada@example.com"]));
    expect(fake.calls.requestDeletionCode).toBe(0);
    expect(screen.getByText(/remove BeatHUB under Sign in with Apple/)).toBeTruthy();
  });

  test("cancelling Apple changes nothing", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "ada@example.com" });
    signInAsync.mockRejectedValue(Object.assign(new Error("canceled"), { code: "ERR_REQUEST_CANCELED" }));
    await mount(<DeleteAccountScreen />, fake);
    await press("delete-start");
    expect(fake.calls.deleted).toEqual([]);
    expect(screen.queryByTestId("delete-error")).toBeNull();
    expect(who()).toBe("profile_ada");
  });
});
