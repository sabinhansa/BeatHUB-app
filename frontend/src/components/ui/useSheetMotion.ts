import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing } from "react-native";
import { Gesture } from "react-native-gesture-handler";

import { useReduceMotion } from "@/src/hooks/useAccessibilitySettings";
import { curve, duration, exit, rubberBand } from "@/src/motion";
import { feedLayout } from "@/src/theme";

interface SheetMotionOptions {
  visible: boolean;
  /** The sheet's height, which is how far it travels. */
  height: number;
  onClose: () => void;
  /** Runs once the sheet has fully gone. */
  onClosed: () => void;
  /** Vertical travel before a drag takes over from taps. */
  activeOffsetY?: number;
  testID: string;
}

const GLIDE = Easing.bezier(...curve.glide);

/**
 * How every bottom sheet moves. It rises and leaves along the same glide as a page, follows the
 * finger down, resists upward, and closes on a long enough drag or a flick. The scrim fades with the
 * sheet's real place, also while it is dragged. Reduce Motion shows and hides it at once.
 * It runs on React Native's Animated, because the drag and the glide are added together.
 */
export function useSheetMotion({ visible, height, onClose, onClosed, activeOffsetY = 10, testID }: SheetMotionOptions) {
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const latest = useRef({ onClose, onClosed, visible, height });
  latest.current = { onClose, onClosed, visible, height };

  useEffect(() => {
    if (visible) {
      setMounted(true);
      drag.setValue(0);
      progress.stopAnimation();
      if (reduceMotion) progress.setValue(1);
      else Animated.timing(progress, { toValue: 1, duration: duration.page, easing: GLIDE, useNativeDriver: true }).start();
      return;
    }
    if (!mounted) return;
    const finish = () => {
      if (latest.current.visible) return; // reopened while closing
      setMounted(false);
      latest.current.onClosed();
    };
    progress.stopAnimation();
    if (reduceMotion) {
      progress.setValue(0);
      finish();
    } else {
      Animated.timing(progress, { toValue: 0, duration: exit(duration.page), easing: GLIDE, useNativeDriver: true }).start(finish);
    }
    // `mounted` is read, not tracked: only a change of `visible` starts an animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduceMotion]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .failOffsetX([-24, 24])
        .activeOffsetY([-activeOffsetY, activeOffsetY])
        .onUpdate((event) => drag.setValue(event.translationY >= 0 ? event.translationY : rubberBand(event.translationY, latest.current.height)))
        .onEnd((event) => {
          if (event.translationY >= feedLayout.hubDismissDistance || event.velocityY >= feedLayout.hubDismissVelocity) latest.current.onClose();
          else Animated.timing(drag, { toValue: 0, duration: duration.base, easing: GLIDE, useNativeDriver: true }).start();
        })
        .withTestId(`${testID}-pan`),
    [activeOffsetY, drag, testID],
  );

  const translateY = Animated.add(progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }), drag);
  const scrimOpacity = translateY.interpolate({ inputRange: [0, Math.max(1, height)], outputRange: [1, 0], extrapolate: "clamp" });
  return { mounted, pan, translateY, scrimOpacity };
}
