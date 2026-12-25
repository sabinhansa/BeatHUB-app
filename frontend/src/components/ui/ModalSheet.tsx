import React, { useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SheetModal } from "@/src/components/ui/SheetModal";
import { StaggerScope } from "@/src/components/ui/StaggerItem";
import { useSheetMotion } from "@/src/components/ui/useSheetMotion";
import { color, layout, radius, spacing } from "@/src/theme";

export interface ModalSheetProps {
  visible: boolean;
  /** Swipe down, scrim tap, the handle's Close action, system Back or the screen-reader escape. */
  onRequestClose: () => void;
  /**
   * Runs once the sheet has fully gone. Return focus to whatever opened it here. Open anything native
   * (photos, camera, files, share) from here too, never from a row's press: see `SheetModal`.
   */
  onDismissed?: () => void;
  /** Accessible name of the sheet. */
  label: string;
  children: React.ReactNode;
  testID?: string;
}

const HANDLE_HEIGHT = 20;
const HANDLE_SLOP = (layout.minTouch - HANDLE_HEIGHT) / 2;

/**
 * Compact bottom sheet for the post hub and Profile settings. It sits in a native Modal so system
 * Back closes it and assistive tech stays inside it, dims the page with the 70% scrim and closes on
 * a swipe down (80 dp or a fast flick), a scrim tap or the handle's labelled Close action. It moves
 * like every other sheet (`useSheetMotion`), and rows inside stagger in as it opens. `onDismissed` fires after it
 * has closed, so callers can return focus to the post or control that opened it.
 */
export function ModalSheet({ visible, onRequestClose, onDismissed, label, children, testID = "modal-sheet" }: ModalSheetProps) {
  const insets = useSafeAreaInsets();
  const [sheetHeight, setSheetHeight] = useState(480);
  const { mounted, pan, translateY, scrimOpacity } = useSheetMotion({ visible, height: sheetHeight, onClose: onRequestClose, testID });

  return (
    <SheetModal open={mounted} onGone={onDismissed} onRequestClose={onRequestClose}>
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: scrimOpacity }]}>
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
    </SheetModal>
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
