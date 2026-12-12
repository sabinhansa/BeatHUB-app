import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Modal, Pressable, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { StaggerScope } from "@/src/components/ui/StaggerItem";
import { useReduceMotion } from "@/src/hooks/useAccessibilitySettings";
import { curve, duration, exit, rubberBand } from "@/src/motion";
import { color, feedLayout, layout, radius, spacing } from "@/src/theme";

export interface ModalSheetProps {
  visible: boolean;
  /** Swipe down, scrim tap, the handle's Close action, system Back or the screen-reader escape. */
  onRequestClose: () => void;
  /** Runs once the sheet has fully gone. Return focus to whatever opened it here. */
  onDismissed?: () => void;
  /** Accessible name of the sheet. */
  label: string;
  children: React.ReactNode;
  testID?: string;
}

const HANDLE_HEIGHT = 20;
// Gesture-driven, so this sheet runs on React Native's Animated with the contract's curves.
const ENTER = Easing.bezier(...curve.enter);
const EXIT = Easing.bezier(...curve.exit);
const MOVE = Easing.bezier(...curve.move);
const ENTER_MS = duration.base;
const EXIT_MS = exit(duration.base);
const HANDLE_SLOP = (layout.minTouch - HANDLE_HEIGHT) / 2;

/**
 * Compact bottom sheet for the post hub and Profile settings. It sits in a native Modal so system
 * Back closes it and assistive tech stays inside it, dims the page with the 70% scrim and closes on
 * a swipe down (80 dp or a fast flick), a scrim tap or the handle's labelled Close action. It rises
 * from the bottom with ease-out (220 ms) and leaves 20% faster with ease-in (176 ms), or instantly
 * with Reduce Motion. Dragging up past the top rubber-bands; rows inside stagger in as it opens. `onDismissed` fires after it
 * has closed, so callers can return focus to the post or control that opened it.
 */
export function ModalSheet({ visible, onRequestClose, onDismissed, label, children, testID = "modal-sheet" }: ModalSheetProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const [sheetHeight, setSheetHeight] = useState(480);
  const progress = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const heightRef = useRef(sheetHeight);
  heightRef.current = sheetHeight;
  const latest = useRef({ onRequestClose, onDismissed, visible });
  latest.current = { onRequestClose, onDismissed, visible };

  useEffect(() => {
    if (visible) {
      setMounted(true);
      drag.setValue(0);
      progress.stopAnimation();
      if (reduceMotion) progress.setValue(1);
      else Animated.timing(progress, { toValue: 1, duration: ENTER_MS, easing: ENTER, useNativeDriver: true }).start();
      return;
    }
    if (!mounted) return;
    const finish = () => {
      if (latest.current.visible) return; // reopened while closing
      setMounted(false);
      latest.current.onDismissed?.();
    };
    progress.stopAnimation();
    if (reduceMotion) {
      progress.setValue(0);
      finish();
    } else {
      Animated.timing(progress, { toValue: 0, duration: EXIT_MS, easing: EXIT, useNativeDriver: true }).start(finish);
    }
    // `mounted` is read, not tracked: only a change of `visible` starts an animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduceMotion]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .failOffsetX([-24, 24])
        .activeOffsetY([-10, 10])
        // Down follows the finger; up past the resting top resists like iOS (rubber band).
        .onUpdate((event) => drag.setValue(event.translationY >= 0 ? event.translationY : rubberBand(event.translationY, heightRef.current)))
        .onEnd((event) => {
          if (event.translationY >= feedLayout.hubDismissDistance || event.velocityY >= feedLayout.hubDismissVelocity) {
            latest.current.onRequestClose();
          } else {
            Animated.timing(drag, { toValue: 0, duration: duration.base, easing: MOVE, useNativeDriver: true }).start();
          }
        })
        .withTestId(`${testID}-pan`),
    [drag, testID],
  );

  if (!mounted) return null;

  const translateY = Animated.add(progress.interpolate({ inputRange: [0, 1], outputRange: [sheetHeight, 0] }), drag);

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onRequestClose}>
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: progress }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onRequestClose}
            accessible={false}
            importantForAccessibility="no"
            testID={`${testID}-scrim`}
          />
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View
            style={[styles.sheet, { paddingBottom: insets.bottom + spacing.sm, transform: [{ translateY }] }]}
            onLayout={(event) => setSheetHeight(Math.max(1, Math.round(event.nativeEvent.layout.height)))}
            accessibilityViewIsModal
            accessibilityLabel={label}
            onAccessibilityEscape={onRequestClose}
            testID={testID}
          >
            <Pressable
              onPress={onRequestClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={{ top: HANDLE_SLOP, bottom: HANDLE_SLOP }}
              style={styles.handleArea}
              testID={`${testID}-close`}
            >
              <View style={styles.handle} />
            </Pressable>
            <StaggerScope>{children}</StaggerScope>
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  scrim: { backgroundColor: color.scrim },
  sheet: {
    backgroundColor: color.overlay,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: "88%",
  },
  handleArea: { alignSelf: "stretch", height: HANDLE_HEIGHT, minHeight: HANDLE_HEIGHT, alignItems: "center", justifyContent: "center" },
  handle: { width: 32, height: 4, borderRadius: 2, backgroundColor: color.outline },
});
