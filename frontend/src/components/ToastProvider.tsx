import { Ionicons } from "@expo/vector-icons";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { duration, exit, haptic, usePulse, useVisibility } from "@/src/motion";
import { color, radius, shadow, spacing, textStyles } from "@/src/theme";

type ToastType = "info" | "success" | "error";

interface ToastState {
  id: number;
  message: string;
  type: ToastType;
}

interface ToastCtx {
  showToast: (message: string, type?: ToastType) => void;
}

const Ctx = createContext<ToastCtx | undefined>(undefined);

/** How long a toast stays readable before it leaves. */
const HOLD_MS = 2600;
/** Travel from the top edge the toast is anchored to. */
const TRAVEL = 24;

const ICON: Record<ToastType, keyof typeof Ionicons.glyphMap> = {
  success: "checkmark-circle",
  error: "alert-circle",
  info: "information-circle",
};
const TINT: Record<ToastType, string> = { success: color.primary, error: color.error, info: color.textSecondary };

/**
 * One toast at a time, anchored to the top edge under the status bar. It drops in from that edge
 * with ease-out and leaves back up into it 20% faster with ease-in. Success toasts pulse their
 * check as they land (and give a success haptic). Flat overlay fill, no coloured border.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const [visible, setVisible] = useState(false);
  const seq = useRef(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, type: ToastType = "info") => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (clearTimer.current) clearTimeout(clearTimer.current);
    seq.current += 1;
    setToast({ id: seq.current, message, type });
    setVisible(true);
    if (type === "success") haptic("success");
    hideTimer.current = setTimeout(() => {
      setVisible(false);
      clearTimer.current = setTimeout(() => setToast(null), exit(duration.base));
    }, HOLD_MS);
  }, []);

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (clearTimer.current) clearTimeout(clearTimer.current);
    },
    [],
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {toast ? <ToastView toast={toast} visible={visible} top={insets.top + spacing.sm} /> : null}
    </Ctx.Provider>
  );
}

function ToastView({ toast, visible, top }: { toast: ToastState; visible: boolean; top: number }) {
  const p = useVisibility(visible, duration.base);
  const slide = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * -TRAVEL }, { scale: 0.96 + 0.04 * p.value }],
  }));
  // Pulse the check on each new success toast once it has landed.
  const { style: pulse, pulse: fire } = usePulse();
  useEffect(() => {
    if (toast.type !== "success") return;
    const t = setTimeout(fire, duration.base * 0.6);
    return () => clearTimeout(t);
  }, [fire, toast.id, toast.type]);

  return (
    <Animated.View style={[styles.wrap, { top, pointerEvents: "none" }, slide]} testID="toast">
      <View style={styles.toast} accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Animated.View style={pulse}>
          <Ionicons name={ICON[toast.type]} size={20} color={TINT[toast.type]} />
        </Animated.View>
        <Text style={styles.text} numberOfLines={2}>
          {toast.message}
        </Text>
      </View>
    </Animated.View>
  );
}

export function useToast(): ToastCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: spacing.lg, right: spacing.lg, alignItems: "center", zIndex: 1000 },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: color.panel,
    borderRadius: radius.pill,
    paddingLeft: spacing.md,
    paddingRight: spacing.lg,
    paddingVertical: spacing.sm + spacing.xs,
    maxWidth: 480,
    ...shadow.card,
  },
  text: { ...textStyles.bodyStrong, color: color.text, flexShrink: 1 },
});
