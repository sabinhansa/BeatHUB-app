import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import React from "react";
import { StyleSheet, Text, ViewStyle } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ARTIST_TABS, NightVoltTabBar, TAB_PILL } from "@/src/components/navigation/TabBar";
import { color } from "@/src/theme";
import { CreateButton } from "@/src/components/navigation/CreateButton";
import { RouteRecovery } from "@/src/components/navigation/RouteRecovery";
import { WelcomeScreen } from "@/src/components/welcome/WelcomeScreen";
import { AppProvider, DEMO_USER } from "@/src/store/AppContext";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), canGoBack: jest.fn(() => false) };
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  Tabs: () => null,
}));
// The Create menu anchors to its button; jsdom-like tests have no layout, so give it a rect.
jest.mock("@/src/components/ui/Popover", () => ({
  ...jest.requireActual("@/src/components/ui/Popover"),
  useAnchor: () => ({ ref: { current: null }, measure: async () => ({ x: 171, y: 780, width: 48, height: 32 }) }),
}));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

async function wrap(node: React.ReactNode) {
  const utils = render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider>{node}</AppProvider>
    </SafeAreaProvider>,
  );
  await act(async () => {}); // let the local session hydrate
  return utils;
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockParams = {};
  await AsyncStorage.clear();
});

describe("Welcome / demo entry (PM: one sentence, one CTA)", () => {
  test("is one sentence and exactly one visible action", async () => {
    await wrap(<WelcomeScreen />);
    expect(screen.getByText("Find a beat and make it yours.")).toBeTruthy();
    expect(screen.queryByText(/Swipe through beats/)).toBeNull(); // no explanatory paragraph
    expect(screen.queryAllByRole("radio")).toHaveLength(0); // the role picker moved to Profile settings
    expect(screen.queryByTestId("welcome-role")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    // The local demo identity is still disclosed, to assistive tech, on the one action.
    expect(screen.getByRole("button", { name: "Enter demo" })).toHaveProp("accessibilityHint", expect.stringContaining(DEMO_USER.name));
  });

  test("a fresh demo reaches Home in one tap and stores the session", async () => {
    await wrap(<WelcomeScreen />);
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Enter demo" })); });
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).toHaveBeenCalledWith("/artist/feed");
    await waitFor(async () => {
      const session = JSON.parse((await AsyncStorage.getItem("bh.v2.session")) ?? "null");
      expect(session).toEqual({ user: DEMO_USER, role: "artist" });
    });
  });

  test("a legacy ?role=producer link enters the same Home, without showing a picker", async () => {
    mockParams = { role: "producer" };
    await wrap(<WelcomeScreen />);
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Enter demo" })).toHaveProp("accessibilityHint", expect.not.stringMatching(/Studio|role/i));
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Enter demo" })); });
    expect(mockRouter.replace).toHaveBeenCalledWith("/artist/feed");
  });
});

describe("route recovery", () => {
  test("one short message and one Home action (Welcome when signed out)", async () => {
    await wrap(<RouteRecovery path="/nowhere" />);
    expect(screen.getByText("Page not found")).toBeTruthy();
    expect(screen.getByTestId("route-recovery-path")).toHaveTextContent("/nowhere");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    fireEvent.press(screen.getByRole("button", { name: "Home" }));
    expect(mockRouter.replace).toHaveBeenCalledWith("/");
  });

  test("keeps a single action even when there is history (system Back covers it)", async () => {
    mockRouter.canGoBack.mockReturnValue(true);
    await wrap(<RouteRecovery title="Beat not found" message="This beat isn’t here." />);
    expect(screen.getByText("Beat not found")).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});

describe("Night Volt tab bar", () => {
  function tabProps(names: string[], index: number) {
    const routes = names.map((name) => ({ key: `${name}-key`, name, params: undefined }));
    const navigation = { emit: jest.fn(() => ({ defaultPrevented: false })), navigate: jest.fn() };
    const descriptors = Object.fromEntries(routes.map((r) => [r.key, { options: {} }]));
    return { state: { index, routes }, descriptors, navigation, insets: { top: 0, right: 0, bottom: 34, left: 0 } };
  }

  test("one bar for everybody: Home, Shop, Messages and Profile (Create is the centre button after Shop)", () => {
    expect(ARTIST_TABS.map((t) => t.title)).toEqual(["Home", "Shop", "Messages", "Profile"]);
  });

  test("bar: 52 dp body, 48 dp targets, 11 sp labels", () => {
    const specs = ARTIST_TABS;
    const props = tabProps(specs.map((t) => t.name), 0);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<NightVoltTabBar {...(props as any)} specs={specs} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(specs.length);
    for (const tab of tabs) {
      const style = StyleSheet.flatten(tab.props.style) as ViewStyle;
      expect(style.minHeight).toBe(52);
      expect(Number(style.minWidth)).toBeGreaterThanOrEqual(48);
      expect(StyleSheet.flatten(within(tab).getByText(tab.props.accessibilityLabel).props.style).fontSize).toBe(11);
    }
  });

  test("exposes a tablist with the selected tab and navigates on press", () => {
    const props = tabProps(["feed", "shop", "profile"], 0);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<NightVoltTabBar {...(props as any)} specs={ARTIST_TABS} />);
    expect(screen.getByRole("tab", { name: "Home" })).toHaveProp("accessibilityState", { selected: true });
    expect(screen.getByRole("tab", { name: "Profile" })).toHaveProp("accessibilityState", { selected: false });
    fireEvent.press(screen.getByRole("tab", { name: "Profile" }));
    expect(props.navigation.navigate).toHaveBeenCalledWith("profile", undefined);
    fireEvent.press(screen.getByRole("tab", { name: "Home" }));
    expect(props.navigation.navigate).toHaveBeenCalledTimes(1); // already focused: no navigation
  });

  test("puts the centre slot after Home and Shop and matches a folder route named shop/index", () => {
    const props = tabProps(["feed", "shop/index", "profile"], 1);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<NightVoltTabBar {...(props as any)} specs={ARTIST_TABS} center={<Text testID="centre">+</Text>} centerAfter={2} />);
    expect(screen.getByRole("tab", { name: "Shop" })).toHaveProp("accessibilityState", { selected: true });
    const order = screen.root.findAll((n: { props: { testID?: string } }) => typeof n.props.testID === "string" && /^(tab-(home|shop|messages|profile)$|centre)/.test(n.props.testID), { deep: true })
      .map((n: { props: { testID?: string } }) => n.props.testID)
      .filter((id: string | undefined, i: number, all: (string | undefined)[]) => all.indexOf(id) === i);
    expect(order).toEqual(["tab-home", "tab-shop", "centre", "tab-profile"]);
  });

  test("five exactly equal slots: tabs and the Create button share the bar width, the pill sits behind the active icon", () => {
    const props = tabProps(["feed", "shop", "messages", "profile"], 3);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<NightVoltTabBar {...(props as any)} specs={ARTIST_TABS} center={<Text testID="centre">+</Text>} centerAfter={2} />);
    act(() => { fireEvent(screen.getByTestId("tab-row"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 52 } } }); });
    const widths = ["tab-home", "tab-shop", "tab-slot-center", "tab-messages", "tab-profile"]
      .map((id) => (StyleSheet.flatten(screen.getByTestId(id).props.style) as ViewStyle).width);
    expect(widths).toEqual([78, 78, 78, 78, 78]);
    expect(screen.getByTestId("tab-indicator")).toBeTruthy();
    expect(TAB_PILL.width).toBeLessThanOrEqual(78);
  });

  test("Messages sits after the centre button and carries an unread badge", () => {
    const props = tabProps(["feed", "shop", "messages", "profile"], 0);
    (props.descriptors["messages-key"] as { options: Record<string, unknown> }).options = { tabBarBadge: 3 };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<NightVoltTabBar {...(props as any)} specs={ARTIST_TABS} center={<Text testID="centre">+</Text>} centerAfter={2} />);
    expect(screen.getByRole("tab", { name: "Messages, 3 unread" })).toBeTruthy();
    expect(screen.getByTestId("tab-messages-badge", { includeHiddenElements: true })).toHaveTextContent("3");
  });

  test("the Profile tab shows your photo in a circle outlined in blue, and your initial without one", () => {
    const props = tabProps(["feed", "shop", "messages", "profile"], 0);
    const bar = (uri?: string) => (
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      <NightVoltTabBar {...(props as any)} specs={ARTIST_TABS} person={{ name: "Kaiyo West", seed: "kaiyo", uri }} />
    );
    const hidden = { includeHiddenElements: true };
    render(bar("file:///me.jpg"));
    expect(screen.getByTestId("tab-profile-avatar-image-photo", hidden)).toHaveProp("source", { uri: "file:///me.jpg" });
    const ring = StyleSheet.flatten(screen.getByTestId("tab-profile-avatar", hidden).props.style) as ViewStyle;
    expect(ring).toMatchObject({ borderColor: color.primary, borderWidth: 2, borderRadius: Number(ring.width) / 2 });
    screen.rerender(bar());
    expect(screen.getByTestId("tab-profile-avatar-image", hidden)).toHaveTextContent("K");
  });
});

describe("Create menu (one menu for everybody)", () => {
  test("offers Record a demo, Post a beat and Post to Shop", async () => {
    await wrap(<CreateButton />);
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Create" })); });
    await waitFor(() => expect(screen.getByTestId("create-menu")).toBeTruthy());
    expect(screen.getByText("Record a demo")).toBeTruthy();
    expect(screen.getByText("Post to Shop")).toBeTruthy();
    fireEvent.press(screen.getByText("Post a beat"));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/beat-editor", params: {} }), { timeout: 6000 });
  });

  test("Record a demo opens the beat picker, not a beat chosen for you", async () => {
    await wrap(<CreateButton />);
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Create" })); });
    fireEvent.press(await screen.findByText("Record a demo"));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/record"), { timeout: 6000 });
  });
});
