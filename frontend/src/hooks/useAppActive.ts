import { useEffect, useState } from "react";
import { AppState } from "react-native";

/** Whether the app is in front. False while it is in the background or behind a system sheet. */
export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => sub.remove();
  }, []);
  return active;
}
