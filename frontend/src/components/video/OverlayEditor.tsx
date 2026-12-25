import React, { useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import { OVERLAY_WIDTH, OverlayText } from "@/src/components/video/OverlayText";
import type { VideoOverlay } from "@/src/contracts/m1";
import { color, radius } from "@/src/theme";
import { placeOverlay } from "@/src/video/edit";

interface OverlayEditorProps {
  overlays: VideoOverlay[];
  size: { width: number; height: number };
  selected: number | null;
  onSelect: (index: number) => void;
  onMove: (index: number, x: number, y: number) => void;
}

const STEP = 0.05;
const MOVES: Record<string, [number, number]> = { "Move up": [0, -STEP], "Move down": [0, STEP], "Move left": [-STEP, 0], "Move right": [STEP, 0] };

/** The texts on the video while editing: tap one to change it, drag it to its place. */
export function OverlayEditor({ overlays, size, ...rest }: OverlayEditorProps) {
  if (size.width === 0) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.layer]}>
      {overlays.map((overlay, index) => <Movable key={index} overlay={overlay} index={index} size={size} {...rest} />)}
    </View>
  );
}

function Movable({ overlay, index, size, selected, onSelect, onMove }: Omit<OverlayEditorProps, "overlays"> & { overlay: VideoOverlay; index: number }) {
  const [width, setWidth] = useState(0);
  const share = width / size.width;
  const latest = useRef({ overlay, size, onSelect, onMove, index, share });
  latest.current = { overlay, size, onSelect, onMove, index, share };
  // Not a plain variable: gesture callbacks are compiled apart and each would keep its own copy.
  const from = useRef(overlay);
  const gesture = useMemo(() => {
    const drag = Gesture.Pan()
      .runOnJS(true)
      .minDistance(4)
      .onBegin(() => { from.current = latest.current.overlay; })
      .onUpdate((event) => {
        const now = latest.current;
        const next = placeOverlay(from.current.x + event.translationX / now.size.width, from.current.y + event.translationY / now.size.height, now.share);
        now.onMove(now.index, next.x, next.y);
      });
    const tap = Gesture.Tap().runOnJS(true).onEnd((_event, success) => { if (success) latest.current.onSelect(latest.current.index); });
    return Gesture.Race(drag, tap);
  }, []);
  return (
    <View style={[styles.place, { left: overlay.x * size.width - (size.width * OVERLAY_WIDTH) / 2, top: overlay.y * size.height - PLACE_HEIGHT / 2, width: size.width * OVERLAY_WIDTH }]}>
      <GestureDetector gesture={gesture}>
        <View
          style={[styles.box, selected === index && styles.selected]}
          collapsable={false}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          accessible
          accessibilityRole="button"
          accessibilityLabel={`Text: ${overlay.text}`}
          accessibilityHint="Tap to change it, drag to move it"
          accessibilityActions={[{ name: "activate" }, ...Object.keys(MOVES).map((label) => ({ name: label, label }))]}
          onAccessibilityAction={({ nativeEvent }) => {
            const by = MOVES[nativeEvent.actionName];
            if (!by) return onSelect(index);
            const next = placeOverlay(overlay.x + by[0], overlay.y + by[1], share);
            return onMove(index, next.x, next.y);
          }}
          testID={`video-overlay-${index}`}
        >
          <OverlayText overlay={overlay} width={size.width} />
        </View>
      </GestureDetector>
    </View>
  );
}

const PLACE_HEIGHT = 200;

const styles = StyleSheet.create({
  layer: { pointerEvents: "box-none", overflow: "hidden" },
  place: { position: "absolute", height: PLACE_HEIGHT, alignItems: "center", justifyContent: "center", pointerEvents: "box-none" },
  box: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: color.transparent, borderRadius: radius.md },
  selected: { borderColor: color.artText },
});
