// Issue 34: Beat detail: artwork, creator, title, one metadata line, linked demos, one primary pill.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { Text } from "react-native";

import { BeatDetailScreen } from "@/src/components/beat/BeatDetailScreen";
import { SandboxRepositoryError } from "@/src/repositories/sandboxRepository";
import { useData } from "@/src/store/DataContext";

import { NEW_USER, Providers, tester } from "./support/providers";

const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

function SavedProbe() {
  const { savedPosts } = useData();
  return <Text testID="saved-probe">{savedPosts.map((beat) => beat.id).join(",")}</Text>;
}

function mount(id: string, sandbox = tester()) {
  const handlers = { onBack: jest.fn(), onRecord: jest.fn(), onOpenDemo: jest.fn(), onLicense: jest.fn() };
  render(
    <Providers sandbox={sandbox} user={NEW_USER}>
      <BeatDetailScreen id={id} {...handlers} />
      <SavedProbe />
    </Providers>,
  );
  return handlers;
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe("Beat detail", () => {
  test("shows the post's sound in one column: the chip opens the linked preset, License the beat, Record the recorder", async () => {
    const handlers = mount("beat_fx_22");
    await waitFor(() => expect(screen.getByTestId("beat-detail")).toBeTruthy());
    expect(screen.getByTestId("beat-title")).toHaveProp("accessibilityLabel", expect.stringMatching(/^Static Bloom \(Extended Night Drive Version\)/));
    expect(screen.getByTestId("beat-meta")).toHaveProp("accessibilityLabel", "136 BPM · F minor · Phonk");
    expect(screen.queryByText(/similar/i)).toBeNull();
    // beat_fx_22 links Ada's Soft Focus Pads preset: the chip opens that, License sells the beat itself.
    expect(screen.getByTestId("beat-caption")).toHaveTextContent(/Soft Focus/);
    expect(screen.getByTestId("beat-product")).toHaveProp("accessibilityLabel", expect.stringMatching(/^Soft Focus Pads, Presets, /));
    expect(screen.queryByText(/^(Beat|Demo)$/)).toBeNull();
    fireEvent.press(screen.getByTestId("beat-product"));
    expect(handlers.onLicense).toHaveBeenLastCalledWith("preset_omni_pads");
    fireEvent.press(screen.getByRole("button", { name: /^License from \$/ }));
    expect(handlers.onLicense).toHaveBeenLastCalledWith("beat_fx_22");
    fireEvent.press(screen.getByRole("button", { name: "Record" }));
    expect(handlers.onRecord).toHaveBeenCalledWith("beat_fx_22");
    fireEvent.press(screen.getByRole("button", { name: "Back" }));
    expect(handlers.onBack).toHaveBeenCalled();
  });

  test("Save toggles the same Saved collection as the hub, once", async () => {
    mount("beat_fx_22");
    fireEvent.press(await screen.findByRole("button", { name: "Save" }));
    expect(screen.getByTestId("saved-probe")).toHaveTextContent("beat_fx_22");
    fireEvent.press(screen.getByRole("button", { name: "Remove from Saved" }));
    expect(screen.getByTestId("saved-probe")).toHaveTextContent("");
  });

  test("a post on someone's sound opens that sound and lists the post", async () => {
    mount("demo_fx_05");
    await waitFor(() => expect(screen.getByTestId("beat-detail")).toBeTruthy());
    expect(screen.getByTestId("beat-title")).toHaveProp("accessibilityLabel", "Afterglow");
    await waitFor(() => expect(screen.getByTestId("beat-demo-demo_fx_05")).toBeTruthy());
  });

  test("a sound with no other posts says so in one line", async () => {
    mount("beat_fx_22");
    await waitFor(() => expect(screen.getByTestId("beat-demos-empty")).toBeTruthy());
    expect(screen.getByText("No posts with this sound yet. Be the first.")).toBeTruthy();
  });

  test("a demos failure keeps the beat and offers Try again", async () => {
    const sandbox = tester();
    const real = sandbox.listDemosForBeat.bind(sandbox);
    let fail = true;
    sandbox.listDemosForBeat = async (...args) => {
      if (fail) throw new SandboxRepositoryError("network");
      return real(...args);
    };
    mount("beat_fx_23", sandbox);
    await waitFor(() => expect(screen.getByTestId("beat-demos-error")).toBeTruthy(), { timeout: 4000 });
    expect(screen.getByRole("button", { name: "Record" })).toBeTruthy();
    fail = false;
    fireEvent.press(screen.getByTestId("beat-demos-retry"));
    await waitFor(() => expect(screen.getByTestId("beat-demo-demo_fx_05")).toBeTruthy(), { timeout: 4000 });
  });

  test("an unknown beat shows not found with Home and Back", async () => {
    const handlers = mount("beat_missing");
    await waitFor(() => expect(screen.getByTestId("beat-not-found")).toBeTruthy());
    fireEvent.press(screen.getByTestId("beat-not-found-home"));
    expect(mockRouter.replace).toHaveBeenCalled();
    fireEvent.press(screen.getByRole("button", { name: "Back" }));
    expect(handlers.onBack).toHaveBeenCalled();
  });

  test("a network failure shows Try again and recovers", async () => {
    const sandbox = tester();
    const real = sandbox.getPost.bind(sandbox);
    let broken = true;
    sandbox.getPost = async (postId) => {
      if (broken) throw new SandboxRepositoryError("network");
      return real(postId);
    };
    mount("beat_fx_22", sandbox);
    await waitFor(() => expect(screen.getByTestId("beat-error")).toBeTruthy(), { timeout: 4000 });
    broken = false;
    fireEvent.press(screen.getByTestId("beat-retry"));
    await waitFor(() => expect(screen.getByTestId("beat-detail")).toBeTruthy());
  });
});
