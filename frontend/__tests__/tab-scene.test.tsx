import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { NavigationContainer } from "@react-navigation/native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import { Pressable, Text } from "react-native";

import { TabScene, TabSceneProvider } from "@/src/components/navigation/TabScene";
import { usePrebuiltTabs } from "@/src/components/navigation/usePrebuiltTabs";
import { markLaunchPlayed, resetLaunchStateForTests } from "@/src/launch/launchDecision";
import { TAB_SCENES } from "@/src/navigation/transitions";

const Tab = createBottomTabNavigator();
const OTHERS = ["two", "three"];
const pages = { one: () => <Text>Page one</Text>, two: () => <Text>Page two</Text>, three: () => <Text>Page three</Text> };

function Bar({ navigation }: { navigation: { navigate: (name: string) => void; preload?: (name: string) => void } }) {
  usePrebuiltTabs(navigation, OTHERS);
  return <>{Object.keys(pages).map((name) => <Pressable key={name} onPress={() => navigation.navigate(name)}><Text>{`Go ${name}`}</Text></Pressable>)}</>;
}

const mount = () => render(
  <NavigationContainer>
    <TabSceneProvider>
      <Tab.Navigator detachInactiveScreens={false} screenOptions={{ headerShown: false, ...TAB_SCENES }} screenLayout={({ route, children }) => <TabScene routeKey={route.key}>{children}</TabScene>} tabBar={(props) => <Bar navigation={props.navigation as never} />}>
        {Object.entries(pages).map(([name, page]) => <Tab.Screen key={name} name={name} component={page} />)}
      </Tab.Navigator>
    </TabSceneProvider>
  </NavigationContainer>,
);

beforeEach(() => { jest.useFakeTimers(); resetLaunchStateForTests(); });
afterEach(() => { jest.useRealTimers(); });

test("the other tabs are built once the launch animation is over, out of reach until they are opened", () => {
  mount();
  act(() => { jest.advanceTimersByTime(5000); });
  expect(screen.queryByText("Page two", { includeHiddenElements: true })).toBeNull();
  act(() => { markLaunchPlayed(); });
  expect(screen.queryByText("Page two", { includeHiddenElements: true })).toBeNull();
  act(() => { jest.advanceTimersByTime(3000); });
  for (const page of ["Page two", "Page three"]) {
    expect(screen.getByText(page, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText(page)).toBeNull();
  }
  expect(screen.getByText("Page one")).toBeTruthy();
});

test("switching quickly always ends on the last tab tapped", () => {
  mount();
  for (const name of ["two", "three", "one", "three", "two"]) fireEvent.press(screen.getByText(`Go ${name}`));
  act(() => { jest.advanceTimersByTime(1000); });
  expect(screen.getByText("Page two")).toBeTruthy();
  expect(screen.queryByText("Page one")).toBeNull();
  expect(screen.queryByText("Page three")).toBeNull();
});
