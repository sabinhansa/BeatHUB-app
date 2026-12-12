import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

type Setting = "reduceMotionChanged" | "screenReaderChanged";

function useSetting(event: Setting, read: () => Promise<boolean>): boolean {
  const [value, setValue] = useState(false);
  useEffect(() => {
    let alive = true;
    read().then((next) => { if (alive) setValue(Boolean(next)); }, () => undefined);
    const subscription = AccessibilityInfo.addEventListener(event, (next: boolean) => setValue(Boolean(next)));
    return () => {
      alive = false;
      subscription?.remove?.();
    };
  }, [event, read]);
  return value;
}

/** The system Reduce Motion setting, live. False until the first read resolves. */
export function useReduceMotion(): boolean {
  return useSetting("reduceMotionChanged", AccessibilityInfo.isReduceMotionEnabled);
}

/** True while a screen reader (TalkBack, VoiceOver) is running. */
export function useScreenReader(): boolean {
  return useSetting("screenReaderChanged", AccessibilityInfo.isScreenReaderEnabled);
}
