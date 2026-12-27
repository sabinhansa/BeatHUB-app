import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";

import { PressableScale } from "@/src/components/ui/PressableScale";
import { StaggerItem, StaggerScope } from "@/src/components/ui/StaggerItem";
import { duration, exit, haptic, usePopover } from "@/src/motion";
import { color, layout, radius, shadow, spacing, textStyles } from "@/src/theme";

/** A trigger's rectangle in window coordinates (from `measureInWindow`). */
export interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Ref + measure for a popover trigger. `measure()` resolves the trigger's window rect, so the
 * popover can grow out of it.
 */
export function useAnchor<T extends View = View>() {
  const ref = useRef<T>(null);
  const measure = useCallback(
    () =>
      new Promise<AnchorRect | null>((resolve) => {
        const node = ref.current;
        if (!node?.measureInWindow) return resolve(null);
        node.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
      }),
    [],
  );
  return { ref, measure };
}

export interface PopoverProps {
  visible: boolean;
  onClose: () => void;
  /** Where the trigger is. The popover sits next to it and scales out of it. */
  anchor: AnchorRect | null;
  /** Side of the trigger the popover opens on. */
  placement?: "above" | "below";
  width?: number;
  /** Accessible name of the popover. */
  label: string;
  children: React.ReactNode;
  testID?: string;
}

const GAP = spacing.sm;

/**
 * Small floating surface anchored to its trigger. It enters from the trigger at scale 0.95 with
 * ease-out (160 ms) and exits back into it 20% faster with ease-in. A tap outside, system Back or
 * the screen-reader escape closes it. Content rows stagger in.
 */
export function Popover({ visible, onClose, anchor, placement = "above", width = 220, label, children, testID = "popover" }: PopoverProps) {
  const { width: winW, height: winH } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const { style } = usePopover(visible && mounted);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }
    const t = setTimeout(() => setMounted(false), exit(duration.fast));
    return () => clearTimeout(t);
  }, [visible]);

  if (!mounted || !anchor) return null;

  const centre = anchor.x + anchor.width / 2;
  const left = Math.min(Math.max(layout.gutter, centre - width / 2), winW - width - layout.gutter);
  // Origin = the point of the popover nearest the trigger's centre, so it grows out of the trigger.
  const originX = Math.min(Math.max(0, centre - left), width);
  const position =
    placement === "above"
      ? { bottom: winH - anchor.y + GAP, transformOrigin: `${originX}px 100%` }
      : { top: anchor.y + anchor.height + GAP, transformOrigin: `${originX}px 0%` };

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no" testID={`${testID}-scrim`} />
      <Animated.View
        style={[styles.surface, { left, width }, position, style]}
        accessibilityViewIsModal
        accessibilityLabel={label}
        onAccessibilityEscape={onClose}
        testID={testID}
      >
        <StaggerScope>{children}</StaggerScope>
      </Animated.View>
    </Modal>
  );
}

export interface MenuItem {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** The icon's colour, when the action has one of its own. */
  tint?: string;
  /** One short line under the label. */
  hint?: string;
  onPress: () => void;
  testID?: string;
}

export interface MenuProps extends Omit<PopoverProps, "children"> {
  items: readonly MenuItem[];
}

/** A Popover holding a short list of actions (two or three: Hick's law). Rows stagger 30 ms apart. */
export function Menu({ items, onClose, ...popover }: MenuProps) {
  return (
    <Popover {...popover} onClose={onClose}>
      {items.map((item) => (
        <StaggerItem key={item.key}>
          <PressableScale
            onPress={() => {
              haptic("selection");
              onClose();
              item.onPress();
            }}
            accessibilityRole="menuitem"
            accessibilityLabel={item.label}
            accessibilityHint={item.hint}
            testID={item.testID}
            style={styles.item}
          >
            <Ionicons name={item.icon} size={22} color={item.tint ?? color.text} />
            <View style={styles.itemText}>
              <Text style={styles.itemLabel} numberOfLines={1}>{item.label}</Text>
              {item.hint ? <Text style={styles.itemHint} numberOfLines={1}>{item.hint}</Text> : null}
            </View>
          </PressableScale>
        </StaggerItem>
      ))}
    </Popover>
  );
}

const styles = StyleSheet.create({
  surface: {
    position: "absolute",
    backgroundColor: color.panel,
    borderRadius: radius.lg,
    paddingVertical: spacing.xs,
    ...shadow.card,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: layout.minTouch + spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  itemText: { flex: 1, gap: 0 },
  itemLabel: { ...textStyles.row, color: color.text },
  itemHint: { ...textStyles.meta, color: color.textSecondary },
});
