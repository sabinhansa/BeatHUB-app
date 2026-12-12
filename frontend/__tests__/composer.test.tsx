// Chat composer: Return/Enter sends the message.
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import { Platform } from "react-native";

import { Composer } from "@/src/components/messages/Composer";

const setup = (value: string) => {
  const onSend = jest.fn();
  render(<Composer value={value} onChange={jest.fn()} onSend={onSend} onAttach={jest.fn()} sentKey={0} peerName="Maya" />);
  return { onSend, input: screen.getByTestId("composer-input") };
};

const keyEvent = (key: string, extra: Record<string, unknown> = {}) => {
  const preventDefault = jest.fn();
  return { event: { nativeEvent: { key, ...extra }, preventDefault }, preventDefault };
};

describe("composer", () => {
  test("Return submits instead of adding a new line, and keeps the keyboard up", () => {
    const { onSend, input } = setup("yo");
    expect(input.props.submitBehavior).toBe("submit");
    expect(input.props.returnKeyType).toBe("send");
    fireEvent(input, "submitEditing");
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  test("Return with an empty draft sends nothing", () => {
    const { onSend, input } = setup("   ");
    fireEvent(input, "submitEditing");
    expect(onSend).not.toHaveBeenCalled();
  });

  describe("on web", () => {
    const original = Platform.OS;
    beforeAll(() => { Object.defineProperty(Platform, "OS", { value: "web", configurable: true }); });
    afterAll(() => { Object.defineProperty(Platform, "OS", { value: original, configurable: true }); });

    test("Enter sends, Shift+Enter and IME composition do not", () => {
      const { onSend, input } = setup("yo");
      const enter = keyEvent("Enter");
      fireEvent(input, "keyPress", enter.event);
      expect(enter.preventDefault).toHaveBeenCalled();
      expect(onSend).toHaveBeenCalledTimes(1);

      const shift = keyEvent("Enter", { shiftKey: true });
      fireEvent(input, "keyPress", shift.event);
      expect(shift.preventDefault).not.toHaveBeenCalled();

      fireEvent(input, "keyPress", keyEvent("Enter", { isComposing: true }).event);
      fireEvent(input, "keyPress", keyEvent("a").event);
      expect(onSend).toHaveBeenCalledTimes(1);
    });

    test("Enter on an empty draft adds no blank line and sends nothing", () => {
      const { onSend, input } = setup("");
      const enter = keyEvent("Enter");
      fireEvent(input, "keyPress", enter.event);
      expect(enter.preventDefault).toHaveBeenCalled();
      expect(onSend).not.toHaveBeenCalled();
    });
  });
});
