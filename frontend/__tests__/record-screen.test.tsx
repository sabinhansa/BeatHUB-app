// Issue 34: Record: one action per stage over the beat context (idle, recording, review).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";

import { MAX_TAKE_SECONDS, RecordScreen } from "@/src/components/record/RecordScreen";
import { mockRepository } from "@/src/repositories/mockRepository";

import { NEW_USER, Providers } from "./support/providers";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

const { __mic: mic, __players: players, setAudioModeAsync } = jest.requireMock("expo-audio");
const { __present: present } = jest.requireMock("expo-file-system/legacy");

/** A beat with bundled sound, longer than a take. */
const LONG_BEAT = "beat_fx_24";
const labels = () => screen.getAllByRole("button").map((button) => button.props.accessibilityLabel);
const press = (name: string) => act(async () => { fireEvent.press(screen.getByRole("button", { name })); });

async function mount(id = LONG_BEAT) {
  const handlers = { onBack: jest.fn(), onKept: jest.fn() };
  render(<Providers user={NEW_USER}><RecordScreen id={id} {...handlers} /></Providers>);
  await waitFor(() => expect(screen.getByTestId("record-screen")).toBeTruthy());
  return handlers;
}
async function record() {
  await press("Start recording");
  await waitFor(() => expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy());
  await waitFor(() => expect(screen.getByTestId("record-timer")).toHaveTextContent("0:02"));
  await press("Stop");
  await waitFor(() => expect(screen.getByRole("button", { name: "Keep take" })).toBeTruthy());
}

beforeEach(async () => {
  jest.clearAllMocks();
  players.length = 0;
  Object.assign(mic, { permission: { granted: true, canAskAgain: true }, recording: false, headStartMs: 2000 });
  await AsyncStorage.clear();
});

describe("Record", () => {
  test("each stage has one primary action over the beat context", async () => {
    await mount();
    expect(screen.getByTestId("record-beat-title")).toBeTruthy();
    expect(labels()).toEqual(["Close", "Start recording"]);

    await press("Start recording");
    expect(screen.getByTestId("record-status")).toHaveTextContent("Recording…");
    expect(screen.getByTestId("record-meter")).toBeTruthy();
    expect(labels()).toEqual(["Close", "Stop"]);
    await waitFor(() => expect(screen.getByTestId("record-timer")).toHaveTextContent("0:02"));

    await press("Stop");
    expect(labels()).toEqual(["Close", "Move the voice earlier", "Move the voice later", "Play take", "Keep take", "Retake"]);
  });

  test("the beat plays while the microphone records, and playback goes back to the speaker after", async () => {
    await mount();
    await press("Start recording");
    expect(setAudioModeAsync).toHaveBeenLastCalledWith({ playsInSilentMode: true, allowsRecording: true });
    const [beat] = players;
    expect(beat.play).toHaveBeenCalled();
    expect(mic.recording).toBe(true);
    await waitFor(() => expect(screen.getByTestId("record-timer")).toHaveTextContent("0:02"));
    await press("Stop");
    expect(beat.pause).toHaveBeenCalled();
    expect(mic.recording).toBe(false);
    expect(setAudioModeAsync).toHaveBeenLastCalledWith({ playsInSilentMode: true, allowsRecording: false });
  });

  test("the timer counts while recording and Retake returns to idle", async () => {
    mic.headStartMs = 0;
    await mount();
    jest.useFakeTimers();
    try {
      await press("Start recording");
      act(() => { jest.advanceTimersByTime(3000); });
      expect(screen.getByTestId("record-timer")).toHaveTextContent("0:03");
      await press("Stop");
      await press("Retake");
      expect(screen.getByTestId("record-timer")).toHaveTextContent("0:00");
      expect(screen.getByRole("button", { name: "Start recording" })).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  test("a take stops itself at the 60 second demo limit", async () => {
    mic.headStartMs = MAX_TAKE_SECONDS * 1000;
    await mount();
    await press("Start recording");
    await waitFor(() => expect(screen.getByRole("button", { name: "Keep take" })).toBeTruthy());
  });

  test("a call that takes the microphone away keeps what was recorded", async () => {
    await mount();
    await press("Start recording");
    await waitFor(() => expect(screen.getByTestId("record-timer")).toHaveTextContent("0:02"));
    mic.recording = false;
    await waitFor(() => expect(screen.getByRole("button", { name: "Keep take" })).toBeTruthy());
  });

  test("without microphone access it says why, and points to Settings once iOS stops asking", async () => {
    mic.permission = { granted: false, canAskAgain: true };
    await mount();
    await press("Start recording");
    expect(screen.getByTestId("record-error")).toHaveTextContent(/needs the microphone/);
    expect(screen.queryByTestId("record-settings")).toBeNull();
    mic.permission = { granted: false, canAskAgain: false };
    await press("Start recording");
    expect(screen.getByTestId("record-error")).toHaveTextContent(/Turn it on in Settings/);
    expect(screen.getByTestId("record-settings")).toBeTruthy();
    expect(mic.recording).toBe(false);
  });

  test("a slip of the finger is not kept as a take", async () => {
    mic.headStartMs = 0;
    await mount();
    await press("Start recording");
    await press("Stop");
    expect(screen.getByTestId("record-error")).toHaveTextContent(/too short/);
    expect(screen.getByRole("button", { name: "Start recording" })).toBeTruthy();
  });

  test("Keep take moves the recording into this person's folder and opens the draft", async () => {
    const handlers = await mount();
    await record();
    await press("Move the voice earlier");
    expect(screen.getByTestId("record-timing-value")).toHaveTextContent("20 ms earlier");
    await press("Keep take");
    await waitFor(() => expect(handlers.onKept).toHaveBeenCalledWith(expect.stringMatching(/^draft_/)));
    const [demo] = (await mockRepository.load(NEW_USER.id)).demos;
    expect(demo).toMatchObject({ beatId: LONG_BEAT, status: "draft", take: { extension: "m4a", withBeat: true, leadMs: 20 } });
    expect([...present]).toContain(`file:///documents/takes/${NEW_USER.id}/${demo.take!.file}`);
  });

  test("without headphones the beat is already in the recording, so it is not mixed in again", async () => {
    const handlers = await mount();
    fireEvent.press(screen.getByTestId("record-headphones"));
    await record();
    expect(screen.queryByTestId("record-timing")).toBeNull();
    await press("Keep take");
    await waitFor(() => expect(handlers.onKept).toHaveBeenCalled());
    expect((await mockRepository.load(NEW_USER.id)).demos[0].take).toMatchObject({ withBeat: false });
  });

  test("a failed save keeps the take and offers Try again", async () => {
    const save = jest.spyOn(mockRepository, "saveDemo").mockRejectedValueOnce(new Error("disk"));
    const handlers = await mount();
    await record();
    await press("Keep take");
    await waitFor(() => expect(screen.getByTestId("record-error")).toBeTruthy());
    expect(handlers.onKept).not.toHaveBeenCalled();
    await press("Try again");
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
