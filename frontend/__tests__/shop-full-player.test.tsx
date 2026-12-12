// Shop full preview: the time follows the clock while playing, a drag pauses and lands one seek on
// release, and the parent is told while the knob is held so its ScrollView can stop scrolling.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { FullPlayer } from "@/src/components/shop/FullPlayer";
import { fullKey, positionOf, resetPreviewForTests, useShopAudio } from "@/src/components/shop/preview";
import { SHOP_LISTINGS } from "@/src/data/shopFixtures";
import { previewWindowFor } from "@/src/data/shopPricing";

// Reanimated's frame callback registry needs the native UI runtime, which jest does not have.
jest.mock("react-native-reanimated", () => {
  const actual = jest.requireActual("react-native-reanimated");
  return {
  __esModule: true,
  ...actual,
  default: actual.default,
  useFrameCallback: () => ({ setActive: () => undefined, isActive: false, callbackId: -1 }),
  };
});

const beat = SHOP_LISTINGS.find((l) => l.type === "beat" && previewWindowFor(l))!;
const total = previewWindowFor(beat)!.durationSec;

let snapshot: ReturnType<typeof useShopAudio> | null = null;
function Probe() {
  snapshot = useShopAudio();
  return null;
}

function mount(onScrubbingChange = jest.fn()) {
  render(<><FullPlayer listing={beat} onScrubbingChange={onScrubbingChange} testID="fp" /><Probe /></>);
  act(() => { fireEvent(screen.getByTestId("fp-scrubber"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 44 } } }); });
  return onScrubbingChange;
}

beforeEach(() => {
  jest.useFakeTimers({ now: 1_000_000 });
  resetPreviewForTests();
});
afterEach(() => {
  act(() => resetPreviewForTests());
  jest.useRealTimers();
});

test("the elapsed time advances in real time while playing and holds on pause", () => {
  mount();
  act(() => fireEvent.press(screen.getByTestId("fp-play")));
  expect(snapshot?.clip?.key).toBe(fullKey(beat.id));
  act(() => { jest.advanceTimersByTime(3_000); });
  expect(screen.getByTestId("fp-elapsed")).toHaveTextContent("0:03");
  act(() => fireEvent.press(screen.getByTestId("fp-play")));
  act(() => { jest.advanceTimersByTime(5_000); });
  expect(screen.getByTestId("fp-elapsed")).toHaveTextContent("0:03");
});

test("dragging pauses, follows the finger, seeks once on release and resumes", () => {
  const onScrubbingChange = mount();
  act(() => fireEvent.press(screen.getByTestId("fp-play")));
  act(() => { jest.advanceTimersByTime(2_000); });
  act(() => fireGestureHandler(getByGestureTestId("fp-scrubber-pan"), [
    { state: State.BEGAN, x: 40 },
    { state: State.ACTIVE, x: 40 },
    { state: State.ACTIVE, x: 300 },
    { state: State.ACTIVE, x: 200 },
    { state: State.END, x: 200 },
  ]));
  act(() => { jest.advanceTimersByTime(20); });
  expect(onScrubbingChange).toHaveBeenNthCalledWith(1, true);
  expect(onScrubbingChange).toHaveBeenLastCalledWith(false);
  expect(snapshot?.playing).toBe(true);
  expect(positionOf()).toBeCloseTo(total / 2, 1);
});
