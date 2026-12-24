// Tapping the active tab returns its first screen to the top; pushed screens leave the tap to the stack.
import { NavigationContext } from "@react-navigation/native";
import { render, waitFor } from "@testing-library/react-native";
import React from "react";

import { useScrollToTopOnTabPress } from "@/src/navigation/useScrollToTopOnTabPress";

function Probe({ toTop }: { toTop: () => void }) {
  useScrollToTopOnTabPress(toTop);
  return null;
}

function setup({ focused = true, stackIndex }: { focused?: boolean; stackIndex?: number }) {
  let press: ((event: { defaultPrevented?: boolean }) => void) | undefined;
  const off = jest.fn();
  const tab = {
    getParent: () => undefined,
    getState: () => ({ type: "tab", index: 0 }),
    isFocused: () => focused,
    addListener: (_: string, listener: typeof press) => { press = listener; return off; },
  };
  const node = stackIndex === undefined ? tab : { getParent: () => tab, getState: () => ({ type: "stack", index: stackIndex }), isFocused: () => focused };
  const toTop = jest.fn();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const view = render(<NavigationContext.Provider value={node as any}><Probe toTop={toTop} /></NavigationContext.Provider>);
  return { toTop, off, view, press: (event = {}) => press?.(event) };
}

test.each([["a tab screen", {}], ["the first screen of a tab's stack", { stackIndex: 0 }]])("scrolls %s to the top and stops listening on unmount", async (_, options) => {
  const { toTop, press, view, off } = setup(options);
  press();
  await waitFor(() => expect(toTop).toHaveBeenCalledTimes(1));
  view.unmount();
  expect(off).toHaveBeenCalled();
});

test.each([["another tab is focused", { focused: false }], ["a screen is pushed over it", { stackIndex: 1 }]])("does nothing when %s", async (_, options) => {
  const { toTop, press } = setup(options);
  press();
  await new Promise((resolve) => setTimeout(resolve, 40));
  expect(toTop).not.toHaveBeenCalled();
});

test("does nothing without a navigator", () => {
  expect(() => render(<Probe toTop={jest.fn()} />)).not.toThrow();
});
