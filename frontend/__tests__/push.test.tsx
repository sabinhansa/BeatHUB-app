// Push on the phone: asks only after a tap, registers the signed-in account, and opens what was tapped.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";

import { PushPrompt } from "@/src/components/notifications/PushPrompt";
import { deservesBanner, loadPush, showingConversation } from "@/src/notifications/push";
import { PushBridge, pushTarget } from "@/src/notifications/PushBridge";

const mockRouter = { push: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { executionEnvironment: "standalone", expoConfig: { extra: { eas: { projectId: "p1" } } } }, ExecutionEnvironment: { StoreClient: "storeClient" } }));
const mockPermission = { granted: false, canAskAgain: true };
const mockTaps: ((response: unknown) => void)[] = [];
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ ...mockPermission })),
  requestPermissionsAsync: jest.fn(async () => { mockPermission.granted = true; return { ...mockPermission }; }),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: "ExponentPushToken[x]" })),
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn((listen) => { mockTaps.push(listen); return { remove: jest.fn() }; }),
  addPushTokenListener: jest.fn(() => ({ remove: jest.fn() })),
  setBadgeCountAsync: jest.fn(async () => true),
  unregisterForNotificationsAsync: jest.fn(async () => undefined),
}));
const mockRegister = jest.fn(async () => undefined);
let mockUser: { id: string } | null = { id: "me" };
let mockData = { notifications: { registerPush: mockRegister as unknown, unread: 2 }, unreadCount: 3, loadedUserId: "me" as string | null };
jest.mock("@/src/store/AppContext", () => ({ useApp: () => ({ user: mockUser }) }));
jest.mock("@/src/store/DataContext", () => ({ useData: () => mockData }));

const mockConstants = jest.requireMock("expo-constants").default;
const push = jest.requireMock("expo-notifications");
const App = () => <><PushBridge /><PushPrompt /></>;

test("nothing loads without a project id or in Expo Go", () => {
  mockConstants.expoConfig = {};
  expect(loadPush()).toBeNull();
  mockConstants.expoConfig = { extra: { eas: { projectId: "p1" } } };
  mockConstants.executionEnvironment = "storeClient";
  expect(loadPush()).toBeNull();
  mockConstants.executionEnvironment = "standalone";
  expect(loadPush()).not.toBeNull();
});

test("asks after a tap, registers, sets the badge, opens a tapped push, and lets go on sign-out", async () => {
  const view = render(<App />);
  const button = await screen.findByTestId("push-prompt-on");
  expect(push.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(mockRegister).not.toHaveBeenCalled();
  fireEvent.press(button);
  await waitFor(() => expect(mockRegister).toHaveBeenCalledWith("ExponentPushToken[x]", "ios"));
  expect(screen.queryByTestId("push-prompt")).toBeNull();
  expect(push.setBadgeCountAsync).toHaveBeenLastCalledWith(5);

  // A tap waits until the account's data is there.
  mockData = { ...mockData, loadedUserId: null };
  view.rerender(<App />);
  act(() => mockTaps.at(-1)!({ notification: { request: { content: { data: { type: "message", conversationId: "c1" } } } } }));
  expect(mockRouter.push).not.toHaveBeenCalled();
  mockData = { ...mockData, loadedUserId: "me" };
  view.rerender(<App />);
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/artist/messages/[threadId]", params: { threadId: "c1" } }, { withAnchor: true });
  expect(mockRouter.push).toHaveBeenCalledTimes(1);

  mockUser = null;
  view.rerender(<App />);
  expect(push.unregisterForNotificationsAsync).toHaveBeenCalledTimes(1);
});

test("the conversation on screen needs no banner", () => {
  const leave = showingConversation("c1");
  expect(deservesBanner({ conversationId: "c1" })).toBe(false);
  expect(deservesBanner({ conversationId: "c2" })).toBe(true);
  expect(deservesBanner({ type: "notification" })).toBe(true);
  leave();
  expect(deservesBanner({ conversationId: "c1" })).toBe(true);
});

test("a push leads to its conversation, post or person, and unknown ones nowhere", () => {
  expect(pushTarget({ type: "notification", kind: "like", targetType: "post", targetId: "b1" })).toEqual({ pathname: "/post/[id]", params: { id: "b1" } });
  expect(pushTarget({ type: "notification", kind: "follow", targetType: "profile", targetId: "p1" })).toEqual({ pathname: "/profile/[id]", params: { id: "p1" } });
  expect(pushTarget({ type: "message" })).toBeNull();
  expect(pushTarget({ type: "notification", targetType: "galaxy", targetId: "x" })).toBeNull();
  expect(pushTarget(null)).toBeNull();
});
