// Post to Shop: the producer picks where the Shop preview starts and how long it lasts. A waveform-like
// strip of the whole track (generated bars, flat colours) carries a draggable window that rubber bands
// past the ends; the play button auditions exactly that window.
import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { LayoutChangeEvent, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";

import { haptic, PressableScale } from "@/src/components/shop/common";
import { Clip, stopPreview, toggleClip, useClip, useClipProgress, useShopAudio } from "@/src/components/shop/preview";
import { AppText, Segmented } from "@/src/components/ui";
import { clampPreviewWindow, formatClock, PREVIEW_LENGTHS, previewWindowLabel } from "@/src/data/shopPricing";
import type { MediaAsset } from "@/src/media/catalog";
import { duration, easing, rubberClamp, spring, useCrossfade } from "@/src/motion";
import { color, radius, spacing } from "@/src/theme";

const BARS = 56;
const STRIP = 72;

/** Deterministic bar heights (0.18..1) for a track: a seeded walk shaped by a soft intro and outro. */
export function waveformBars(seed: string, count: number = BARS): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  let level = 0.6;
  return Array.from({ length: count }, (_, i) => {
    level = Math.min(1, Math.max(0.25, level + (rand() - 0.5) * 0.45));
    const t = i / (count - 1);
    const envelope = Math.min(1, t * 6, (1 - t) * 8, 1) * (0.75 + 0.25 * Math.sin(t * Math.PI));
    const beat = i % 4 === 0 ? 1 : 0.82;
    return Math.max(0.18, Math.min(1, level * envelope * beat + rand() * 0.12));
  });
}

export interface PreviewWindowEditorProps {
  audio: MediaAsset;
  startSec: number;
  lengthSec: number;
  onChange: (next: { startSec: number; lengthSec: number }) => void;
  testID?: string;
}

export function PreviewWindowEditor({ audio, startSec, lengthSec, onChange, testID = "preview-window" }: PreviewWindowEditorProps) {
  const reduce = useReducedMotion();
  const total = audio.durationSec;
  const win = clampPreviewWindow(startSec, lengthSec, total);
  const [live, setLive] = useState<number | null>(null);
  const shownStart = live ?? win.startSec;

  const clip: Clip = useMemo(
    () => ({ key: `editor:${audio.id}`, audio, start: win.startSec, end: win.startSec + win.lengthSec, mode: "window" }),
    [audio, win.lengthSec, win.startSec],
  );
  const { active, playing } = useClip(clip.key);
  const fade = useCrossfade(playing);
  const progress = useClipProgress(clip.key);
  const s = useShopAudio();

  // A different window is a different audition: stop the old one when the window moves.
  useEffect(() => {
    if (s.clip?.key === clip.key && (s.clip.start !== clip.start || s.clip.end !== clip.end)) stopPreview();
  }, [clip, s.clip]);

  const bars = useMemo(() => waveformBars(audio.id), [audio.id]);
  const lengths = PREVIEW_LENGTHS.filter((l) => l <= Math.ceil(total));
  // The beat editor starts on the whole of a track that falls between presets: keep that choice listed.
  const [custom] = useState(() => (PREVIEW_LENGTHS.some((l) => l === win.lengthSec) ? null : win.lengthSec));
  const options = [...(lengths.length ? lengths : [PREVIEW_LENGTHS[0]]), ...(custom ? [custom] : [])].sort((a, b) => a - b).map((l) => ({ value: String(l), label: `${l}s`, testID: `${testID}-len-${l}` }));

  const width = useSharedValue(0);
  const [w, setW] = useState(0);
  const x = useSharedValue(0);
  const startX = useSharedValue(0);
  const held = useSharedValue(0);
  const span = w > 0 ? (win.lengthSec / total) * w : 0;

  useEffect(() => {
    if (!w) return;
    x.value = reduce ? (win.startSec / total) * w : withTiming((win.startSec / total) * w, { duration: duration.fast, easing: easing.move });
  }, [reduce, total, w, win.startSec, x]);

  const commit = useCallback((sec: number) => {
    setLive(null);
    const next = clampPreviewWindow(Math.round(sec), win.lengthSec, total);
    onChange(next);
  }, [onChange, total, win.lengthSec]);
  const begin = useCallback(() => {
    if (active) stopPreview();
  }, [active]);

  const gesture = useMemo(() => {
    const maxX = () => {
      "worklet";
      return Math.max(0, width.value - (width.value * win.lengthSec) / total);
    };
    const toSec = (px: number) => {
      "worklet";
      return (Math.min(Math.max(px, 0), maxX()) / Math.max(1, width.value)) * total;
    };
    const pan = Gesture.Pan()
      .activeOffsetX([-4, 4])
      .failOffsetY([-14, 14])
      .onStart(() => {
        startX.value = x.value;
        held.value = withTiming(1, { duration: reduce ? 0 : duration.instant, easing: easing.enter });
        runOnJS(begin)();
      })
      .onUpdate((e) => {
        x.value = rubberClamp(startX.value + e.translationX, 0, maxX(), 48);
        runOnJS(setLive)(Math.round(toSec(x.value)));
      })
      .onEnd(() => {
        const sec = Math.round(toSec(x.value));
        const settled = (sec / total) * width.value;
        x.value = reduce ? settled : withSpring(Math.min(settled, maxX()), spring.ui);
        runOnJS(commit)(sec);
      })
      .onFinalize(() => {
        held.value = withTiming(0, { duration: reduce ? 0 : duration.fast, easing: easing.exit });
      });
    const tap = Gesture.Tap()
      .maxDistance(8)
      .onEnd((e, ok) => {
        if (!ok) return;
        // Centre the window on the tap.
        const sec = toSec(e.x - (width.value * win.lengthSec) / total / 2);
        runOnJS(begin)();
        runOnJS(commit)(sec);
      });
    return Gesture.Race(pan, tap);
  }, [begin, commit, held, reduce, startX, total, width, win.lengthSec, x]);

  const frame = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { scaleY: 1 + 0.04 * held.value }] }));
  const inner = useAnimatedStyle(() => ({ transform: [{ translateX: -x.value }] }));
  const head = useAnimatedStyle(() => ({ opacity: active ? 1 : 0, transform: [{ translateX: progress.value * span }] }));

  const nudge = (dir: 1 | -1) => commit(win.startSec + dir * 5);

  return (
    <View style={styles.root} testID={testID}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <AppText variant="bodyStrong">Preview clip</AppText>
          <AppText variant="meta" tone="secondary" testID={`${testID}-label`}>{previewWindowLabel(shownStart, win.lengthSec)}</AppText>
        </View>
        <PressableScale
          onPress={() => { haptic(); toggleClip(clip); }}
          accessibilityRole="button"
          accessibilityLabel={playing ? "Pause preview clip" : `Play preview clip, ${previewWindowLabel(win.startSec, win.lengthSec)}`}
          accessibilityState={{ selected: playing }}
          style={styles.play}
          testID={`${testID}-play`}
        >
          <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.offStyle]}>
            <Ionicons name="play" size={22} color={color.onPrimary} style={styles.nudge} />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.onStyle]}>
            <Ionicons name="pause" size={22} color={color.onPrimary} />
          </Animated.View>
        </PressableScale>
      </View>

      <GestureDetector gesture={gesture}>
        <View
          style={styles.strip}
          onLayout={(e: LayoutChangeEvent) => { width.value = e.nativeEvent.layout.width; setW(e.nativeEvent.layout.width); }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Preview start"
          accessibilityHint="Drag the window along the track. Swipe up or down to move it by 5 seconds."
          accessibilityValue={{ text: previewWindowLabel(win.startSec, win.lengthSec) }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === "increment" ? 1 : -1)}
          testID={`${testID}-strip`}
        >
          <Bars heights={bars} tint={color.divider} />
          {w > 0 ? (
            <Animated.View style={[styles.window, { width: span }, frame]} pointerEvents="none">
              <Animated.View style={[styles.windowBars, { width: w }, inner]}>
                <Bars heights={bars} tint={color.primary} />
              </Animated.View>
              <Animated.View style={[styles.playhead, head]} />
              <View style={[styles.grip, styles.gripLeft]} />
              <View style={[styles.grip, styles.gripRight]} />
            </Animated.View>
          ) : null}
        </View>
      </GestureDetector>
      <View style={styles.times}>
        <AppText variant="meta" tone="muted">0:00</AppText>
        <AppText variant="meta" tone="muted">{formatClock(total)}</AppText>
      </View>

      <Segmented
        label="Preview length"
        value={String(win.lengthSec) as string}
        onChange={(v) => { haptic(); onChange(clampPreviewWindow(win.startSec, Number(v), total)); }}
        options={options}
        testID={`${testID}-length`}
      />
    </View>
  );
}

function Bars({ heights, tint }: { heights: number[]; tint: string }) {
  return (
    <View style={styles.bars} pointerEvents="none">
      {heights.map((h, i) => <View key={i} style={[styles.bar, { height: `${Math.round(h * 100)}%`, backgroundColor: tint }]} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  flex: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: color.primary, alignItems: "center", justifyContent: "center" },
  nudge: { marginLeft: 2 },
  strip: { height: STRIP, justifyContent: "center", borderRadius: radius.md, backgroundColor: color.panel, overflow: "hidden" },
  bars: { ...StyleSheet.absoluteFillObject, flexDirection: "row", alignItems: "center", gap: 2, paddingVertical: spacing.sm },
  bar: { flex: 1, borderRadius: 1 },
  window: { position: "absolute", top: 0, bottom: 0, left: 0, overflow: "hidden", borderRadius: radius.md, borderWidth: 2, borderColor: color.text, backgroundColor: color.selected },
  windowBars: { position: "absolute", top: -2, bottom: -2, left: -2 },
  playhead: { position: "absolute", top: 0, bottom: 0, left: 0, width: 2, backgroundColor: color.text },
  grip: { position: "absolute", top: STRIP / 2 - 12, width: 4, height: 20, borderRadius: 2, backgroundColor: color.text },
  gripLeft: { left: 2 },
  gripRight: { right: 2 },
  times: { flexDirection: "row", justifyContent: "space-between" },
});
