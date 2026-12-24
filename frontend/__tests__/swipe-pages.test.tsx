import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React, { useState } from "react";
import { Pressable, Text } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { SwipePages, usePagePosition } from "@/src/components/ui/SwipePages";
import { dragPage, settleMs } from "@/src/motion";
import { duration } from "@/src/motion/tokens";

const NAMES = ["One", "Two", "Three"];

function Host() {
  const [index, setIndex] = useState(0);
  const position = usePagePosition(0);
  return (
    <>
      <Pressable onPress={() => setIndex(2)}><Text>Jump</Text></Pressable>
      <SwipePages index={index} count={NAMES.length} position={position} onIndexChange={setIndex} renderPage={(i) => <Text>{NAMES[i]}</Text>} testID="host" />
    </>
  );
}

const drag = (translationX: number, velocityX = 0) => fireGestureHandler(getByGestureTestId("host-swipe"), [
  { state: State.BEGAN, translationX: 0 },
  { state: State.ACTIVE, translationX: translationX / 2 },
  { state: State.END, translationX, velocityX },
]);
const pan = (translationX: number, velocityX = 0) => act(() => drag(translationX, velocityX));

test("a swipe moves one page and then only that page is kept", async () => {
  render(<Host />);
  pan(-300);
  await waitFor(() => expect(screen.getByText("Two")).toBeTruthy());
  await waitFor(() => expect(screen.queryByText("One", { includeHiddenElements: true })).toBeNull(), { timeout: 3000 });
  pan(300);
  await waitFor(() => expect(screen.getByText("One")).toBeTruthy());
});

test("a second swipe counts from the first one, even before its page is drawn", async () => {
  render(<Host />);
  act(() => { drag(-300); drag(-300); });
  await waitFor(() => expect(screen.getByText("Three")).toBeTruthy());
});

test("a short drag, and a swipe past the first page, lead nowhere", async () => {
  render(<Host />);
  pan(-40);
  await act(async () => undefined);
  expect(screen.getByText("One")).toBeTruthy();
  pan(400, 2000);
  await act(async () => undefined);
  expect(screen.getByText("One")).toBeTruthy();
});

test("jumping over a page never builds the one between", async () => {
  render(<Host />);
  fireEvent.press(screen.getByText("Jump"));
  await waitFor(() => expect(screen.getByText("Three")).toBeTruthy());
  expect(screen.getByText("One", { includeHiddenElements: true })).toBeTruthy(); // still sliding out
  expect(screen.queryByText("Two", { includeHiddenElements: true })).toBeNull();
});

test("pages stop one away from where the drag began and resist past the ends", () => {
  expect(dragPage(1, 1, 3, 1.8)).toBe(0);
  expect(dragPage(1, 1, 3, -0.4)).toBeCloseTo(1.4);
  const past = dragPage(0, 0, 3, 0.5);
  expect(past).toBeLessThan(0);
  expect(past).toBeGreaterThan(-0.5);
});

test("a fast finger shortens the glide, never below a readable minimum", () => {
  expect(settleMs(0.6, 0)).toBe(duration.page);
  expect(settleMs(0.6, -3)).toBe(duration.page); // moving away
  expect(settleMs(0.6, 6)).toBeLessThan(duration.page);
  expect(settleMs(0.1, 50)).toBe(160);
});
