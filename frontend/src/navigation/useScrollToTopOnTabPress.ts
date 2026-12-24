import { NavigationContext } from "@react-navigation/native";
import { useContext, useEffect, useRef } from "react";

type TabEvents = { addListener: (type: "tabPress", listener: (event: { defaultPrevented?: boolean }) => void) => () => void };
type NavigationNode = { getParent: () => NavigationNode | undefined; getState: () => { type?: string; index: number } | undefined; isFocused: () => boolean };

/**
 * Tapping the tab you are already on runs `toTop`, the shortcut every social app has. Only the tab's
 * first screen reacts: on a pushed screen the same tap goes back to that first screen instead (the
 * stack handles that itself). Without a navigator, such as in a screen test, it does nothing.
 */
export function useScrollToTopOnTabPress(toTop: () => void) {
  const navigation = useContext(NavigationContext) as unknown as NavigationNode | undefined;
  const latest = useRef(toTop);
  latest.current = toTop;

  useEffect(() => {
    const unsubscribe: (() => void)[] = [];
    for (let node = navigation; node; node = node.getParent()) {
      if (node.getState()?.type !== "tab") continue;
      unsubscribe.push((node as unknown as TabEvents).addListener("tabPress", (event) => {
        if (!navigation?.isFocused() || event.defaultPrevented) return;
        const own = navigation.getState();
        if (own?.type === "stack" && own.index > 0) return;
        requestAnimationFrame(() => latest.current());
      }));
    }
    return () => unsubscribe.forEach((off) => off());
  }, [navigation]);
}
