import { useLocalSearchParams } from "expo-router";
import React from "react";

import type { ShareKind } from "@/src/components/messages/parts";
import { ShareScreen } from "@/src/components/messages/ShareScreen";

const KINDS: readonly ShareKind[] = ["beat", "listing", "demo", "service"];

// /artist/messages/share?kind=listing&id=... : pick a person, send the item as a card.
export default function ShareInChat() {
  const { kind, id, pkg } = useLocalSearchParams<{ kind?: string; id?: string; pkg?: string }>();
  const safe = KINDS.includes(kind as ShareKind) ? (kind as ShareKind) : "listing";
  return <ShareScreen kind={safe} id={String(id ?? "")} pkg={pkg ? String(pkg) : undefined} />;
}
