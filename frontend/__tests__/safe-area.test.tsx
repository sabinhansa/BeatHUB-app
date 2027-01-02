import { BottomTabBarHeightContext } from "@react-navigation/bottom-tabs";
import { render, screen } from "@testing-library/react-native";
import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { SafeArea } from "@/src/components/ui/SafeArea";

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 59, bottom: 34, left: 0, right: 0 } };
const page = (node: React.ReactNode) => render(<SafeAreaProvider initialMetrics={metrics}>{node}</SafeAreaProvider>);

test("a page has its room at the top and bottom from the first frame", () => {
  page(<SafeArea testID="page" />);
  expect(screen.getByTestId("page")).toHaveStyle({ paddingTop: 59, paddingBottom: 34 });
});

test("only the edges asked for, and never the bottom above the tab bar", () => {
  page(<><SafeArea edges={["top"]} testID="top" /><BottomTabBarHeightContext.Provider value={80}><SafeArea testID="tab" /></BottomTabBarHeightContext.Provider></>);
  expect(screen.getByTestId("top")).toHaveStyle({ paddingTop: 59, paddingBottom: 0 });
  expect(screen.getByTestId("tab")).toHaveStyle({ paddingTop: 59, paddingBottom: 0 });
});
