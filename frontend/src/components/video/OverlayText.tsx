import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { VideoOverlay } from "@/src/contracts/m1";
import { overlayInks, radius, spacing, weight } from "@/src/theme";

/** Letters are sized by the width of the picture, so a line breaks the same way on every screen. */
export const overlayFontSize = (width: number) => Math.max(8, Math.round(width * 0.068));
/** How much of the picture's width one text may take. */
export const OVERLAY_WIDTH = 0.8;

/** One text the way it is drawn on the video. Its place is the parent's job. */
export function OverlayText({ overlay, width }: { overlay: VideoOverlay; width: number }) {
  const { ink, on } = overlayInks[overlay.ink];
  const fontSize = overlayFontSize(width);
  return (
    <View style={[styles.box, { maxWidth: width * OVERLAY_WIDTH }, overlay.filled && { backgroundColor: ink }]}>
      <Text
        // The picture sets the size, like the letters in the video itself.
        allowFontScaling={false}
        style={[styles.text, { fontSize, lineHeight: Math.round(fontSize * 1.25), color: overlay.filled ? on : ink }, !overlay.filled && styles.shadow]}
      >
        {overlay.text}
      </Text>
    </View>
  );
}

/** Every text on a posted video. Read out as part of the post, never touched. */
export function VideoOverlays({ overlays, testID }: { overlays: VideoOverlay[]; testID?: string }) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.layer]}
      onLayout={({ nativeEvent: { layout } }) => setBox({ width: layout.width, height: layout.height })}
      testID={testID}
    >
      {overlays.map((overlay, index) => (
        <View key={index} style={[styles.place, { left: (overlay.x - 0.5) * box.width, top: (overlay.y - 0.5) * box.height, width: box.width, height: box.height, opacity: box.width ? 1 : 0 }]}>
          <OverlayText overlay={overlay} width={box.width} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { overflow: "hidden", pointerEvents: "none" },
  place: { position: "absolute", alignItems: "center", justifyContent: "center" },
  box: { borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  text: { ...weight.semibold, textAlign: "center" },
  shadow: { textShadowColor: "rgba(0, 0, 0, 0.55)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
});
