import { Href, useRouter } from "expo-router";
import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { CloseGlyph, PlayGlyph } from "@/src/components/navigation/CreateGlyphs";
import { AnchorRect, Menu, MenuItem, useAnchor } from "@/src/components/ui/Popover";
import { PressableScale } from "@/src/components/ui/PressableScale";
import { duration, useVisibility } from "@/src/motion";
import { beatEditorRoute, newVideoRoute, ROUTES } from "@/src/navigation/routes";
import { accent, color, layout, radius } from "@/src/theme";

/** Post a listing (lane D owns the screen). */
export const SHOP_NEW_ROUTE = "/shop/new";

/**
 * The centre Create button of the tab bar: a compact volt pill with a play glyph ("make some
 * music"). It opens a small menu that scales out of the button (Post a video, Record a demo, Post a beat, Post to
 * Shop), the same for everybody; the play glyph turns and fades into a close glyph while the menu is
 * open.
 */
export function CreateButton() {
  const router = useRouter();
  const { ref, measure } = useAnchor();
  const [anchor, setAnchor] = useState<AnchorRect | null>(null);
  const [open, setOpen] = useState(false);
  const p = useVisibility(open, duration.fast);
  const playStyle = useAnimatedStyle(() => ({ opacity: 1 - p.value, transform: [{ rotate: `${90 * p.value}deg` }, { scale: 1 - 0.3 * p.value }] }));
  const closeStyle = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ rotate: `${-90 * (1 - p.value)}deg` }, { scale: 0.7 + 0.3 * p.value }] }));

  const show = async () => {
    setAnchor(await measure());
    setOpen(true);
  };

  const items: MenuItem[] = [
    {
      key: "video",
      label: "Post a video",
      hint: "Film or pick one, add a beat",
      icon: "videocam",
      tint: accent.mint,
      testID: "create-video",
      onPress: () => router.push(newVideoRoute() as Href),
    },
    {
      key: "record",
      label: "Record a demo",
      hint: "Pick a beat, then sing or rap",
      icon: "mic",
      tint: color.record,
      testID: "create-record",
      onPress: () => router.push(ROUTES.pickBeat as Href),
    },
    {
      key: "beat",
      label: "Post a beat",
      hint: "Upload a beat to your profile",
      icon: "musical-notes",
      tint: color.primary,
      testID: "create-beat",
      onPress: () => router.push(beatEditorRoute() as Href),
    },
    {
      key: "shop",
      label: "Post to Shop",
      hint: "List a beat, kit or service",
      icon: "pricetag",
      tint: color.money,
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
        accessibilityHint="Post a video, record a demo, post a beat or post to the Shop."
        accessibilityState={{ expanded: open }}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        testID="tab-create"
        style={styles.button}
      >
        <View style={styles.glyph}>
          <Animated.View style={[StyleSheet.absoluteFill, playStyle]} testID="tab-create-play">
            <PlayGlyph size={GLYPH} color={color.onPrimary} />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, closeStyle]}>
            <CloseGlyph size={GLYPH} color={color.onPrimary} />
          </Animated.View>
        </View>
      </PressableScale>
      <Menu visible={open} onClose={() => setOpen(false)} anchor={anchor} placement="above" width={240} label="Create" items={items} testID="create-menu" />
    </View>
  );
}

const GLYPH = 22;

const styles = StyleSheet.create({
  button: {
    width: 50,
    height: 34,
    minWidth: layout.minTouch,
    borderRadius: radius.md,
    backgroundColor: color.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: { width: GLYPH, height: GLYPH },
});
