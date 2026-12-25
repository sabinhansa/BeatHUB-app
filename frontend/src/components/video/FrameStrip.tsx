import React, { useMemo, useRef, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import type { VideoEdit } from "@/src/contracts/m1";
import { clock } from "@/src/hooks/useSimulatedPlayback";
import { color, layout, radius } from "@/src/theme";
import { MAX_CLIP_SECONDS, MIN_CLIP_SECONDS } from "@/src/video/edit";

const HEIGHT = 56;
const HANDLE = 14;
/** How far a finger may miss a handle on either side. */
const REACH = (layout.minTouch - HANDLE) / 2;
/** How many stills fill the strip. */
export const FRAME_COUNT = 9;

/** When each still of the strip is taken: the middle of its share of the video. */
export const frameTimes = (durationSec: number): number[] => Array.from({ length: FRAME_COUNT }, (_, index) => ((index + 0.5) / FRAME_COUNT) * durationSec);

function Frames({ frames }: { frames: string[] }) {
  return (
    <View style={styles.frames} accessible={false} importantForAccessibility="no-hide-descendants">
      {Array.from({ length: FRAME_COUNT }, (_, index) => (
        <View key={index} style={styles.frame}>{frames[index] ? <Image source={{ uri: frames[index] }} style={styles.still} resizeMode="cover" /> : null}</View>
      ))}
    </View>
  );
}

type Part = "start" | "end" | "all";

/** The whole video as a strip with the kept part framed. Drag either end, or the middle to move it. */
export function TrimBar({ frames, durationSec, edit, onChange }: { frames: string[]; durationSec: number; edit: VideoEdit; onChange: (startSec: number, lengthSec: number) => void }) {
  const [width, setWidth] = useState(0);
  const latest = useRef({ width, durationSec, edit, onChange });
  latest.current = { width, durationSec, edit, onChange };

  const drag = (part: Part, from: VideoEdit, bySec: number) => {
    const { durationSec: whole, onChange: change } = latest.current;
    const end = from.startSec + from.lengthSec;
    const shortest = Math.min(MIN_CLIP_SECONDS, whole);
    if (part === "all") return change(Math.min(Math.max(0, from.startSec + bySec), whole - from.lengthSec), from.lengthSec);
    if (part === "start") {
      const start = Math.min(Math.max(0, end - MAX_CLIP_SECONDS, from.startSec + bySec), end - shortest);
      return change(start, end - start);
    }
    const next = Math.max(Math.min(whole, from.startSec + MAX_CLIP_SECONDS, end + bySec), from.startSec + shortest);
    return change(from.startSec, next - from.startSec);
  };
  const dragRef = useRef(drag);
  dragRef.current = drag;

  // Not a plain variable: gesture callbacks are compiled apart and each would keep its own copy.
  const from = useRef(edit);
  const gestures = useMemo(() => {
    const make = (part: Part) => Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .onBegin(() => { from.current = latest.current.edit; })
        .onUpdate((event) => {
          const now = latest.current;
          if (now.width > 0) dragRef.current(part, from.current, (event.translationX / now.width) * now.durationSec);
        });
    return { start: make("start"), end: make("end"), all: make("all") };
  }, []);

  const left = (edit.startSec / durationSec) * width;
  const kept = (edit.lengthSec / durationSec) * width;
  const handle = (part: "start" | "end", label: string, at: number, offset: number) => (
    <GestureDetector gesture={gestures[part]}>
      <View
        style={[styles.handleTarget, { left: offset }]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: clock(at) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={({ nativeEvent }) => drag(part, edit, nativeEvent.actionName === "increment" ? 0.5 : -0.5)}
        testID={`video-trim-${part}`}
      >
        <View style={[styles.handle, part === "start" ? styles.handleStart : styles.handleEnd]}><View style={styles.grip} /></View>
      </View>
    </GestureDetector>
  );
  return (
    <View style={styles.trim}>
      <View style={styles.strip} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)} testID="video-trim">
        <Frames frames={frames} />
        <View style={[styles.cut, { left: 0, width: left }]} />
        <View style={[styles.cut, { left: left + kept, right: 0 }]} />
        <GestureDetector gesture={gestures.all}>
          <View style={[styles.kept, { left, width: kept }]} />
        </GestureDetector>
      </View>
      {handle("start", "Start of the video", edit.startSec, left - REACH)}
      {handle("end", "End of the video", edit.startSec + edit.lengthSec, left + kept + HANDLE - REACH)}
    </View>
  );
}

/** Picks one moment of the kept part. */
export function CoverBar({ frames, durationSec, edit, onChange }: { frames: string[]; durationSec: number; edit: VideoEdit; onChange: (coverSec: number) => void }) {
  const [width, setWidth] = useState(0);
  const latest = useRef({ width, durationSec, edit, onChange });
  latest.current = { width, durationSec, edit, onChange };
  const inside = (sec: number) => Math.min(Math.max(sec, edit.startSec), edit.startSec + edit.lengthSec);
  const gesture = useMemo(() => {
    const move = (x: number) => {
      const now = latest.current;
      if (now.width <= 0) return;
      now.onChange(Math.min(Math.max((x / now.width) * now.durationSec, now.edit.startSec), now.edit.startSec + now.edit.lengthSec));
    };
    return Gesture.Pan().minDistance(0).runOnJS(true).onBegin((event) => move(event.x)).onUpdate((event) => move(event.x));
  }, []);
  const left = (edit.startSec / durationSec) * width;
  const kept = (edit.lengthSec / durationSec) * width;
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={styles.strip}
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Cover"
        accessibilityValue={{ text: clock(edit.coverSec) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={({ nativeEvent }) => onChange(inside(edit.coverSec + (nativeEvent.actionName === "increment" ? 0.5 : -0.5)))}
        testID="video-cover-bar"
      >
        <Frames frames={frames} />
        <View style={[styles.cut, { left: 0, width: left }]} />
        <View style={[styles.cut, { left: left + kept, right: 0 }]} />
        <View style={[styles.mark, { left: Math.max(0, Math.min(width - MARK, (edit.coverSec / durationSec) * width - MARK / 2)) }]} />
      </View>
    </GestureDetector>
  );
}

const MARK = 32;

const styles = StyleSheet.create({
  trim: { alignSelf: "stretch", paddingHorizontal: HANDLE },
  strip: { alignSelf: "stretch", height: HEIGHT },
  frames: { ...StyleSheet.absoluteFillObject, flexDirection: "row", borderRadius: radius.sm, overflow: "hidden", backgroundColor: color.raised },
  frame: { flex: 1, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: color.canvas },
  still: { width: "100%", height: "100%" },
  cut: { position: "absolute", top: 0, bottom: 0, backgroundColor: color.scrim, pointerEvents: "none" },
  kept: { position: "absolute", top: 0, bottom: 0, borderTopWidth: 3, borderBottomWidth: 3, borderColor: color.primary },
  handleTarget: { position: "absolute", top: 0, width: layout.minTouch, height: HEIGHT },
  handle: { position: "absolute", top: 0, bottom: 0, left: REACH, width: HANDLE, backgroundColor: color.primary, alignItems: "center", justifyContent: "center" },
  handleStart: { borderTopLeftRadius: radius.md, borderBottomLeftRadius: radius.md },
  handleEnd: { borderTopRightRadius: radius.md, borderBottomRightRadius: radius.md },
  grip: { width: 2, height: 16, borderRadius: 1, backgroundColor: color.onPrimary },
  mark: { position: "absolute", top: -3, bottom: -3, width: MARK, borderRadius: radius.sm, borderWidth: 3, borderColor: color.text },
});
