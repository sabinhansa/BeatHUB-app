import { Ionicons } from "@expo/vector-icons";
import { Href, useRouter } from "expo-router";
import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { AnchorRect, Menu, MenuItem, useAnchor } from "@/src/components/ui/Popover";
import { PressableScale } from "@/src/components/ui/PressableScale";
import { duration, useVisibility } from "@/src/motion";
import { beatEditorRoute, recordRoute, ROUTES } from "@/src/navigation/routes";
import { useOptionalData } from "@/src/store/DataContext";
import { color, layout, radius } from "@/src/theme";

/** Post a listing (lane D owns the screen). */
export const SHOP_NEW_ROUTE = "/artist/shop/new";

/**
 * The centre Create button of the tab bar: a compact volt pill with a plus. It opens a small menu
 * that scales out of the button (Record a demo, Post a beat, Post to Shop), the same for everybody;
 * the plus turns 45 degrees into a close glyph while the menu is open.
 */
export function CreateButton() {
  const router = useRouter();
  const data = useOptionalData();
  const { ref, measure } = useAnchor();
  const [anchor, setAnchor] = useState<AnchorRect | null>(null);
  const [open, setOpen] = useState(false);
  const p = useVisibility(open, duration.fast);
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${45 * p.value}deg` }] }));

  const show = async () => {
    setAnchor(await measure());
    setOpen(true);
  };

  // Record a demo on the beat the artist saved last, else the newest published beat.
  const beatId = data?.savedBeatIds?.[0] ?? data?.publishedBeats?.[0]?.id;
  const items: MenuItem[] = [
    {
      key: "record",
      label: "Record a demo",
      hint: "Sing or rap over a beat",
      icon: "mic-outline",
      testID: "create-record",
      onPress: () => router.push((beatId ? recordRoute(beatId) : ROUTES.artistFeed) as Href),
    },
    {
      key: "beat",
      label: "Post a beat",
      hint: "Upload a beat to your profile",
      icon: "musical-notes-outline",
      testID: "create-beat",
      onPress: () => router.push(beatEditorRoute() as Href),
    },
    {
      key: "shop",
      label: "Post to Shop",
      hint: "List a beat, kit or service",
      icon: "pricetag-outline",
      testID: "create-shop",
      onPress: () => router.push(SHOP_NEW_ROUTE as Href),
    },
  ];

  return (
    <View ref={ref} collapsable={false}>
      <PressableScale
        onPress={() => void show()}
        haptics="light"
        accessibilityRole="button"
        accessibilityLabel="Create"
        accessibilityHint="Record a demo, post a beat or post to the Shop."
        accessibilityState={{ expanded: open }}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        testID="tab-create"
        style={styles.button}
      >
        <Animated.View style={turn}>
          <Ionicons name="add" size={24} color={color.onPrimary} />
        </Animated.View>
      </PressableScale>
      <Menu visible={open} onClose={() => setOpen(false)} anchor={anchor} placement="above" width={240} label="Create" items={items} testID="create-menu" />
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 48,
    height: 32,
    minWidth: layout.minTouch,
    borderRadius: radius.md,
    backgroundColor: color.primary,
    alignItems: "center",
    justifyContent: "center",
  },
});
