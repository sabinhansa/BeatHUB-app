import { useEffect, useRef } from "react";

import { onLaunchPlayed } from "@/src/launch/launchDecision";

/** After the launch animation, once the first screen and Following have settled. */
const FIRST_MS = 1200;
/** Then one tab at a time, so building them is never felt. */
const NEXT_MS = 500;

/** Builds the other tabs ahead of the first tap, so they don't slide in empty. */
export function usePrebuiltTabs(navigation: { preload?: (name: string) => void }, names: readonly string[]) {
  const latest = useRef(navigation);
  latest.current = navigation;
  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = [];
    const off = onLaunchPlayed(() => {
      timers = names.map((name, i) => setTimeout(() => latest.current.preload?.(name), FIRST_MS + i * NEXT_MS));
    });
    return () => {
      off();
      timers.forEach(clearTimeout);
    };
  }, [names]);
}
