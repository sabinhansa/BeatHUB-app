import { BottomTabBarHeightContext } from "@react-navigation/bottom-tabs";
import React, { useContext } from "react";
import { StyleProp, View, ViewProps, ViewStyle } from "react-native";
import { Edge, useSafeAreaInsets } from "react-native-safe-area-context";

export interface SafeAreaProps extends ViewProps {
  edges?: readonly Edge[];
  style?: StyleProp<ViewStyle>;
}

/**
 * Keeps a page clear of the clock and the home bar. The insets are known before the page is drawn, so
 * it slides in with everything in place. The library's `SafeAreaView` measures itself on screen first,
 * and the header then dropped into place during the slide. Above the tab bar the bottom needs no room.
 */
export function SafeArea({ edges = ["top", "bottom"], style, ...rest }: SafeAreaProps) {
  const insets = useSafeAreaInsets();
  const aboveTabBar = useContext(BottomTabBarHeightContext) !== undefined;
  const room = (edge: Edge) => (edges.includes(edge) && !(edge === "bottom" && aboveTabBar) ? insets[edge] : 0);
  return <View {...rest} style={[style, { paddingTop: room("top"), paddingBottom: room("bottom"), paddingLeft: room("left"), paddingRight: room("right") }]} />;
}
