import {
  BottomSheetBackdrop,
  BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
  useBottomSheetTimingConfigs,
} from "@gorhom/bottom-sheet";
import React, { forwardRef, useCallback, useImperativeHandle, useRef } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/src/components/ui/AppText";
import { IconButton } from "@/src/components/ui/IconButton";
import { StaggerScope } from "@/src/components/ui/StaggerItem";
import { duration, easing } from "@/src/motion";
import { color, layout, radius, spacing } from "@/src/theme";

export interface SheetHandle {
  present: () => void;
  dismiss: () => void;
}

export interface SheetProps {
  /** Heading shown at the top and announced as the sheet's label. */
  title: string;
  children: React.ReactNode;
  /** Called after the sheet has fully closed (swipe, backdrop, Close or dismiss()). Return focus here. */
  onDismiss?: () => void;
  /** Use a scroll view for content that can outgrow 90% of the screen (forms, long captions). */
  scrollable?: boolean;
  closeLabel?: string;
  testID?: string;
}

/**
 * Night Volt bottom sheet (post hub, feedback, pickers). Sizes to its content up to 90% of the
 * window, dims the page with the 70% black scrim and closes on swipe down, backdrop tap or the
 * labelled Close button. Motion follows the system Reduce Motion setting (gorhom ReduceMotion.System).
 * Requires the root BottomSheetModalProvider (app/_layout.tsx).
 */
export const Sheet = forwardRef<SheetHandle, SheetProps>(function Sheet(
  { title, children, onDismiss, scrollable = false, closeLabel = "Close", testID },
  ref,
) {
  const modal = useRef<BottomSheetModal>(null);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // Ease-out rise from the bottom (motion contract). Over-drag past the top rubber-bands.
  const animationConfigs = useBottomSheetTimingConfigs({ duration: duration.base, easing: easing.enter });

  useImperativeHandle(ref, () => ({
    present: () => modal.current?.present(),
    dismiss: () => modal.current?.dismiss(),
  }), []);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={0.7} pressBehavior="close" />
    ),
    [],
  );

  const padBottom = { paddingBottom: insets.bottom + spacing.lg };
  const inner = (
    <>
      <View style={styles.header}>
        <AppText variant="heading" style={styles.title} numberOfLines={2}>
          {title}
        </AppText>
        <IconButton
          icon="close"
          size={24}
          label={closeLabel}
          onPress={() => modal.current?.dismiss()}
          style={styles.close}
          testID={testID ? `${testID}-close` : undefined}
        />
      </View>
      <StaggerScope>{children}</StaggerScope>
    </>
  );

  return (
    <BottomSheetModal
      ref={modal}
      onDismiss={onDismiss}
      enablePanDownToClose
      enableDynamicSizing
      animationConfigs={animationConfigs}
      enableOverDrag
      overDragResistanceFactor={4}
      maxDynamicContentSize={Math.round(height * 0.9)}
      backdropComponent={renderBackdrop}
      backgroundStyle={styles.background}
      handleIndicatorStyle={styles.handle}
      accessibilityLabel={title}
    >
      {scrollable ? (
        <BottomSheetScrollView contentContainerStyle={[styles.content, padBottom]} testID={testID}>
          {inner}
        </BottomSheetScrollView>
      ) : (
        <BottomSheetView style={[styles.content, padBottom]} testID={testID}>
          {inner}
        </BottomSheetView>
      )}
    </BottomSheetModal>
  );
});

const styles = StyleSheet.create({
  background: { backgroundColor: color.overlay, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  handle: { backgroundColor: color.outline, width: 32, height: 4 },
  content: { paddingHorizontal: layout.gutter, gap: spacing.md },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: layout.minTouch },
  title: { flex: 1 },
  close: { marginRight: -spacing.md },
});
