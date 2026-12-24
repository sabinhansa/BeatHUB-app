import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { EntryProvider } from "@/src/auth/EntryContext";
import { LiveSessionBridge } from "@/src/auth/LiveSessionBridge";
import { CodeScreen } from "@/src/components/auth/CodeScreen";
import { CreateProfileScreen } from "@/src/components/auth/CreateProfileScreen";
import { TERMS_VERSION } from "@/src/auth/terms";
import { SignInScreen } from "@/src/components/auth/SignInScreen";
import { WelcomeScreen } from "@/src/components/welcome/WelcomeScreen";
import { createFixtureSandboxRepository } from "@/src/repositories/fixtureSandboxRepository";
import { SandboxRepository } from "@/src/repositories/sandboxRepository";
import { AppProvider, useApp } from "@/src/store/AppContext";
import { DataProvider } from "@/src/store/DataContext";
import { createFakeLive, FakeLive, GOOD_CODE } from "@/__tests__/support/fakeLive";
import Index from "@/app/index";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), canGoBack: jest.fn(() => false) };
const mockRedirects: string[] = [];
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({}),
  Redirect: ({ href }: { href: string }) => { mockRedirects.push(href); return null; },
  Tabs: () => null,
}));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

const ACCOUNTS = {
  "cy@example.com": { profileId: "profile_cy" },
  "ada@example.com": { profileId: "profile_ada" },
  "new@example.com": { profileId: null },
  "gone@example.com": { profileId: "profile_dee", verdict: "revoked" as const },
};

function Who() {
  const { user, role } = useApp();
  return <>{user ? <TestMarker id={`${user.id}|${role}`} /> : null}</>;
}
function TestMarker({ id }: { id: string }) {
  const { Text } = require("react-native") as typeof import("react-native");
  return <Text testID="who">{id}</Text>;
}

async function mount(node: React.ReactNode, fake: FakeLive | SandboxRepository) {
  const sandbox = "repository" in fake ? fake.repository : fake;
  const utils = render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider>
        <DataProvider sandbox={sandbox}>
          <EntryProvider>
            <LiveSessionBridge />
            <Who />
            {node}
          </EntryProvider>
        </DataProvider>
      </AppProvider>
    </SafeAreaProvider>,
  );
  await act(async () => {});
  return utils;
}

const type = (testID: string, text: string) => fireEvent.changeText(screen.getByTestId(testID), text);
const press = async (testID: string) => { await act(async () => { fireEvent.press(screen.getByTestId(testID)); }); };

beforeEach(async () => {
  jest.clearAllMocks();
  mockRedirects.length = 0;
  await AsyncStorage.clear();
});

describe("Welcome (entry)", () => {
  test("live mode shows one sign-in and sign-up CTA and no demo entry; it opens the sign-in route", async () => {
    await mount(<WelcomeScreen />, createFakeLive(ACCOUNTS));
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Sign in or sign up" })).toBeTruthy();
    expect(screen.queryByText("Enter demo")).toBeNull();
    await press("welcome-sign-in");
    expect(mockRouter.push).toHaveBeenCalledWith("/sign-in");
  });

  test("fixture mode keeps Enter demo exactly as it was (regression)", async () => {
    const fixture = createFixtureSandboxRepository({ scenario: { kind: "tester", profileId: "profile_ada" } });
    await mount(<WelcomeScreen />, fixture);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Enter demo" })).toBeTruthy();
    expect(screen.queryByText("Sign in or sign up")).toBeNull();
    await press("welcome-enter");
    expect(mockRouter.replace).toHaveBeenCalledWith("/artist/feed");
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});

describe("sign-in and code screens", () => {
  test("a bad email is refused locally with one line and no request", async () => {
    const fake = createFakeLive(ACCOUNTS);
    await mount(<SignInScreen />, fake);
    type("sign-in-email", "nope");
    await press("sign-in-send");
    expect(screen.getByText("Enter a valid email.")).toBeTruthy();
    expect(fake.calls.requestCode).toEqual([]);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  test("a valid email sends the code and opens the code route", async () => {
    const fake = createFakeLive(ACCOUNTS);
    await mount(<SignInScreen />, fake);
    type("sign-in-email", " CY@Example.com ");
    await press("sign-in-send");
    expect(fake.calls.requestCode).toEqual(["cy@example.com"]);
    expect(mockRouter.push).toHaveBeenCalledWith("/code");
  });

  test("the screen is quiet: an email field and one button (plus Back), no marketing text", async () => {
    await mount(<SignInScreen />, createFakeLive(ACCOUNTS));
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((button) => button.props.accessibilityLabel ?? "")).toEqual(["Back", expect.anything()]);
    expect(screen.getByTestId("sign-in-send")).toBeTruthy();
    expect(screen.queryByText(/welcome|beat|discover|join/i)).toBeNull();
  });

  test("not invited shows one plain line and stays on sign-in", async () => {
    await mount(<SignInScreen />, createFakeLive(ACCOUNTS));
    type("sign-in-email", "stranger@example.com");
    await press("sign-in-send");
    expect(screen.getByText("This email isn't invited yet.")).toBeTruthy();
    expect(screen.queryByTestId("sign-in-error-retry")).toBeNull();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  test("access revoked on request", async () => {
    await mount(<SignInScreen />, createFakeLive(ACCOUNTS));
    type("sign-in-email", "gone@example.com");
    await press("sign-in-send");
    expect(screen.getByText("Access for this email was removed.")).toBeTruthy();
  });

  test("a network error offers Retry, and Retry sends the code", async () => {
    const fake = createFakeLive(ACCOUNTS);
    fake.failNext("requestCode", "network");
    await mount(<SignInScreen />, fake);
    type("sign-in-email", "cy@example.com");
    await press("sign-in-send");
    expect(screen.getByText("Can't reach BeatHUB.")).toBeTruthy();
    await press("sign-in-error-retry");
    expect(fake.calls.requestCode).toEqual(["cy@example.com"]);
    expect(mockRouter.push).toHaveBeenCalledWith("/code");
  });

  async function onCodeScreen(fake: FakeLive, email = "cy@example.com") {
    const sign = await mount(<><SignInScreen /><CodeScreen /></>, fake);
    type("sign-in-email", email);
    await press("sign-in-send");
    return sign;
  }

  test("the sixth digit verifies by itself, then leaves for role home", async () => {
    const fake = createFakeLive(ACCOUNTS);
    await onCodeScreen(fake);
    expect(screen.getByTestId("code-verify")).toBeDisabled();
    await act(async () => { type("code-input", "12-34"); });
    expect(fake.calls.verifyCode).toEqual([]);
    await act(async () => { type("code-input", "12-34 56"); });
    expect(screen.getByTestId("code-input").props.value).toBe(GOOD_CODE);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/artist/feed"));
    expect(fake.calls.verifyCode).toEqual(["cy@example.com"]);
    expect(screen.getByTestId("who").props.children).toBe("profile_cy|artist");
  });

  test("a wrong, expired or used code shows one line and keeps the screen", async () => {
    await onCodeScreen(createFakeLive(ACCOUNTS));
    await act(async () => { type("code-input", "000000"); });
    expect(within(screen.getByTestId("code-error")).getByText("That code expired or was already used.")).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalledWith("/artist/feed");
  });

  test("an account revoked after the code was sent shows the revoked line and does not sign in", async () => {
    const accounts: Record<string, { profileId: string | null; verdict?: "revoked" }> = { "cy@example.com": { profileId: "profile_cy" } };
    await onCodeScreen(createFakeLive(accounts));
    accounts["cy@example.com"].verdict = "revoked";
    await act(async () => { type("code-input", GOOD_CODE); });
    expect(within(screen.getByTestId("code-error")).getByText("Access for this email was removed.")).toBeTruthy();
    expect(screen.queryByTestId("who")).toBeNull();
    expect(mockRouter.replace).not.toHaveBeenCalledWith("/artist/feed");
  });

  test("a network error on verify offers Retry that redeems the same code", async () => {
    const fake = createFakeLive(ACCOUNTS);
    await onCodeScreen(fake);
    fake.failNext("verifyCode", "network");
    await act(async () => { type("code-input", GOOD_CODE); });
    expect(within(screen.getByTestId("code-error")).getByText("Can't reach BeatHUB.")).toBeTruthy();
    await press("code-error-retry");
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/artist/feed"));
  });

  test("forbidden shows the way back to sign-in", async () => {
    const fake = createFakeLive(ACCOUNTS);
    await onCodeScreen(fake);
    fake.failNext("verifyCode", "forbidden");
    await act(async () => { type("code-input", GOOD_CODE); });
    expect(within(screen.getByTestId("code-error")).getByText("Please sign in again.")).toBeTruthy();
    await press("code-error-back");
    expect(mockRouter.replace).toHaveBeenCalledWith("/sign-in");
  });

  test("Resend shows the 60 second interval, then unlocks and sends a fresh code", async () => {
    jest.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z") });
    try {
      const fake = createFakeLive(ACCOUNTS);
      await onCodeScreen(fake);
      expect(screen.getByRole("button", { name: "Resend in 60s" })).toBeDisabled();
      await act(async () => { jest.advanceTimersByTime(20_000); });
      expect(screen.getByRole("button", { name: "Resend in 40s" })).toBeTruthy();
      await act(async () => { jest.advanceTimersByTime(40_000); });
      expect(screen.getByRole("button", { name: "Resend" })).not.toBeDisabled();
      await press("code-resend");
      expect(fake.calls.requestCode).toEqual(["cy@example.com", "cy@example.com"]);
      expect(screen.getByRole("button", { name: "Resend in 60s" })).toBeDisabled();
    } finally {
      jest.useRealTimers();
    }
  });

  test("Use another email goes back to a blank sign-in", async () => {
    await onCodeScreen(createFakeLive(ACCOUNTS));
    await press("code-other-email");
    expect(mockRouter.replace).toHaveBeenCalledWith("/sign-in");
    expect(screen.getByTestId("sign-in-email").props.value).toBe("");
  });
});

describe("first-time profile", () => {
  test("an admitted account with no profile completes one screen, then lands on role home", async () => {
    const fake = createFakeLive(ACCOUNTS);
    await mount(<><SignInScreen /><CodeScreen /></>, fake);
    type("sign-in-email", "new@example.com");
    await press("sign-in-send");
    await act(async () => { type("code-input", GOOD_CODE); });
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/create-profile"));
    expect(mockRouter.replace).not.toHaveBeenCalledWith("/artist/feed");
  });

  test("handle rules, a taken handle and success", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "new@example.com" });
    await mount(<CreateProfileScreen />, fake);
    await waitFor(() => expect(screen.getByTestId("profile-handle")).toBeTruthy());
    type("profile-handle", "ab");
    type("profile-name", "Fresh Face");
    await press("profile-continue");
    expect(screen.getByText("Handle: 3 to 24 letters, numbers or _.")).toBeTruthy();

    type("profile-handle", "adanightshift");
    await press("profile-continue");
    expect(screen.getByText("That handle is taken.")).toBeTruthy();

    type("profile-handle", "@Fresh_Face");
    await press("profile-continue");
    expect(fake.calls.acceptTerms).toContain(TERMS_VERSION);
    // No role picker: every new profile stores the unified default role, and Home opens.
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/artist/feed"));
    expect(screen.getByTestId("who").props.children).toMatch(/\|producer$/);
  });
});

describe("cold start session handling (entry route)", () => {
  test("a valid stored session opens role home with no sign-in screen", async () => {
    await mount(<Index />, createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" }));
    await waitFor(() => expect(mockRedirects).toContain("/artist/feed"));
    expect(mockRedirects).not.toContain("/sign-in");
    expect(screen.queryByTestId("welcome")).toBeNull();
  });

  test("no stored session opens Welcome with the Sign in CTA", async () => {
    await mount(<Index />, createFakeLive(ACCOUNTS));
    await waitFor(() => expect(screen.getByTestId("welcome-sign-in")).toBeTruthy());
    expect(mockRedirects).toEqual([]);
  });

  test("a revoked stored session goes back to sign-in with its mapped line", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "gone@example.com" });
    await mount(<><Index /><SignInScreen /></>, fake);
    await waitFor(() => expect(mockRedirects).toContain("/sign-in"));
    expect(screen.getByText("Access for this email was removed.")).toBeTruthy();
    expect(screen.queryByTestId("who")).toBeNull();
  });

  test("an offline restore lands on sign-in with Retry, and Retry restores the session", async () => {
    const fake = createFakeLive(ACCOUNTS, { startSignedInAs: "cy@example.com" });
    fake.failNext("getSession", "network");
    await mount(<><Index /><SignInScreen /></>, fake);
    await waitFor(() => expect(mockRedirects).toContain("/sign-in"));
    expect(screen.getByText("Can't reach BeatHUB.")).toBeTruthy();
    await press("sign-in-error-retry");
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/artist/feed"));
  });

  test("a stored session that still needs a profile opens profile creation", async () => {
    await mount(<Index />, createFakeLive(ACCOUNTS, { startSignedInAs: "new@example.com" }));
    await waitFor(() => expect(mockRedirects).toContain("/create-profile"));
  });

  test("a leftover demo identity is dropped when the live session says signed out", async () => {
    await AsyncStorage.setItem("bh.v2.session", JSON.stringify({ user: { id: "producer_kaiyo", email: "demo@beathub.app", name: "Demo User", handle: "@demo" }, role: "artist" }));
    await mount(<Index />, createFakeLive(ACCOUNTS));
    await waitFor(() => expect(screen.getByTestId("welcome-sign-in")).toBeTruthy());
    expect(screen.queryByTestId("who")).toBeNull();
    expect(mockRedirects).not.toContain("/artist/feed");
  });
});
