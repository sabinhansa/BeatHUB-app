// Issue 34: Demo detail: plays the take, links to its beat, edits behind one secondary action.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React, { useEffect } from "react";

import { DemoDetailScreen } from "@/src/components/demo/DemoDetailScreen";
import { mockRepository } from "@/src/repositories/mockRepository";
import { useData } from "@/src/store/DataContext";
import type { Demo } from "@/src/types";

import { NEW_USER, Providers } from "./support/providers";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

const DEMO: Demo = { id: "d1", beatId: "beat_fx_22", beatTitle: "Static Bloom", producerName: "Ada Fixture", notes: "Hook idea", durationLabel: "0:08", status: "draft", createdAt: "2026-01-01T00:00:00Z" };

function Seed() {
  const { saveDemo, loadedUserId } = useData();
  useEffect(() => { if (loadedUserId === NEW_USER.id) void saveDemo(DEMO); }, [loadedUserId, saveDemo]);
  return null;
}

function mount(id = "d1") {
  const handlers = { onBack: jest.fn(), onOpenBeat: jest.fn() };
  render(<Providers user={NEW_USER}><Seed /><DemoDetailScreen id={id} {...handlers} /></Providers>);
  return handlers;
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe("Demo detail", () => {
  test("plays and pauses the take, and links to its beat", async () => {
    const handlers = mount();
    await waitFor(() => expect(screen.getByTestId("demo-detail")).toBeTruthy());
    jest.useFakeTimers();
    try {
      fireEvent.press(screen.getByRole("button", { name: "Play take" }));
      act(() => { jest.advanceTimersByTime(2000); });
      expect(screen.getByText("0:02 / 0:08")).toBeTruthy();
      fireEvent.press(screen.getByRole("button", { name: "Pause take" }));
      act(() => { jest.advanceTimersByTime(2000); });
      expect(screen.getByText("0:02 / 0:08")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
    fireEvent.press(screen.getByRole("button", { name: "Open beat Static Bloom" }));
    expect(handlers.onOpenBeat).toHaveBeenCalledWith("beat_fx_22");
  });

  test("editing is one secondary action that shows Save edits and persists", async () => {
    mount();
    await waitFor(() => expect(screen.getByTestId("demo-detail")).toBeTruthy());
    expect(screen.queryByTestId("demo-notes")).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Edit" }));
    fireEvent.changeText(screen.getByTestId("demo-notes"), "Better hook");
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Save edits" })); });
    await waitFor(() => expect(screen.getByTestId("demo-saved")).toBeTruthy());
    expect(screen.getByTestId("demo-notes-text")).toHaveTextContent("Better hook");
    expect((await mockRepository.load(NEW_USER.id)).demos[0].notes).toBe("Better hook");
  });

  test("Cancel leaves the notes alone, and a draft can be posted", async () => {
    mount();
    await waitFor(() => expect(screen.getByTestId("demo-detail")).toBeTruthy());
    fireEvent.press(screen.getByRole("button", { name: "Edit" }));
    fireEvent.changeText(screen.getByTestId("demo-notes"), "scratch");
    fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("demo-notes-text")).toHaveTextContent("Hook idea");
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Post demo" })); });
    await waitFor(() => expect(screen.getByTestId("demo-status")).toHaveTextContent("Posted"));
    expect(screen.queryByRole("button", { name: "Post demo" })).toBeNull();
  });

  test("a failed save shows one message and keeps the edit open", async () => {
    mount();
    await waitFor(() => expect(screen.getByTestId("demo-detail")).toBeTruthy());
    jest.spyOn(mockRepository, "saveDemo").mockRejectedValueOnce(new Error("disk"));
    fireEvent.press(screen.getByRole("button", { name: "Edit" }));
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Save edits" })); });
    await waitFor(() => expect(screen.getByTestId("demo-error")).toBeTruthy());
    expect(screen.getByTestId("demo-notes")).toBeTruthy();
  });

  test("an unknown demo shows not found with Home and Back", async () => {
    const handlers = mount("nope");
    await waitFor(() => expect(screen.getByTestId("demo-not-found")).toBeTruthy());
    fireEvent.press(screen.getByTestId("demo-not-found-home"));
    expect(mockRouter.replace).toHaveBeenCalled();
    fireEvent.press(screen.getByRole("button", { name: "Back" }));
    expect(handlers.onBack).toHaveBeenCalled();
  });
});
