import { fireEvent, render } from "@testing-library/react-native";
import React from "react";

import { ActionButton } from "@/src/components/ActionButton";

describe("ActionButton", () => {
  test("invokes its action and exposes button semantics", () => {
    const onPress = jest.fn();
    const screen = render(<ActionButton label="Save draft" onPress={onPress} />);
    fireEvent.press(screen.getByRole("button", { name: "Save draft" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("does not invoke actions while disabled", () => {
    const onPress = jest.fn();
    const screen = render(<ActionButton label="Submit" onPress={onPress} disabled />);
    fireEvent.press(screen.getByRole("button", { name: "Submit" }));
    expect(onPress).not.toHaveBeenCalled();
  });
});
