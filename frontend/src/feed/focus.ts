import { AccessibilityInfo, findNodeHandle, Platform } from "react-native";

/**
 * Moves screen-reader (and, on web, keyboard) focus to a mounted view. Used when the post hub
 * closes so focus lands back on the post that opened it instead of the top of the screen.
 */
export function focusOn(target: unknown): void {
  if (!target) return;
  if (Platform.OS === "web") {
    (target as { focus?: () => void }).focus?.();
    return;
  }
  // findNodeHandle accepts host instances and component refs alike.
  const node = findNodeHandle(target as Parameters<typeof findNodeHandle>[0]);
  if (node) AccessibilityInfo.setAccessibilityFocus(node);
}
