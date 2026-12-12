import { act, render, screen } from "@testing-library/react-native";
import React from "react";
import { InteractionManager } from "react-native";

import { LaunchOverlay } from "@/src/components/launch/LaunchOverlay";

// The spin must not start until the destination is ready, or it plays behind the native splash.
describe("LaunchOverlay", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("holds the mark still until the destination is ready, then spins and hands off", () => {
    const after = jest.spyOn(InteractionManager, "runAfterInteractions").mockImplementation((task) => {
      if (typeof task === "function") task();
      return { cancel: jest.fn() } as unknown as ReturnType<typeof InteractionManager.runAfterInteractions>;
    });
    const onDone = jest.fn();
    const view = render(<LaunchOverlay motion="spin" ready={false} onDone={onDone} />);
    expect(screen.getByTestId("launch-overlay")).toBeTruthy();
    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(after).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();

    view.rerender(<LaunchOverlay motion="spin" ready onDone={onDone} />);
    expect(after).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 4; i++) {
      act(() => {
        jest.runAllTimers();
      });
    }
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("fades straight to the destination with Reduce Motion", () => {
    const onDone = jest.fn();
    render(<LaunchOverlay motion="fade" ready onDone={onDone} />);
    act(() => {
      jest.runAllTimers();
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
