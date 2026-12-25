// Post a video: film or pick, finish, tag a beat, post, and keep a draft.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { AccessibilityInfo } from "react-native";

import { VideoFlow } from "@/src/components/video/VideoFlow";
import { useData } from "@/src/store/DataContext";
import * as files from "@/src/media/files";
import type { CameraModule } from "@/src/video/camera";
import { loadVideoDraft } from "@/src/video/drafts";

import { createDeviceMedia } from "@/src/repositories/deviceMedia";

import { NEW_USER, Providers, tester } from "./support/providers";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }), useFocusEffect: jest.fn() }));

const mockCamera = {
  access: { granted: true, canAskAgain: true },
  mic: { granted: true, canAskAgain: true },
  finish: null as ((video: { uri: string } | undefined) => void) | null,
  props: {} as Record<string, unknown>,
};
let mockModule: CameraModule | null = null;
jest.mock("@/src/video/camera", () => ({ cameraModule: () => mockModule }));
jest.mock("@/src/video/frames", () => ({
  videoLength: jest.fn(async () => 12),
  grabFrames: jest.fn(async () => []),
  stillAt: jest.fn(async () => "file:///cache/still.jpg"),
}));

const BEAT = "beat_fx_24";
const CLIP: files.LocalFile = { uri: "file:///cache/clip.mp4", name: "clip.mp4", mimeType: "video/mp4", bytes: 1000, durationSec: 14, width: 720, height: 1280 };

function makeCamera() {
  const CameraView = React.forwardRef(function CameraView(props: Record<string, unknown>, ref) {
    mockCamera.props = props;
    const { onCameraReady } = props as { onCameraReady: () => void };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    React.useEffect(() => { onCameraReady(); }, []);
    React.useImperativeHandle(ref, () => ({
      recordAsync: () => new Promise((resolve) => { mockCamera.finish = resolve; }),
      stopRecording: () => mockCamera.finish?.({ uri: "file:///cache/film.mov" }),
    }));
    return null;
  });
  return { CameraView, Camera: { requestCameraPermissionsAsync: async () => mockCamera.access, requestMicrophonePermissionsAsync: async () => mockCamera.mic } } as unknown as CameraModule;
}

let data: ReturnType<typeof useData>;
function Probe() {
  data = useData();
  return null;
}
async function mount(beatId?: string) {
  const handlers = { onClose: jest.fn(), onPosted: jest.fn() };
  render(<Providers user={NEW_USER} sandbox={tester({ device: createDeviceMedia() })}><Probe /><VideoFlow userId={NEW_USER.id} beatId={beatId} {...handlers} /></Providers>);
  await waitFor(() => expect(data?.ready).toBe(true));
  await act(async () => undefined);
  return handlers;
}
const press = (id: string) => act(async () => { fireEvent.press(screen.getByTestId(id)); });
async function pickClip(clip: files.LocalFile | null = CLIP) {
  jest.spyOn(files, "pickVideo").mockResolvedValueOnce(clip);
  await press("video-library");
}
async function confirmRights() {
  await press("video-rights");
  await press("video-rights-none");
}

beforeEach(async () => {
  jest.restoreAllMocks();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  Object.assign(mockCamera, { access: { granted: true, canAskAgain: true }, mic: { granted: true, canAskAgain: true }, finish: null });
  mockModule = null;
  await AsyncStorage.clear();
});

describe("from the library", () => {
  test("a video is tagged with a beat, written on, and posted with everything that was chosen", async () => {
    const { onPosted } = await mount();
    await pickClip();
    expect(screen.getByTestId("video-edit")).toBeTruthy();

    await press("video-beat");
    await waitFor(() => expect(screen.getByTestId(`pick-beat-${BEAT}`)).toBeTruthy());
    await press(`pick-beat-${BEAT}`);
    await waitFor(() => expect(screen.getByLabelText(/^Beat: /)).toBeTruthy());

    await press("video-tool-text");
    await press("video-text-add");
    fireEvent.changeText(screen.getByTestId("video-text-input"), "FREE for the first 10");
    await press("video-ink-yellow");
    await press("video-panel-done");

    await press("video-next");
    fireEvent.changeText(screen.getByTestId("video-caption"), "Who wants it?");
    await press("video-post-button");
    expect(screen.getByTestId("video-rights-error")).toHaveTextContent("Confirm that you have the rights.");
    expect(onPosted).not.toHaveBeenCalled();

    await confirmRights();
    await press("video-post-button");
    await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));
    const post = await data.getPost(onPosted.mock.calls[0][0]);
    expect(post).toMatchObject({
      kind: "demo",
      beatId: BEAT,
      caption: "Who wants it?",
      overlays: [{ text: "FREE for the first 10", ink: "yellow" }],
      edit: { beatId: BEAT, beatVolume: 1, voiceVolume: 1, lengthSec: 14 },
      poster: { url: expect.stringContaining("beathub-files") },
    });
  });

  test("a promo goes out without a beat", async () => {
    const { onPosted } = await mount();
    await pickClip();
    await press("video-next");
    fireEvent.changeText(screen.getByTestId("video-caption"), "New drum kit is out");
    await confirmRights();
    await press("video-post-button");
    await waitFor(() => expect(onPosted).toHaveBeenCalled());
    expect(await data.getPost(onPosted.mock.calls[0][0])).toMatchObject({ beatId: null, title: "New drum kit is out" });
  });

  test("a failed post says so and Try again keeps the same post id", async () => {
    const { onPosted } = await mount();
    const ids: string[] = [];
    const real = data.media!.postDemo;
    jest.spyOn(data.media!, "postDemo").mockImplementation(async (input) => {
      ids.push(input.id);
      if (ids.length === 1) throw new Error("lost");
      return real(input);
    });
    await pickClip();
    await press("video-next");
    await confirmRights();
    await press("video-post-button");
    expect(await screen.findByTestId("video-post-error")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    await press("video-post-button");
    await waitFor(() => expect(onPosted).toHaveBeenCalled());
    expect(ids[1]).toBe(ids[0]);
  });

  test("cancelling the library changes nothing, and a broken or tiny file is explained", async () => {
    await mount();
    await pickClip(null);
    expect(screen.getByTestId("video-capture")).toBeTruthy();
    expect(screen.queryByTestId("video-library-error")).toBeNull();
    await pickClip({ ...CLIP, durationSec: 0.4 });
    expect(screen.getByTestId("video-library-error")).toHaveTextContent(/too short/);
    jest.spyOn(files, "pickVideo").mockRejectedValueOnce(new Error("no"));
    await press("video-library");
    expect(screen.getByTestId("video-library-error")).toHaveTextContent(/Couldn't open/);
  });

  test("the beat can be tagged without playing it", async () => {
    await mount(BEAT);
    await waitFor(() => expect(screen.getByLabelText(/^Beat: /)).toBeTruthy());
    await pickClip();
    await press("video-tool-beat");
    await press("video-beat-tag");
    expect(screen.queryByTestId("video-level-beat")).toBeNull();
    await press("video-beat-play");
    fireEvent(screen.getByTestId("video-level-own"), "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
    expect(screen.getByTestId("video-level-own").props.accessibilityValue).toEqual({ text: "90%" });
  });
});

describe("drafts", () => {
  test("leaving offers a draft, and the next visit continues it", async () => {
    const first = await mount();
    await pickClip();
    await press("video-close");
    await press("video-leave-save");
    await waitFor(() => expect(first.onClose).toHaveBeenCalled());
    expect(await loadVideoDraft(NEW_USER.id)).toMatchObject({ durationSec: 14 });
    screen.unmount();

    await mount();
    await waitFor(() => expect(screen.getByTestId("video-draft")).toBeTruthy());
    await press("video-draft");
    expect(screen.getByTestId("video-edit")).toBeTruthy();
    await press("video-close");
    await press("video-leave-discard");
    await waitFor(async () => expect(await loadVideoDraft(NEW_USER.id)).toBeNull());
  });
});

describe("filming", () => {
  beforeEach(() => { mockModule = makeCamera(); });

  test("with a beat the microphone is off, and the clip opens in the editor", async () => {
    await mount(BEAT);
    await waitFor(() => expect(screen.getByTestId("video-hint")).toHaveTextContent("The beat plays while you film."));
    expect(mockCamera.props.mute).toBe(true);
    await press("video-film");
    await waitFor(() => expect(screen.getByTestId("video-stop")).toBeTruthy());
    expect(screen.queryByTestId("video-library")).toBeNull();
    await press("video-stop");
    await waitFor(() => expect(screen.getByTestId("video-edit")).toBeTruthy());
    await press("video-tool-beat");
    expect(screen.getByTestId("video-level-own").props.accessibilityValue).toEqual({ text: "0%" });
  });

  test("without a beat the microphone is on", async () => {
    await mount();
    await waitFor(() => expect(screen.getByTestId("video-film")).toBeTruthy());
    expect(mockCamera.props.mute).toBe(false);
    await press("video-camera-mic");
    expect(mockCamera.props.mute).toBe(true);
  });

  test("a camera that is switched off points to Settings and still offers the library", async () => {
    mockCamera.access = { granted: false, canAskAgain: false };
    await mount();
    await waitFor(() => expect(screen.getByTestId("video-settings")).toBeTruthy());
    expect(screen.getByTestId("video-library")).toBeTruthy();
  });

  test("a camera that fails says so and can be tried again", async () => {
    await mount();
    await waitFor(() => expect(screen.getByTestId("video-film")).toBeTruthy());
    await press("video-film");
    await act(async () => { mockCamera.finish?.(undefined); });
    expect(await screen.findByTestId("video-film-error")).toBeTruthy();
    expect(screen.getByTestId("video-film")).toBeTruthy();
  });
});
