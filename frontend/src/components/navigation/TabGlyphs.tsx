import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { duration, easing } from "@/src/motion";

/**
 * BeatHUB's own tab glyphs, drawn on a 24 grid with one 1.8 stroke weight. Each keeps the shape
 * people already read (house, bag, speech bubble, person) and adds one music detail so the bar
 * feels like ours: an equaliser for a door, a note on the bag, a waveform in the bubble, and
 * headphones on the person. The filled variant is the selected state; its music detail is cut out
 * in the bar colour so it still shows.
 */
export type TabGlyphName = "home" | "shop" | "messages" | "profile";

const STROKE = 1.8;

interface GlyphProps {
  size: number;
  color: string;
  /** The colour the filled variant's detail is cut out in (the bar background). */
  cutout: string;
}

const line = (color: string, width = STROKE) => ({ stroke: color, strokeWidth: width, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" });

const HOUSE = "M4 10.6 12 4.2l8 6.4v8.4a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 19z";
const BAG = "M5.4 8.2h13.2l-1 11.1a1.6 1.6 0 0 1-1.6 1.5H8a1.6 1.6 0 0 1-1.6-1.5z";
const BUBBLE = "M12 4.6c4.4 0 8 2.9 8 6.9s-3.6 6.9-8 6.9c-1 0-2-.15-2.9-.44L5 19.6l1.2-3.4C4.8 15 4 13.3 4 11.5c0-4 3.6-6.9 8-6.9z";
const SHOULDERS = "M5.6 20.2c.8-3.2 3.3-5.1 6.4-5.1s5.6 1.9 6.4 5.1";
const SHOULDERS_FILLED = "M5.6 20.2c.8-3.2 3.3-5.1 6.4-5.1s5.6 1.9 6.4 5.1c.1.4-.2.8-.6.8H6.2c-.4 0-.7-.4-.6-.8z";

function Home({ size, color, cutout, filled }: GlyphProps & { filled: boolean }) {
  const bars = filled ? cutout : color;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={HOUSE} {...line(color)} fill={filled ? color : "none"} />
      <Path d="M9.4 16.2v2M12 13.4v4.8M14.6 15.2v3" {...line(bars, 1.7)} />
    </Svg>
  );
}

function Shop({ size, color, cutout, filled }: GlyphProps & { filled: boolean }) {
  const note = filled ? cutout : color;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={BAG} {...line(color)} fill={filled ? color : "none"} />
      <Path d="M9 8.2V7a3 3 0 0 1 6 0v1.2" {...line(color)} />
      <Path d="M13 16V11.6c.9.2 1.7.8 2 1.7" {...line(note, 1.5)} />
      <Circle cx={11.6} cy={16.1} r={1.5} fill={note} />
    </Svg>
  );
}

function Messages({ size, color, cutout, filled }: GlyphProps & { filled: boolean }) {
  const wave = filled ? cutout : color;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={BUBBLE} {...line(color)} fill={filled ? color : "none"} />
      <Path d="M8.6 10.6v1.8M12 9v5M15.4 10.6v1.8" {...line(wave, 1.7)} />
    </Svg>
  );
}

function Profile({ size, color, filled }: GlyphProps & { filled: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={9.6} r={3} {...line(color)} fill={filled ? color : "none"} />
      <Path d={filled ? SHOULDERS_FILLED : SHOULDERS} {...line(color)} fill={filled ? color : "none"} />
      <Path d="M6.9 10.4a5.1 5.1 0 0 1 10.2 0" {...line(color, 1.6)} />
      <Rect x={5.7} y={9.6} width={2.2} height={3.4} rx={1.1} fill={color} />
      <Rect x={16.1} y={9.6} width={2.2} height={3.4} rx={1.1} fill={color} />
    </Svg>
  );
}

const GLYPHS = { home: Home, shop: Shop, messages: Messages, profile: Profile } as const;

/** One glyph in its outline or filled form, with no animation. */
export function TabGlyph({ name, filled, size, color, cutout }: GlyphProps & { name: TabGlyphName; filled: boolean }) {
  const G = GLYPHS[name];
  return <G size={size} color={color} cutout={cutout} filled={filled} />;
}

/**
 * A tab glyph that crossfades between outline (grey) and filled (volt) when its tab is selected:
 * the outgoing form shrinks a touch while the incoming one grows in, overlapping so there is never
 * an empty frame. Reduce Motion switches it at once.
 */
export function AnimatedTabGlyph({ name, focused, size, color, focusedColor, cutout, testID }: { name: TabGlyphName; focused: boolean; size: number; color: string; focusedColor: string; cutout: string; testID?: string }) {
  const reduce = useReducedMotion();
  const on = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    const to = focused ? 1 : 0;
    on.value = reduce ? to : withTiming(to, { duration: duration.fast, easing: focused ? easing.enter : easing.exit });
  }, [focused, on, reduce]);
  const filledStyle = useAnimatedStyle(() => ({ opacity: on.value, transform: [{ scale: 0.85 + 0.15 * on.value }] }));
  const outlineStyle = useAnimatedStyle(() => ({ opacity: 1 - on.value, transform: [{ scale: 1 - 0.15 * on.value }] }));
  return (
    <View style={{ width: size, height: size }} testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, outlineStyle]}>
        <TabGlyph name={name} filled={false} size={size} color={color} cutout={cutout} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, filledStyle]}>
        <TabGlyph name={name} filled size={size} color={focusedColor} cutout={cutout} />
      </Animated.View>
    </View>
  );
}

/**
 * The centre button's glyph: a rounded play triangle, nudged right so it looks centred. It reads as
 * "make some music" and turns into a close glyph while the Create menu is open.
 */
export function PlayGlyph({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M8.6 6.4v11.2c0 .9 1 1.4 1.7.9l8.4-5.6c.65-.43.65-1.37 0-1.8l-8.4-5.6c-.7-.5-1.7 0-1.7.9z" fill={color} />
    </Svg>
  );
}

export function CloseGlyph({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M7 7l10 10M17 7 7 17" {...line(color, 2.4)} />
    </Svg>
  );
}
