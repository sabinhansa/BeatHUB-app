import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import Feed from "@/app/artist/feed";
import { ToastProvider } from "@/src/components/ToastProvider";
import { Providers } from "./support/providers";

const mockRouter = { push: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: jest.fn(),
}));

test("the right edge pushes the same public profile as tapping the author, leaving the personal tab alone", async () => {
  render(<Providers><ToastProvider><Feed /></ToastProvider></Providers>);
  fireEvent(screen.getByTestId("artist-feed"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 760 } },
  });
  const author = await screen.findByTestId("feed-profile-demo_fx_05");
  fireEvent.press(author);
  const target = { pathname: "/profile/[id]", params: { id: "profile_cy" } };
  expect(mockRouter.push).toHaveBeenCalledWith(target);
  mockRouter.push.mockClear();

  act(() => fireGestureHandler(getByGestureTestId("feed-swipe"), [
    { state: State.BEGAN, x: 380, translationX: 0 },
    { state: State.ACTIVE, x: 310, translationX: -70 },
    { state: State.END, x: 230, translationX: -150, velocityX: -350 },
  ]));
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith(target));
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
  expect(mockRouter.navigate).not.toHaveBeenCalled();
});
