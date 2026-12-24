import React from "react";
import { Platform, StyleSheet, ViewStyle } from "react-native";
import Animated, { SharedValue, useAnimatedStyle } from "react-native-reanimated";

export interface PageSlotProps {
  /** This page's place in the row. */
  index: number;
  /** The row's position, in pages (`src/motion/pages`). */
  position: SharedValue<number>;
  width: number;
  /** The page people are on. The others can be seen while they slide, but not touched or read out. */
  selected: boolean;
  /** Pages the current move crosses. A jump from the first tab to the last still travels one screen. */
  span?: number;
  /** Take the parent's full height. Otherwise the selected page sets the height of the row. */
  fill?: boolean;
  children: React.ReactNode;
  testID?: string;
}

const WEB = Platform.OS === "web";

/** One page in a row of pages that sit side by side and slide together. */
export function PageSlot({ index, position, width, selected, span = 1, fill = false, children, testID }: PageSlotProps) {
  const slide = useAnimatedStyle(() => {
    const away = (index - position.value) / span;
    const transform = [{ translateX: away * width }];
    // A browser still lets the keyboard into a page that is only moved off screen, so there it is hidden once it has left.
    return WEB ? ({ transform, visibility: Math.abs(away) < 1 ? "visible" : "hidden" } as ViewStyle) : { transform };
  }, [index, span, width]);
  return (
    <Animated.View
      style={[fill ? StyleSheet.absoluteFill : selected ? null : styles.beside, slide]}
      pointerEvents={selected ? "auto" : "none"}
      accessibilityElementsHidden={!selected}
      importantForAccessibility={selected ? "auto" : "no-hide-descendants"}
      aria-hidden={!selected}
      testID={testID}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ beside: { position: "absolute", top: 0, left: 0, right: 0 } });
