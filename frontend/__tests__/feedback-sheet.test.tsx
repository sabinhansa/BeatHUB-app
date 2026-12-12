// Issue 34: Feedback is one short sheet with a message field and a local confirmation.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { AccessibilityInfo } from "react-native";

import { FeedbackProvider, useFeedback } from "@/src/components/FeedbackProvider";
import { Button } from "@/src/components/ui";
import { mockRepository } from "@/src/repositories/mockRepository";

import { NEW_USER, Providers } from "./support/providers";

function Opener() {
  const { openFeedback } = useFeedback();
  return <Button label="Open feedback" onPress={openFeedback} />;
}

function mount() {
  render(<Providers user={NEW_USER}><FeedbackProvider><Opener /></FeedbackProvider></Providers>);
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
    expect(submit).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ tried: "Saved grid is great" }));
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
});
