import React, { createContext, useContext, useRef, useState } from "react";
import { StyleProp, ViewStyle } from "react-native";
import Animated from "react-native-reanimated";

import { EntranceProvider, stagger as staggerTokens, useStaggeredEntrance } from "@/src/motion";

interface Scope {
  next: () => number;
}

const ScopeCtx = createContext<Scope | null>(null);

/**
 * Hands out stagger indexes in render order to every `StaggerItem` / `SheetRow` mounted inside it,
 * so a sheet or menu staggers its rows without each caller counting. Mount a fresh scope when the
 * container opens (ModalSheet and Menu already do). They stagger even on a page that arrived complete.
 */
export function StaggerScope({ children }: { children: React.ReactNode }) {
  const counter = useRef(0);
  const [scope] = useState<Scope>(() => ({ next: () => counter.current++ }));
  return <ScopeCtx.Provider value={scope}><EntranceProvider value>{children}</EntranceProvider></ScopeCtx.Provider>;
}

/** The explicit index, else the next index from the nearest StaggerScope, else null (no stagger). */
export function useStaggerIndex(explicit?: number): number | null {
  const scope = useContext(ScopeCtx);
  const [index] = useState(() => (explicit !== undefined ? explicit : scope ? scope.next() : null));
  return explicit ?? index;
}

export interface StaggerItemProps {
  children: React.ReactNode;
  /** Position in the list. Omit inside a StaggerScope to take the next slot automatically. */
  index?: number;
  /** ms between items: 30 for rows (default), 45 for details settling on a screen. */
  step?: number;
  /** Rise distance in dp. */
  distance?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Rises 8 dp and fades in with ease-out, `index * 30 ms` after mount (capped). Use once per mount. */
export function StaggerItem({ children, index, step = staggerTokens.row, distance, style, testID }: StaggerItemProps) {
  const slot = useStaggerIndex(index) ?? 0;
  const entrance = useStaggeredEntrance(slot, { step, distance });
  return (
    <Animated.View style={[style, entrance]} testID={testID}>
      {children}
    </Animated.View>
  );
}
