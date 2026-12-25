import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { Dimensions, Modal, Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { haptic } from "@/src/components/shop/common";
import { SORTS } from "@/src/components/shop/filters";
import { AppText } from "@/src/components/ui";
import { exit, duration, usePopover } from "@/src/motion";
import { color, layout, radius, shadow, spacing } from "@/src/theme";
import type { ShopSort } from "@/src/types/shop";

/**
 * Sort trigger plus a popover menu that grows from 0.95 at the trigger's corner and shrinks back
 * into it on close (ease-in, 20% shorter).
 */
export function SortPopover({ value, onChange }: { value: ShopSort; onChange: (next: ShopSort) => void }) {
  const trigger = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [anchor, setAnchor] = useState({ top: 0, right: 0 });
  const pop = usePopover(open);
  const current = SORTS.find((s) => s.id === value)!;

  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => setMounted(false), exit(duration.fast));
    return () => clearTimeout(t);
  }, [open]);

  const show = () => {
    trigger.current?.measureInWindow((x, y, w, h) => {
      setAnchor({ top: y + h + 4, right: Math.max(spacing.sm, Dimensions.get("window").width - (x + w)) });
      setMounted(true);
      requestAnimationFrame(() => setOpen(true));
    });
  };

  return (
    <>
      <Pressable
        ref={trigger}
        onPress={show}
        accessibilityRole="button"
        accessibilityLabel={`Sort: ${current.label}`}
        accessibilityState={{ expanded: open }}
        testID="shop-sort-trigger"
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        <Ionicons name={current.icon} size={16} color={current.accent} />
        <AppText variant="bodyStrong">{current.label}</AppText>
        <Ionicons name="chevron-down" size={14} color={color.textSecondary} />
      </Pressable>
      <Modal visible={mounted} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityLabel="Close sort menu" accessibilityRole="button" />
        <Animated.View
          style={[styles.menu, { top: anchor.top, right: anchor.right }, shadow.card, pop.style, { transformOrigin: "top right" }]}
          accessibilityRole="menu"
          testID="shop-sort-menu"
        >
          {SORTS.map((s) => {
            const selected = s.id === value;
            return (
              <Pressable
                key={s.id}
                accessibilityRole="menuitem"
                accessibilityState={{ selected }}
                accessibilityLabel={s.label}
                onPress={() => { haptic(); onChange(s.id); setOpen(false); }}
                style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
              >
                <Ionicons name={s.icon} size={18} color={s.accent} />
                <AppText variant={selected ? "bodyStrong" : "body"} style={styles.flex}>{s.label}</AppText>
                {selected ? <Ionicons name="checkmark" size={18} color={s.accent} /> : null}
              </Pressable>
            );
          })}
        </Animated.View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  trigger: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: layout.minTouch, paddingLeft: spacing.sm },
  pressed: { opacity: 0.6 },
  menu: { position: "absolute", width: 220, backgroundColor: color.panel, borderRadius: radius.lg, paddingVertical: spacing.xs },
  item: { flexDirection: "row", alignItems: "center", minHeight: layout.minTouch, paddingHorizontal: spacing.lg, gap: spacing.sm },
  itemPressed: { backgroundColor: color.overlay },
});
