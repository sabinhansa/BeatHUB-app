// Issue 34: Feedback is one short sheet with a message field and a confirmation. Signed-in people's
// messages go to the server; the offline demo keeps them on the device.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { AccessibilityInfo } from "react-native";

import { FeedbackProvider, useFeedback } from "@/src/components/FeedbackProvider";
import { Button } from "@/src/components/ui";
import { mockRepository } from "@/src/repositories/mockRepository";
import { type SandboxRepository, SandboxRepositoryError } from "@/src/repositories/sandboxRepository";

import { NEW_USER, Providers, tester } from "./support/providers";

function Opener() {
  const { openFeedback } = useFeedback();
  return <Button label="Open feedback" onPress={openFeedback} />;
}

function mount(sendFeedback?: SandboxRepository["sendFeedback"]) {
  const sandbox = Object.assign(tester(), { sendFeedback });
  render(<Providers user={NEW_USER} sandbox={sandbox}><FeedbackProvider><Opener /></FeedbackProvider></Providers>);
  fireEvent.press(screen.getByRole("button", { name: "Open feedback" }));
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockImplementation(() => Promise.resolve(true));
});

describe("Feedback sheet", () => {
  test("Send needs a message, saves it locally and confirms", async () => {
    const submit = jest.spyOn(mockRepository, "submitFeedback");
    mount();
    expect(screen.getByRole("button", { name: "Send" })).toHaveProp("accessibilityState", expect.objectContaining({ disabled: true }));
    fireEvent.changeText(screen.getByLabelText("Feedback message"), "Saved grid is great");
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Send" })); });
    await waitFor(() => expect(screen.getByTestId("feedback-success")).toBeTruthy());
    expect(submit).toHaveBeenCalledWith(expect.any(String), { id: expect.any(String), message: "Saved grid is great" });
    expect(screen.getByText(/Saved on this device only/)).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByTestId("feedback-sheet")).toBeNull());
  });

  test("a failed save keeps the message and offers Try again", async () => {
    jest.spyOn(mockRepository, "submitFeedback").mockRejectedValueOnce(new Error("disk"));
    mount();
    fireEvent.changeText(screen.getByLabelText("Feedback message"), "hello");
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Send" })); });
    await waitFor(() => expect(screen.getByTestId("feedback-error")).toBeTruthy());
    expect(screen.getByLabelText("Feedback message")).toHaveProp("value", "hello");
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Try again" })); });
    await waitFor(() => expect(screen.getByTestId("feedback-success")).toBeTruthy());
  });

  test("a signed-in person's message goes to the team, and a retry keeps its id", async () => {
    const local = jest.spyOn(mockRepository, "submitFeedback");
    const send = jest.fn().mockRejectedValueOnce(new SandboxRepositoryError("rate_limited")).mockResolvedValue(undefined);
    mount(send);
    const press = (name: string) => act(async () => { fireEvent.press(screen.getByRole("button", { name })); });
    fireEvent.changeText(screen.getByLabelText("Feedback message"), "The feed is great");
    await press("Send");
    await waitFor(() => expect(screen.getByTestId("feedback-error")).toBeTruthy());
    await press("Try again");
    await waitFor(() => expect(screen.getByText("Sent to the BeatHUB team.")).toBeTruthy());
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]).toEqual(send.mock.calls[0]);
    expect(send).toHaveBeenLastCalledWith({ id: expect.any(String), message: "The feed is great" }, { platform: "ios", appVersion: null });
    expect(local).not.toHaveBeenCalled();
  });

  test("words changed after a failure are sent as a new message", async () => {
    const send = jest.fn().mockRejectedValueOnce(new SandboxRepositoryError("rate_limited")).mockResolvedValue(undefined);
    mount(send);
    const press = (name: string) => act(async () => { fireEvent.press(screen.getByRole("button", { name })); });
    fireEvent.changeText(screen.getByLabelText("Feedback message"), "First");
    await press("Send");
    await waitFor(() => expect(screen.getByTestId("feedback-error")).toBeTruthy());
    fireEvent.changeText(screen.getByLabelText("Feedback message"), "Second");
    await press("Try again");
    await waitFor(() => expect(screen.getByTestId("feedback-success")).toBeTruthy());
    expect(send.mock.calls[1][0].message).toBe("Second");
    expect(send.mock.calls[1][0].id).not.toBe(send.mock.calls[0][0].id);
  });
});
