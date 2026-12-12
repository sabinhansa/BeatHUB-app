import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { StyleProp, StyleSheet, TextStyle, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { duration, easing } from "@/src/motion";

type IconName = keyof typeof Ionicons.glyphMap;

export interface AnimatedIconSwapProps {
  icon: IconName;
  size: number;
  color: string;
  /** Applied to both glyphs (text shadow over artwork). */
  style?: StyleProp<TextStyle>;
  testID?: string;
}

interface Glyph {
  icon: IconName;
  color: string;
}

/**
 * Crossfades whenever the glyph or its tint changes (outline to filled, grey to volt): the old icon
 * shrinks to 0.8 and fades while the new one grows in from 0.8, overlapping so there is never an
 * empty frame. Swap the `icon` prop and the transition happens on its own.
 */
export function AnimatedIconSwap({ icon, size, color, style, testID }: AnimatedIconSwapProps) {
  const reduce = useReducedMotion();
  const [prev, setPrev] = useState<Glyph | null>(null);
  const last = useRef<Glyph>({ icon, color });
  const p = useSharedValue(1);

  useEffect(() => {
    const was = last.current;
    if (was.icon === icon && was.color === color) return;
    last.current = { icon, color };
    if (reduce) return;
    setPrev(was);
    p.value = 0;
    p.value = withTiming(1, { duration: duration.fast, easing: easing.enter });
    const t = setTimeout(() => setPrev(null), duration.fast + 40);
    return () => clearTimeout(t);
  }, [color, icon, p, reduce]);

  const inStyle = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ scale: 0.8 + 0.2 * p.value }] }));
  const outStyle = useAnimatedStyle(() => ({ opacity: 1 - p.value, transform: [{ scale: 1 - 0.2 * p.value }] }));

  return (
    <View style={{ width: size, height: size }} testID={testID}>
      {prev ? (
        <Animated.View style={[StyleSheet.absoluteFill, outStyle]} pointerEvents="none">
          <Ionicons name={prev.icon} size={size} color={prev.color} style={style} />
        </Animated.View>
      ) : null}
      <Animated.View style={[StyleSheet.absoluteFill, inStyle]} pointerEvents="none">
        <Ionicons name={icon} size={size} color={color} style={style} />
      </Animated.View>
    </View>
  );
}
