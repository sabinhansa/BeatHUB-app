import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export type HapticKind = "none" | "light" | "selection" | "success";

/** Fire-and-forget haptic. No-op on web and when the device has no haptic engine. */
export function haptic(kind: HapticKind = "light") {
  if (kind === "none" || Platform.OS === "web") return;
  const run =
    kind === "selection"
      ? Haptics.selectionAsync()
      : kind === "success"
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  void run.catch(() => undefined);
}
