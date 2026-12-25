import React from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { ProfileAvatar } from "@/src/components/profile/ProfileAvatar";
import { useCrossfade } from "@/src/motion";
import { color, tabGlyph } from "@/src/theme";

import { GlyphLayer, TAB_GLYPH_SETS, TabGlyphName } from "./tabGlyphShapes";

/** The set in use. The other two are kept until one is picked for good. */
const SET: keyof typeof TAB_GLYPH_SETS = "studio";

function Glyph({ layers, tones, size }: { layers: readonly GlyphLayer[]; tones: Record<GlyphLayer["tone"], string>; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {layers.map(({ d, tone, width }) =>
        width ? (
          <Path key={d} d={d} fill="none" stroke={tones[tone]} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <Path key={d} d={d} fill={tones[tone]} />
        ),
      )}
    </Svg>
  );
}

/** A tab's glyph. It crossfades from its slate tones to its lit blue ones as the tab is selected. */
export function TabGlyph({ name, focused, size }: { name: TabGlyphName; focused: boolean; size: number }) {
  const { onStyle, offStyle } = useCrossfade(focused);
  const layers = TAB_GLYPH_SETS[SET][name];
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[StyleSheet.absoluteFill, offStyle]}><Glyph layers={layers} tones={tabGlyph.off} size={size} /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, onStyle]}><Glyph layers={layers} tones={tabGlyph.on} size={size} /></Animated.View>
    </View>
  );
}

export interface TabPerson {
  name: string;
  /** Picks the tone of the monogram when there is no photo. */
  seed: string;
  uri?: string | null;
}

const RING = 2;
const GAP = 1.5;

/** The Profile tab: your own photo (or monogram) in a circle outlined in blue. */
export function TabAvatar({ person, size, testID }: { person: TabPerson; size: number; testID?: string }) {
  return (
    <View style={[styles.ring, { width: size, height: size, borderRadius: size / 2 }]} testID={testID}>
      <ProfileAvatar name={person.name} seed={person.seed} uri={person.uri} size={size - 2 * (RING + GAP)} testID={testID ? `${testID}-image` : undefined} />
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { borderWidth: RING, borderColor: color.primary, backgroundColor: color.canvas, alignItems: "center", justifyContent: "center" },
});
