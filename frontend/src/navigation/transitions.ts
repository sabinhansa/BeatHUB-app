// How screens arrive. One rule for the whole app (docs/motion.md): deeper comes from the right, a task
// rises from the bottom, and only a change of session fades.
import type { BottomTabNavigationOptions } from "@react-navigation/bottom-tabs";
import type { NativeStackNavigationOptions } from "@react-navigation/native-stack";

import { duration } from "@/src/motion";

/** Going deeper: a profile, a post, a listing, a chat. The iOS push, and its look-alike on Android. */
export const DEEPER = { animation: "ios_from_right" } as const satisfies NativeStackNavigationOptions;

/** A task on top of what you were doing: record, edit a beat, post to the Shop, send in a chat. */
export const TASK = { animation: "slide_from_bottom", animationDuration: duration.page } as const satisfies NativeStackNavigationOptions;

/** Signing in or out swaps the whole app, so nothing slides. */
export const SESSION = { animation: "fade", animationDuration: duration.slow } as const satisfies NativeStackNavigationOptions;

/** The page is on screen already: a swipe pulled it in. */
export const ARRIVED = { animation: "none" } as const satisfies NativeStackNavigationOptions;

/**
 * `TabScene` slides the bottom tabs, so the navigator's own animation is empty. It is still named,
 * because without one the navigator hides the tab being left at once.
 */
export const TAB_SCENES = {
  animation: "shift",
  transitionSpec: { animation: "timing", config: { duration: 0 } },
  sceneStyleInterpolator: () => ({ sceneStyle: {} }),
  sceneStyle: { backgroundColor: "transparent" },
} as const satisfies BottomTabNavigationOptions;
