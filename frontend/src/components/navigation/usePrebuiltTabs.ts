import { useEffect, useRef } from "react";

/** After the first screen has settled, and then one tab at a time, so building them is never felt. */
const FIRST_MS = 1500;
const NEXT_MS = 500;

/** Builds the other tabs ahead of the first tap, so they don't slide in empty. */
export function usePrebuiltTabs(navigation: { preload?: (name: string) => void }, names: readonly string[]) {
  const latest = useRef(navigation);
  latest.current = navigation;
  useEffect(() => {
    const timers = names.map((name, i) => setTimeout(() => latest.current.preload?.(name), FIRST_MS + i * NEXT_MS));
    return () => timers.forEach(clearTimeout);
  }, [names]);
}
