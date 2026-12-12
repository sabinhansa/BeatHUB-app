// Lane S: holding the scrub knob pauses the player and never seeks until release; release seeks once.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { FeedProgress } from "@/src/components/feed/FeedProgress";
import type { PlaybackClock } from "@/src/feed/clock";
import { createEmitter } from "@/src/feed/clock";

function fakeClock(durationSec: number) {
  const emitter = createEmitter();
  const clock: PlaybackClock & { emit: (sec: number) => void } = {
    getDuration: () => durationSec,
    getTime: () => 0,
    subscribe: emitter.subscribe,
    hold: jest.fn(),
    seek: jest.fn(),
    emit: emitter.emit,
  };
  return clock;
}

function mount(clock: PlaybackClock, onGestureLock = jest.fn()) {
  render(<FeedProgress postId="p1" title="the post" clock={clock} durationSec={30} bottom={0} reduceMotion onGestureLock={onGestureLock} />);
  const track = screen.getByLabelText("Position in the post");
  act(() => { fireEvent(track, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 28 } } }); });
  return { onGestureLock };
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

test("a drag back and forth holds the player, then seeks exactly once on release to the drag point", async () => {
  const clock = fakeClock(30);
  const { onGestureLock } = mount(clock);
  act(() => fireGestureHandler(getByGestureTestId("feed-scrub-p1"), [
    { state: State.BEGAN, x: 100, translationX: 0 },
    { state: State.ACTIVE, x: 100, translationX: 0 },
    { state: State.ACTIVE, x: 380, translationX: 280 },
    { state: State.ACTIVE, x: 20, translationX: -80 },
    { state: State.ACTIVE, x: 300, translationX: 200 },
    { state: State.END, x: 300, translationX: 200 },
  ]));
  await flush();
  expect(clock.hold).toHaveBeenCalledTimes(1);
  expect(clock.seek).toHaveBeenCalledTimes(1);
  expect(clock.seek).toHaveBeenCalledWith(22.5); // 300 / 400 * 30, the finger's last position
  expect(onGestureLock).toHaveBeenNthCalledWith(1, true);
  expect(onGestureLock).toHaveBeenLastCalledWith(false);
});

test("dragging past the end seeks to duration - 0.1, never the end itself", async () => {
  const clock = fakeClock(30);
  mount(clock);
  act(() => fireGestureHandler(getByGestureTestId("feed-scrub-p1"), [
    { state: State.BEGAN, x: 350, translationX: 0 },
    { state: State.ACTIVE, x: 350, translationX: 0 },
    { state: State.ACTIVE, x: 900, translationX: 550 },
    { state: State.END, x: 900, translationX: 550 },
  ]));
  await flush();
  expect(clock.seek).toHaveBeenCalledTimes(1);
  expect((clock.seek as jest.Mock).mock.calls[0][0]).toBeCloseTo(29.9);
});

test("player updates move the accessible position; the adjustable steps seek by five seconds", () => {
  const clock = fakeClock(30);
  mount(clock);
  act(() => clock.emit(12.2));
  const track = screen.getByLabelText("Position in the post");
  expect(track.props.accessibilityValue).toMatchObject({ now: 12, max: 30 });
  act(() => { fireEvent(track, "accessibilityAction", { nativeEvent: { actionName: "decrement" } }); });
  expect(clock.seek).toHaveBeenCalledWith(0); // getTime() is 0 in the fake, clamped at the start
});
