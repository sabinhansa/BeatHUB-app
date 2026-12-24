// How screens arrive. One rule for the whole app (docs/motion.md): deeper comes from the right, a task
// rises from the bottom, and only a change of session fades.
import type { BottomTabNavigationOptions } from "@react-navigation/bottom-tabs";
import type { NativeStackNavigationOptions } from "@react-navigation/native-stack";
import { Easing } from "react-native";

import { curve, duration } from "@/src/motion";

/** Going deeper: a profile, a post, a listing, a chat. The iOS push, and its look-alike on Android. */
export const DEEPER = { animation: "ios_from_right" } as const satisfies NativeStackNavigationOptions;

/** A task on top of what you were doing: record, edit a beat, post to the Shop, send in a chat. */
export const TASK = { animation: "slide_from_bottom", animationDuration: duration.page } as const satisfies NativeStackNavigationOptions;

/** Signing in or out swaps the whole app, so nothing slides. */
export const SESSION = { animation: "fade", animationDuration: duration.slow } as const satisfies NativeStackNavigationOptions;

/** The page is on screen already: a swipe pulled it in. */
export const ARRIVED = { animation: "none" } as const satisfies NativeStackNavigationOptions;

/** The bottom tabs sit side by side, so the screens slide the way the tabs are laid out. */
export function tabSlide(width: number, reduceMotion: boolean): BottomTabNavigationOptions {
  if (reduceMotion) return { animation: "none" };
  return {
    animation: "shift",
    transitionSpec: { animation: "timing", config: { duration: duration.page, easing: Easing.bezier(...curve.glide) } },
    sceneStyleInterpolator: ({ current }) => ({
      sceneStyle: { transform: [{ translateX: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-width, 0, width] }) }] },
    }),
  };
}
