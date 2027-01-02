import { act, fireEvent, render, screen } from "@testing-library/react-native";
import React, { useState } from "react";
import { Pressable, Text } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { CoverPages } from "@/src/components/ui/CoverPages";

const NAMES = ["One", "Two", "Three"];
const hidden = { includeHiddenElements: true };

function Host({ keepBelow, locked = false }: { keepBelow?: boolean; locked?: boolean }) {
  const [index, setIndex] = useState(0);
  return (
    <>
      <Pressable onPress={() => setIndex(index + 1)}><Text>Next</Text></Pressable>
      <CoverPages index={index} keepBelow={keepBelow} onSwipeBack={locked ? undefined : () => setIndex(index - 1)} renderPage={(i) => <Text>{NAMES[i]}</Text>} testID="host" />
    </>
  );
}

const next = () => fireEvent.press(screen.getByText("Next"));
/** Lets a slide (340 ms) finish. */
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 600)); });
const gone = async (name: string) => {
  await settle();
  expect(screen.queryByText(name, hidden)).toBeNull();
};
const drag = (translationX: number) => fireGestureHandler(getByGestureTestId("host-swipe-back"), [
  { state: State.BEGAN, translationX: 0 },
  { state: State.ACTIVE, translationX: translationX / 2 },
  { state: State.END, translationX, velocityX: 0 },
]);

test("the step being left stays while it is covered, out of reach, and then goes", async () => {
  render(<Host />);
  next();
  expect(screen.getByText("Two")).toBeTruthy();
  expect(screen.getByText("One", hidden)).toBeTruthy();
  expect(screen.queryByText("One")).toBeNull();
  await gone("One");
});

test("keepBelow leaves the covered step mounted", async () => {
  render(<Host keepBelow />);
  next();
  await settle();
  expect(screen.getByText("One", hidden)).toBeTruthy();
  expect(screen.queryByText("One")).toBeNull();
});

test("a swipe from the edge goes one step back, and a second one waits for the first", async () => {
  render(<Host />);
  next();
  next();
  await gone("Two");
  act(() => { drag(300); drag(300); });
  await gone("Three");
  expect(screen.getByText("Two")).toBeTruthy();
});

test("a short swipe stays, and a step that has to ask first can't be swiped", async () => {
  const { unmount } = render(<Host />);
  next();
  await gone("One");
  act(() => drag(30));
  await gone("One");
  expect(screen.getByText("Two")).toBeTruthy();
  unmount();

  render(<Host locked />);
  next();
  await gone("One");
  act(() => drag(300));
  expect(screen.getByText("Two")).toBeTruthy();
});
