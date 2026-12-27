import { Href, useRouter } from "expo-router";
import React from "react";
import { StyleProp, View, ViewStyle } from "react-native";

import { Button } from "@/src/components/ui";
import { useBeatInfo } from "@/src/hooks/useBeatInfo";
import { recordRoute } from "@/src/navigation/routes";
import { color } from "@/src/theme";
import type { Listing } from "@/src/types/shop";

/** Opens the recorder on a listing's beat. Nothing shows when the listing has no beat to record over. */
export function RecordOver({ listing, label = "Record over it", testID = "listing-record", style }: { listing: Listing; label?: string; testID?: string; style?: StyleProp<ViewStyle> }) {
  // Live listings name their post; fixture listings share its id.
  const beatId = listing.postId === undefined ? listing.id : listing.postId;
  return listing.type === "beat" && beatId ? <Recordable beatId={beatId} label={label} testID={testID} style={style} /> : null;
}

function Recordable({ beatId, label, testID, style }: { beatId: string; label: string; testID: string; style?: StyleProp<ViewStyle> }) {
  const router = useRouter();
  const { load } = useBeatInfo(beatId);
  // Shown while the beat loads, so it does not arrive late and push the page down.
  if (load.status !== "ready" && load.status !== "loading") return null;
  const target = load.status === "ready" ? load.beat.id : beatId;
  return (
    <View style={style}>
      <Button label={label} variant="secondary" icon="mic" iconColor={color.record} fullWidth accessibilityHint="Opens the recorder with this beat. No license needed for a demo." onPress={() => router.push(recordRoute(target) as Href)} testID={testID} />
    </View>
  );
}
