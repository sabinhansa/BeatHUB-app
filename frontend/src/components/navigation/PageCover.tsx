import React, { createContext, useContext, useMemo, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { interpolate, SharedValue, useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import { EntranceProvider, pageDepth } from "@/src/motion";
import { color } from "@/src/theme";

interface PageCover {
  /** 0: away, off the right edge. 1: covers the screen. */
  progress: SharedValue<number>;
  /** Draws a page ready to be pulled in, or removes it. */
  show: (id: string | null) => void;
}

const Cover = createContext<PageCover | null>(null);

/** Null outside a `PageCoverProvider`: open the page as a normal push there. */
export const usePageCover = () => useContext(Cover);

/**
 * Lets a finger pull the next page in from the right, over the tab bar. The navigator can only play a
 * whole transition, so the page is drawn here while it is dragged. Once it covers the screen, the
 * caller opens the real one underneath without an animation. The movement copies the iOS push: the
 * new page covers the old one, which moves back and dims.
 */
export function PageCoverProvider({ renderPage, children }: { renderPage: (id: string) => React.ReactNode; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const progress = useSharedValue(0);
  const [id, setId] = useState<string | null>(null);
  const value = useMemo(() => ({ progress, show: setId }), [progress]);

  const under = useAnimatedStyle(() => ({ transform: [{ translateX: -progress.value * width * pageDepth.parallax }] }), [width]);
  const dim = useAnimatedStyle(() => ({ opacity: progress.value * pageDepth.dim }));
  const over = useAnimatedStyle(() => ({ transform: [{ translateX: interpolate(progress.value, [0, 1], [width, 0]) }] }), [width]);

  return (
    <Cover.Provider value={value}>
      <View style={styles.root}>
        <Animated.View style={[styles.fill, under]}>{children}</Animated.View>
        {id ? (
          <>
            <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dim]} pointerEvents="none" />
            <Animated.View
              style={[StyleSheet.absoluteFill, styles.page, over]}
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              aria-hidden
              testID="page-cover"
            >
              <EntranceProvider value={false}>{renderPage(id)}</EntranceProvider>
            </Animated.View>
          </>
        ) : null}
      </View>
    </Cover.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: "hidden", backgroundColor: color.canvas },
  fill: { flex: 1 },
  dim: { backgroundColor: "#000" },
  page: { backgroundColor: color.canvas },
});
