// Issue 34: Record: one action per stage over the beat context (idle, recording, review).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";

import { MAX_TAKE_SECONDS, RecordScreen } from "@/src/components/record/RecordScreen";
import { mockRepository } from "@/src/repositories/mockRepository";

import { NEW_USER, Providers } from "./support/providers";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

const labels = () => screen.getAllByRole("button").map((button) => button.props.accessibilityLabel);

async function mount(id = "beat_fx_22") {
  const handlers = { onBack: jest.fn(), onKept: jest.fn() };
  render(<Providers user={NEW_USER}><RecordScreen id={id} {...handlers} /></Providers>);
  await waitFor(() => expect(screen.getByTestId("record-screen")).toBeTruthy());
  return handlers;
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe("Record", () => {
  test("each stage has one primary action over the beat context", async () => {
    await mount();
    expect(screen.getByTestId("record-beat-title")).toBeTruthy();
    expect(labels()).toEqual(["Close", "Start recording"]);

    fireEvent.press(screen.getByRole("button", { name: "Start recording" }));
    expect(screen.getByTestId("record-status")).toHaveTextContent("Recording…");
    expect(screen.getByTestId("record-meter")).toBeTruthy();
    expect(labels()).toEqual(["Close", "Stop"]);

    fireEvent.press(screen.getByRole("button", { name: "Stop" }));
    expect(labels()).toEqual(["Close", "Keep take", "Retake"]);
  });

  test("the timer counts while recording and Retake returns to idle", async () => {
    jest.useFakeTimers();
    try {
      await mount();
      fireEvent.press(screen.getByRole("button", { name: "Start recording" }));
      act(() => { jest.advanceTimersByTime(3000); });
      expect(screen.getByTestId("record-timer")).toHaveTextContent("0:03");
      fireEvent.press(screen.getByRole("button", { name: "Stop" }));
      fireEvent.press(screen.getByRole("button", { name: "Retake" }));
      expect(screen.getByTestId("record-timer")).toHaveTextContent("0:00");
      expect(screen.getByRole("button", { name: "Start recording" })).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  test("a take stops itself at the 60 second demo limit", async () => {
    jest.useFakeTimers();
    try {
      await mount();
      fireEvent.press(screen.getByRole("button", { name: "Start recording" }));
      act(() => { jest.advanceTimersByTime(MAX_TAKE_SECONDS * 1000); });
      expect(screen.getByRole("button", { name: "Keep take" })).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  test("Keep take saves a draft on this beat and opens it", async () => {
    const handlers = await mount();
    fireEvent.press(screen.getByRole("button", { name: "Start recording" }));
    fireEvent.press(screen.getByRole("button", { name: "Stop" }));
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Keep take" })); });
    await waitFor(() => expect(handlers.onKept).toHaveBeenCalledWith(expect.stringMatching(/^draft_/)));
    const saved = await mockRepository.load(NEW_USER.id);
    expect(saved.demos[0]).toMatchObject({ beatId: "beat_fx_22", status: "draft" });
  });

  test("a failed save keeps the take and offers Try again", async () => {
    const save = jest.spyOn(mockRepository, "saveDemo").mockRejectedValueOnce(new Error("disk"));
    const handlers = await mount();
    fireEvent.press(screen.getByRole("button", { name: "Start recording" }));
    fireEvent.press(screen.getByRole("button", { name: "Stop" }));
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Keep take" })); });
    await waitFor(() => expect(screen.getByTestId("record-error")).toBeTruthy());
    expect(handlers.onKept).not.toHaveBeenCalled();
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Try again" })); });
    await waitFor(() => expect(handlers.onKept).toHaveBeenCalled());
    expect(save).toHaveBeenCalledTimes(2);
  });

  test("an unknown beat shows not found with a way back", async () => {
    const handlers = { onBack: jest.fn(), onKept: jest.fn() };
    render(<Providers user={NEW_USER}><RecordScreen id="nope" {...handlers} /></Providers>);
    await waitFor(() => expect(screen.getByTestId("record-not-found")).toBeTruthy());
    fireEvent.press(screen.getByRole("button", { name: "Back" }));
    expect(handlers.onBack).toHaveBeenCalled();
  });
});
