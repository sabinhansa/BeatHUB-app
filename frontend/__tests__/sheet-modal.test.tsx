// A sheet reports that it has gone only after iOS removed its window. The photo library opened before
// that is attached to the closing window and disappears with it, which looked like a dead button.
import { act, render } from "@testing-library/react-native";
import React from "react";
import { Platform, Text } from "react-native";

import { SheetModal } from "@/src/components/ui/SheetModal";

const mockModal: { visible?: boolean; onDismiss?: () => void } = {};
jest.mock("react-native/Libraries/Modal/Modal", () => ({
  __esModule: true,
  default: (props: { visible?: boolean; onDismiss?: () => void; children?: React.ReactNode }) => {
    Object.assign(mockModal, { visible: props.visible, onDismiss: props.onDismiss });
    return props.children;
  },
}));

const os = Platform.OS;
beforeEach(() => jest.useFakeTimers());
afterEach(() => { jest.useRealTimers(); Platform.OS = os; });

const sheet = (open: boolean, onGone: () => void) => <SheetModal open={open} onGone={onGone}><Text>Rows</Text></SheetModal>;

test("on iOS it waits for the system's dismissal, and reports it once", () => {
  Platform.OS = "ios";
  const onGone = jest.fn();
  const view = render(sheet(true, onGone));
  view.rerender(sheet(false, onGone));
  expect(mockModal.visible).toBe(false);
  expect(onGone).not.toHaveBeenCalled();
  act(() => mockModal.onDismiss?.());
  expect(onGone).toHaveBeenCalledTimes(1);
  expect(view.queryByText("Rows")).toBeNull();
  act(() => { jest.advanceTimersByTime(5000); });
  expect(onGone).toHaveBeenCalledTimes(1);
});

test("a dismissal that is never reported still lets the next step run", () => {
  Platform.OS = "ios";
  const onGone = jest.fn();
  const view = render(sheet(true, onGone));
  view.rerender(sheet(false, onGone));
  act(() => { jest.advanceTimersByTime(1000); });
  expect(onGone).toHaveBeenCalledTimes(1);
});

test("reopening while it closes cancels the report", () => {
  Platform.OS = "ios";
  const onGone = jest.fn();
  const view = render(sheet(true, onGone));
  view.rerender(sheet(false, onGone));
  view.rerender(sheet(true, onGone));
  act(() => { mockModal.onDismiss?.(); jest.advanceTimersByTime(5000); });
  expect(onGone).not.toHaveBeenCalled();
  expect(view.getByText("Rows")).toBeTruthy();
});

test("elsewhere it reports as soon as it closes", () => {
  Platform.OS = "android";
  const onGone = jest.fn();
  const view = render(sheet(true, onGone));
  view.rerender(sheet(false, onGone));
  expect(onGone).toHaveBeenCalledTimes(1);
});
