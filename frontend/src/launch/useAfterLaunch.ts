import { useEffect, useRef } from "react";

import { onLaunchPlayed } from "./launchDecision";

/** Runs once, `ms` after the launch animation has finished. Building screens during it makes the logo stop. */
export function useAfterLaunch(ms: number, run: () => void, enabled = true) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (!enabled) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onLaunchPlayed(() => { timer = setTimeout(() => latest.current(), ms); });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [enabled, ms]);
}
