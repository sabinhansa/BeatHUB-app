// The chat and notification screens on a live session, against an in-memory server.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { createFakeLive } from "@/__tests__/support/fakeLive";
import { createFakeMessaging } from "@/__tests__/support/fakeMessaging";
import { metrics } from "@/__tests__/support/providers";
import { LiveSessionBridge } from "@/src/auth/LiveSessionBridge";
import { ConversationScreen } from "@/src/components/messages/ConversationScreen";
import { InboxScreen } from "@/src/components/messages/InboxScreen";
import { NotificationsScreen } from "@/src/components/notifications/NotificationsScreen";
import { ToastProvider } from "@/src/components/ToastProvider";
import { SandboxRepositoryError } from "@/src/repositories/sandboxRepository";
import { AppProvider } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter, useFocusEffect: jest.fn() }));
jest.mock("@react-navigation/native", () => ({ ...jest.requireActual("@react-navigation/native"), useIsFocused: () => true }));

const ROOM = "profile_bo+profile_cy";
let data: ReturnType<typeof useData>;
function Spy() { data = useData(); return null; }

/** Renders as Cy, with Bo on the other end. */
function open(ui: React.ReactNode) {
  const fake = createFakeLive({ "cy@example.com": { profileId: "profile_cy" } }, { startSignedInAs: "cy@example.com" });
  const server = createFakeMessaging();
  const bo = server.forAccount("profile_bo");
  const start = () => render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider>
        <DataProvider sandbox={{ ...fake.repository, messaging: server.forAccount("profile_cy") }}>
          <ToastProvider><LiveSessionBridge /><Spy />{ui}</ToastProvider>
        </DataProvider>
      </AppProvider>
    </SafeAreaProvider>,
  );
  const say = (text: string, id = text) => bo.openConversation("profile_cy").then(({ id: room }) => bo.send({ conversationId: room, clientId: id, text, card: null }));
  return { fake, server, bo, say, start };
}

beforeEach(() => jest.clearAllMocks());

test("the inbox holds real conversations only, updates live, and counts unread", async () => {
  const { say, start } = open(<InboxScreen />);
  await say("first");
  start();
  await screen.findByText("first");
  expect(screen.queryByText("Eli Marlowe")).toBeNull(); // no fixture threads
  await act(async () => { await say("second"); });
  await screen.findByText("second");
  expect(data.unreadCount).toBe(2);
});

test("an inbox that can't load says so and recovers", async () => {
  const { server, start, say } = open(<InboxScreen />);
  await say("hello");
  server.failNext("listConversations", new SandboxRepositoryError("network"), 6);
  start();
  fireEvent.press(await screen.findByTestId("messages-retry"));
  await screen.findByText("hello");
});

test("new message searches everyone on the server", async () => {
  const { start } = open(<InboxScreen />);
  start();
  fireEvent.press(await screen.findByTestId("messages-empty-new"));
  await screen.findByTestId("people-profile_dee");
  fireEvent.changeText(screen.getByTestId("people-search"), "bo");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 400)); }); // the search waits for a pause in typing
  expect(screen.queryByTestId("people-profile_dee")).toBeNull();
  expect(screen.getByTestId("people-profile_bo")).toBeTruthy();
});

test("a conversation sends, reads, and never answers by itself", async () => {
  const { bo, say, server, start } = open(<ConversationScreen threadId={ROOM} />);
  await say("yo");
  start();
  await screen.findByText("yo");
  await waitFor(async () => expect((await bo.getConversation(ROOM)).peerReadSeq).toBe(1));
  fireEvent.changeText(screen.getByTestId("composer-input"), "what's the price?");
  fireEvent.press(screen.getByTestId("composer-send"));
  await screen.findByTestId("ticks-sent");
  await act(async () => { await bo.markConversation(ROOM, 2, true); });
  await screen.findByTestId("ticks-read");
  expect(data.getThread(ROOM)!.thread.messages).toHaveLength(2);
  expect(server.calls.filter((call) => call === "send")).toHaveLength(2); // Bo's and mine
});

test("a failed message stays with a retry that works", async () => {
  const { say, server, start } = open(<ConversationScreen threadId={ROOM} />);
  await say("yo");
  start();
  await screen.findByText("yo");
  server.failNext("send", new SandboxRepositoryError("network"), 3);
  fireEvent.changeText(screen.getByTestId("composer-input"), "in a tunnel");
  fireEvent.press(screen.getByTestId("composer-send"));
  fireEvent.press(await screen.findByText("Not sent. Tap to retry"));
  await screen.findByTestId("ticks-sent");
  expect(screen.queryByText("Not sent. Tap to retry")).toBeNull();
});

test("an offer you received can be declined, one you sent can be withdrawn", async () => {
  const { bo, say, start } = open(<ConversationScreen threadId={ROOM} />);
  await say("offer coming");
  await bo.send({ conversationId: ROOM, clientId: "o1", text: null, card: { kind: "offer", listingId: "l1", optionKey: "premium", priceCents: 4000 } });
  start();
  fireEvent.press(await screen.findByText("Decline"));
  await screen.findByText("Declined");
  await act(async () => {
    await data.sendMessage(ROOM, { attachment: { kind: "offer", listingId: "l1", title: "Night Drive", artwork: { color: "#111111", ink: "#eeeeee", motif: 0 }, tierId: "premium", tierName: "Premium", priceCents: 4500, listCents: 5000, state: "pending" } });
  });
  fireEvent.press(await screen.findByLabelText("Withdraw"));
  await screen.findByText("Withdrawn");
});

test("a conversation that is gone says so", async () => {
  const { start } = open(<ConversationScreen threadId="profile_cy+profile_zed" />);
  start();
  await screen.findByText("This conversation is gone");
});

test("notifications show who and what, open their target, and clear the badge", async () => {
  const { server, start } = open(<NotificationsScreen />);
  server.notify("profile_cy", { actorCount: 3 });
  server.notify("profile_cy", { kind: "sale", actor: null, targetType: null, targetId: null, preview: "$40 for Night Drive" });
  start();
  const row = await screen.findByLabelText(/^New\. Bo and 2 others liked Night Drive/);
  expect(screen.getByLabelText(/^New\. You made a sale: \$40 for Night Drive/)).toBeTruthy();
  await waitFor(() => expect(data.notifications.unread).toBe(0));
  expect(screen.getByText("New")).toBeTruthy(); // still marked while you look
  expect(screen.queryByText("Earlier")).toBeNull();
  fireEvent.press(row);
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/post/[id]", params: { id: "post_1" } }, { withAnchor: true });
});

test("a new follower can be followed back from the list", async () => {
  const { server, start } = open(<NotificationsScreen />);
  server.notify("profile_cy", { kind: "follow", actor: { id: "profile_new", handle: "new", displayName: "New", avatar: null }, targetType: "profile", targetId: "profile_new", preview: null });
  start();
  await screen.findByLabelText(/started following you/);
  const button = screen.getByTestId(/^notification-follow-/);
  await act(async () => { fireEvent.press(button); });
  expect(screen.queryByTestId(/^notification-follow-/)).toBeNull();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

test("signing out drops every conversation", async () => {
  const { say, start } = open(<InboxScreen />);
  await say("secret");
  start();
  await screen.findByText("secret");
  await act(async () => { await data.sandboxAuth!.signOut(); });
  expect(screen.queryByText("secret")).toBeNull();
  expect(data.listThreads()).toEqual([]);
  expect(data.unreadCount).toBe(0);
});

test("one of their messages can be reported from the menu, and the person blocked", async () => {
  const { fake, say, start } = open(<ConversationScreen threadId={ROOM} />);
  await say("pay me or else");
  start();
  const text = await screen.findByText("pay me or else");
  const { id } = data.getThread(ROOM)!.thread.messages[0];
  expect(text).toBeTruthy();
  expect(screen.queryByTestId(`pick-${id}`)).toBeNull();
  fireEvent.press(screen.getByTestId("conversation-menu"));
  fireEvent.press(await screen.findByTestId("person-report-message"));
  fireEvent.press(await screen.findByTestId(`pick-${id}`));
  fireEvent.press(await screen.findByText("Harassment or threats"));
  await screen.findByTestId("report-done");
  expect(fake.calls.report).toEqual([["message", id, "harassment"]]);
  fireEvent.press(screen.getByTestId("report-block"));
  await waitFor(() => expect(fake.calls.block).toEqual([["profile_bo", true]]));
});
