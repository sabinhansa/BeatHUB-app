// Record a demo, step one: choose the beat (saved first, then new), with search, empty and error states.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React, { useEffect } from "react";

import { PickBeatScreen } from "@/src/components/record/PickBeatScreen";
import { SandboxRepositoryError } from "@/src/repositories/sandboxRepository";
import { useData } from "@/src/store/DataContext";
import { Providers, tester } from "./support/providers";

jest.mock("expo-router", () => ({ useFocusEffect: jest.fn(), useRouter: () => ({ push: jest.fn() }) }));

function SaveOne({ id }: { id: string }) {
  const { ready, getPost, saveFromPost } = useData();
  useEffect(() => {
    if (ready) void getPost(id).then(() => saveFromPost(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  return null;
}

function mount(props: { save?: string; sandbox?: ReturnType<typeof tester> } = {}) {
  const handlers = { onBack: jest.fn(), onPick: jest.fn() };
  render(
    <Providers sandbox={props.sandbox}>
      {props.save ? <SaveOne id={props.save} /> : null}
      <PickBeatScreen {...handlers} />
    </Providers>,
  );
  return handlers;
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

test("lists beats only, and picking one hands its id on", async () => {
  const { onPick } = mount();
  fireEvent.press(await screen.findByTestId("pick-beat-beat_fx_24"));
  expect(onPick).toHaveBeenCalledWith("beat_fx_24");
  expect(screen.queryByTestId("pick-beat-demo_fx_05")).toBeNull();
});

test("a saved beat moves to the Saved section and is not repeated under New beats", async () => {
  mount({ save: "beat_fx_23" });
  await screen.findByText("Saved");
  await waitFor(() => expect(screen.getAllByTestId("pick-beat-beat_fx_23")).toHaveLength(1));
  expect(screen.getByText("New beats")).toBeTruthy();
});

test("search narrows by title, and a miss can be cleared", async () => {
  mount();
  await screen.findByTestId("pick-beat-beat_fx_24");
  fireEvent.changeText(screen.getByTestId("pick-beat-search"), "last train");
  expect(screen.getByTestId("pick-beat-beat_fx_24")).toBeTruthy();
  expect(screen.queryByTestId("pick-beat-beat_fx_23")).toBeNull();
  fireEvent.changeText(screen.getByTestId("pick-beat-search"), "zzz");
  expect(screen.getByText("No beat matches")).toBeTruthy();
  fireEvent.press(screen.getAllByRole("button", { name: "Clear search" })[0]);
  expect(screen.getByTestId("pick-beat-beat_fx_23")).toBeTruthy();
});

test("a failed load says so and retries", async () => {
  const sandbox = tester();
  const list = jest.spyOn(sandbox, "listPosts").mockRejectedValue(new SandboxRepositoryError("not_found"));
  mount({ sandbox });
  await screen.findByTestId("pick-beat-error", undefined, { timeout: 5000 });
  list.mockRestore();
  fireEvent.press(screen.getByTestId("pick-beat-retry"));
  expect(await screen.findByTestId("pick-beat-beat_fx_24")).toBeTruthy();
});
