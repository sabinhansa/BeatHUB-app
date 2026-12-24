import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { FeedArtwork } from "@/src/components/feed/FeedArtwork";
import { AppText } from "@/src/components/ui";
import { usePressScale, useStaggeredEntrance } from "@/src/motion";
import { color, easedFade, scrimAlpha, spacing } from "@/src/theme";

export interface GridTile {
  id: string;
  title: string;
  artId: string;
  /** Custom artwork (Shop listings); defaults to the feed artwork for `artId`. */
  art?: React.ReactNode;
  /** Icon for the overlay detail; a play glyph by default (play counts). */
  detailIcon?: keyof typeof Ionicons.glyphMap | null;
  /** Short overlay detail, such as a draft state or a play count. */
  detail?: string;
  testID: string;
  label: string;
  onPress: () => void;
}

export const GRID_GAP = 2;

/** One 4:5 artwork tile: staggered in by its index, scales to 0.97 while held. */
function Tile({ tile, index, width }: { tile: GridTile; index: number; width: number }) {
  const entrance = useStaggeredEntrance(index);
  const press = usePressScale();
  const height = Math.round(width * 1.25);
  return (
    <Animated.View style={[entrance, { width }]}>
      <Pressable
        onPress={tile.onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityLabel={tile.label}
        testID={tile.testID}
      >
        <Animated.View style={[styles.art, { width, height }, press.style]}>
          <View style={StyleSheet.absoluteFill} accessible={false}>{tile.art ?? <FeedArtwork id={tile.artId} width={width} height={height} />}</View>
          <LinearGradient {...TILE_FADE} style={styles.scrim} pointerEvents="none" />
          <View style={styles.caption} pointerEvents="none">
            {tile.detail ? (
              <View style={styles.detail}>
                {tile.detailIcon === null ? null : <Ionicons name={tile.detailIcon ?? "play"} size={11} color={color.artText} />}
                <AppText variant="count" tone="art">{tile.detail}</AppText>
              </View>
            ) : null}
            <AppText variant="meta" tone="art" numberOfLines={1}>{tile.title}</AppText>
          </View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

/** Edge-to-edge three-column tile grid (Instagram / TikTok profile convention). */
export function ProfileGrid({ tiles, width, testID }: { tiles: GridTile[]; width: number; testID: string }) {
  const tileWidth = Math.floor((width - GRID_GAP * 2) / 3);
  return (
    <View style={styles.grid} testID={testID}>
      {tiles.map((tile, index) => <Tile key={tile.id} tile={tile} index={index} width={tileWidth} />)}
    </View>
  );
}

/** Eased ramp from clear to the 70% scrim behind the tile caption. */
const TILE_FADE = easedFade([0, 0, 0], 0, scrimAlpha(color.scrim));

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GRID_GAP },
  art: { overflow: "hidden", backgroundColor: color.panel },
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: "45%" },
  caption: { position: "absolute", left: spacing.sm, right: spacing.sm, bottom: spacing.sm, gap: 2 },
  detail: { flexDirection: "row", alignItems: "center", gap: 3 },
});
