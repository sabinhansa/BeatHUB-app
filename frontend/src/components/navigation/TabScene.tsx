import { useNavigationState } from "@react-navigation/native";
import React, { createContext, useContext, useLayoutEffect, useMemo, useRef } from "react";
import { Platform, StyleSheet, useWindowDimensions, ViewStyle } from "react-native";
import Animated, { runOnUI, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { duration, easing, EntranceProvider } from "@/src/motion";
import { color } from "@/src/theme";

const WEB = Platform.OS === "web";

/** The tab people were on last, so a tab that is built by the tap itself knows which side to come from. */
const LastTab = createContext<{ current: number | null }>({ current: null });

export function TabSceneProvider({ children }: { children: React.ReactNode }) {
  const last = useMemo(() => ({ current: null }), []);
  return <LastTab.Provider value={last}>{children}</LastTab.Provider>;
}

interface TabSceneProps {
  /** The tab's route key. */
  routeKey: string;
  children: React.ReactNode;
}

/**
 * One tab's screen. The tabs sit side by side in the order of the bar, and the screens slide that way.
 * A jump over a tab still travels one screen. The navigator's own slide is not used: it attaches and
 * detaches the native screens as it goes, and that could leave a tab blank.
 */
export function TabScene({ routeKey, children }: TabSceneProps) {
  const index = useNavigationState((state) => state.index);
  const own = useNavigationState((state) => state.routes.findIndex((route) => route.key === routeKey));
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const last = useContext(LastTab);
  /** -1 is one screen to the left, 0 is in view, 1 is one screen to the right. */
  const place = useSharedValue(last.current === null || own === last.current ? Math.sign(own - index) : Math.sign(own - last.current));
  const selected = own === index;
  // The first tab may bring its details in. The others arrive by sliding, so they come complete.
  const first = useRef(selected && last.current === null).current;

  useLayoutEffect(() => {
    last.current = index;
    const to = Math.sign(own - index);
    runOnUI(() => {
      "worklet";
      if (place.value === to) return;
      // Only what is in view moves. A tab further along changes sides without being seen.
      if (reduceMotion || (to !== 0 && Math.abs(place.value) === 1)) place.value = to;
      else place.value = withTiming(to, { duration: duration.page, easing: easing.glide });
    })();
  }, [index, last, own, place, reduceMotion]);

  const slide = useAnimatedStyle(() => {
    const transform = [{ translateX: place.value * width }];
    // A browser would still let the keyboard into a tab that is only off screen.
    return WEB ? ({ transform, visibility: Math.abs(place.value) < 1 ? "visible" : "hidden" } as ViewStyle) : { transform };
  }, [width]);

  return (
    <Animated.View
      style={[styles.scene, slide]}
      accessibilityElementsHidden={!selected}
      importantForAccessibility={selected ? "auto" : "no-hide-descendants"}
      aria-hidden={!selected}
    >
      <EntranceProvider value={first}>{children}</EntranceProvider>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ scene: { flex: 1, backgroundColor: color.canvas } });
