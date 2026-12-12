import React, { forwardRef } from "react";
import { GestureResponderEvent, Pressable, PressableProps, StyleProp, View, ViewStyle } from "react-native";
import Animated from "react-native-reanimated";

import { haptic, HapticKind, scale, usePressScale } from "@/src/motion";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, "style" | "children"> {
  children?: React.ReactNode;
  /** Plain style only (no function form): the pressed state is the scale, not a restyle. */
  style?: StyleProp<ViewStyle>;
  /** Pressed scale. 0.97 for everyday surfaces; deeper values read as anticipation. */
  pressedScale?: number;
  /** Haptic on press. `light` for primary actions, `selection` for toggles and tabs. */
  haptics?: HapticKind;
}

/**
 * The one tappable surface: snaps to 0.97 while held (no tween), follows through to 1 on release,
 * and optionally fires a haptic on press. Reduce Motion keeps it still. Every primitive that
 * responds to touch builds on this.
 */
export const PressableScale = forwardRef<View, PressableScaleProps>(function PressableScale(
  { children, style, pressedScale = scale.press, haptics = "none", onPressIn, onPressOut, onPress, disabled, ...rest },
  ref,
) {
  const press = usePressScale(pressedScale);
  return (
    <AnimatedPressable
      ref={ref}
      {...rest}
      disabled={disabled}
      onPressIn={(e: GestureResponderEvent) => {
        press.onPressIn();
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        press.onPressOut();
        onPressOut?.(e);
      }}
      onPress={(e: GestureResponderEvent) => {
        if (disabled) return;
        haptic(haptics);
        onPress?.(e);
      }}
      style={[style, press.style]}
    >
      {children}
    </AnimatedPressable>
  );
});
