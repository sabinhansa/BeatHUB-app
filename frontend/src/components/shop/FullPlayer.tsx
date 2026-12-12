// "Full preview": the whole track with free seeking, on the listing and license pages. The preview
// window plays from the small play buttons; this player is for listening through and jumping around.
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { LayoutChangeEvent, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { haptic, PressableScale } from "@/src/components/shop/common";
import { Clip, clipPositionNow, fullClip, pauseClip, positionOf, seekClip, toggleClip, useClip, useClipClock, useClipPosition, useShopAudio } from "@/src/components/shop/preview";
import { AppText } from "@/src/components/ui";
import { clampSeek, formatClock, previewWindowFor } from "@/src/data/shopPricing";
import { duration, easing, scale, useCrossfade } from "@/src/motion";
import { color, layout, spacing } from "@/src/theme";
import type { Listing } from "@/src/types/shop";

const KNOB = 14;
const SKIP = 10;

/** Full-track player for a listing: scrubber, elapsed and total time, -10 s, play, +10 s. */
/**
 * `onScrubbingChange` reports when the knob is held, so a parent ScrollView can stop scrolling and
 * leave the horizontal drag to the scrubber.
 */
export function FullPlayer({ listing, onScrubbingChange, testID = "full-player" }: { listing: Listing; onScrubbingChange?: (held: boolean) => void; testID?: string }) {
  const clip = useMemo(() => fullClip(listing), [listing]);
  const win = previewWindowFor(listing);
  if (!clip || !win) return null;
  return <FullPlayerInner clip={clip} windowStart={win.startSec} windowEnd={win.endSec} title={listing.title} onScrubbingChange={onScrubbingChange} testID={testID} />;
}

function FullPlayerInner({ clip, windowStart, windowEnd, title, onScrubbingChange, testID }: { clip: Clip; windowStart: number; windowEnd: number; title: string; onScrubbingChange?: (held: boolean) => void; testID: string }) {
  const { playing } = useClip(clip.key);
  const fade = useCrossfade(playing);
  const total = clip.end;
  const [dragSec, setDragSec] = useState<number | null>(null);
  const clock = useClipClock(clip.key, 0);
  const elapsed = dragSec ?? clock;

  const skip = (delta: number) => {
    haptic();
    seekClip(clip, clipPositionNow(clip.key) + delta, false);
  };

  return (
    <View style={styles.root} testID={testID}>
      <AppText variant="meta" tone="secondary">Full preview</AppText>
      <Scrubber clip={clip} windowStart={windowStart} windowEnd={windowEnd} title={title} onDrag={setDragSec} onScrubbingChange={onScrubbingChange} testID={`${testID}-scrubber`} />
      <View style={styles.times}>
        <AppText variant="meta" tone="secondary" testID={`${testID}-elapsed`}>{formatClock(elapsed)}</AppText>
        <AppText variant="meta" tone="secondary" testID={`${testID}-total`}>{formatClock(total)}</AppText>
      </View>
      <View style={styles.transport}>
        <PressableScale onPress={() => skip(-SKIP)} accessibilityRole="button" accessibilityLabel="Back 10 seconds" style={styles.skip} testID={`${testID}-back`}>
          <MaterialCommunityIcons name="rewind-10" size={26} color={color.text} />
        </PressableScale>
        <PressableScale
          onPress={() => { haptic(); toggleClip(clip); }}
          accessibilityRole="button"
          accessibilityLabel={playing ? `Pause full preview of ${title}` : `Play full preview of ${title}`}
          accessibilityState={{ selected: playing }}
          style={styles.play}
          testID={`${testID}-play`}
        >
          <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.offStyle]}>
            <Ionicons name="play" size={26} color={color.onPrimary} style={styles.nudge} />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.onStyle]}>
            <Ionicons name="pause" size={26} color={color.onPrimary} />
          </Animated.View>
        </PressableScale>
        <PressableScale onPress={() => skip(SKIP)} accessibilityRole="button" accessibilityLabel="Forward 10 seconds" style={styles.skip} testID={`${testID}-forward`}>
          <MaterialCommunityIcons name="fast-forward-10" size={26} color={color.text} />
        </PressableScale>
      </View>
    </View>
  );
}

/**
 * Seek track. Tap anywhere to jump. Drag to scrub: while held the knob follows the finger with no
 * tween and no seeks (the audio pauses), the time label shows the drag position, and one seek lands
 * on release (clamped to [0, duration - 0.1]) before playback resumes if it was playing. The knob
 * stretches 12% along the track while held. The producer's preview window is a faint band.
 */
export function Scrubber({ clip, windowStart, windowEnd, title, onDrag, onScrubbingChange, testID }: { clip: Clip; windowStart?: number; windowEnd?: number; title: string; onDrag?: (sec: number | null) => void; onScrubbingChange?: (held: boolean) => void; testID?: string }) {
  const reduce = useReducedMotion();
  const s = useShopAudio();
  const total = Math.max(0.1, clip.end);
  const position = useClipPosition(clip.key, 0);
  const width = useSharedValue(0);
  const [w, setW] = useState(0);
  const dragging = useSharedValue(0);
  const dragX = useSharedValue(0);
  const wasPlaying = useRef(false);

  const begin = useCallback(() => {
    wasPlaying.current = pauseClip(clip.key);
    onScrubbingChange?.(true);
  }, [clip.key, onScrubbingChange]);
  const unlock = useCallback(() => onScrubbingChange?.(false), [onScrubbingChange]);
  const drag = useCallback((sec: number) => onDrag?.(sec), [onDrag]);
  const release = useCallback((sec: number) => {
    seekClip(clip, sec, wasPlaying.current);
    wasPlaying.current = false;
    onDrag?.(null);
  }, [clip, onDrag]);
  const tapTo = useCallback((sec: number) => {
    haptic();
    seekClip(clip, sec, false);
  }, [clip]);

  const gesture = useMemo(() => {
    const toSec = (x: number) => {
      "worklet";
      const raw = (Math.min(Math.max(x, 0), width.value) / Math.max(1, width.value)) * total;
      return Math.max(0, Math.min(raw, total - 0.1));
    };
    const pan = Gesture.Pan()
      .withTestId(`${testID ?? "scrubber"}-pan`)
      .activeOffsetX([-3, 3])
      .failOffsetY([-14, 14])
      .onStart((e) => {
        dragX.value = Math.min(Math.max(e.x, 0), width.value);
        dragging.value = withTiming(1, { duration: reduce ? 0 : duration.instant, easing: easing.enter });
        runOnJS(begin)();
        runOnJS(drag)(toSec(e.x));
      })
      .onUpdate((e) => {
        dragX.value = Math.min(Math.max(e.x, 0), width.value);
        runOnJS(drag)(toSec(e.x));
      })
      .onEnd((e) => {
        const sec = toSec(e.x);
        position.value = sec;
        runOnJS(release)(sec);
      })
      .onFinalize(() => {
        dragging.value = withTiming(0, { duration: reduce ? 0 : duration.fast, easing: easing.exit });
        runOnJS(unlock)();
      });
    const tap = Gesture.Tap()
      .maxDistance(8)
      .onEnd((e, ok) => {
        if (!ok) return;
        const sec = toSec(e.x);
        position.value = sec;
        runOnJS(tapTo)(sec);
      });
    return Gesture.Race(pan, tap);
  }, [begin, drag, dragX, dragging, position, reduce, release, tapTo, testID, total, unlock, width]);

  const headX = useAnimatedStyle(() => {
    const held = dragging.value > 0.001;
    const x = held ? dragX.value : (Math.min(Math.max(position.value, 0), total) / total) * width.value;
    return { width: x };
  });
  const knob = useAnimatedStyle(() => {
    const held = dragging.value > 0.001;
    const x = held ? dragX.value : (Math.min(Math.max(position.value, 0), total) / total) * width.value;
    return { transform: [{ translateX: x - KNOB / 2 }, { scaleX: 1 + (scale.knobStretch - 1) * dragging.value }] };
  });

  const band = windowStart !== undefined && windowEnd !== undefined && w > 0
    ? { left: (windowStart / total) * w, width: ((windowEnd - windowStart) / total) * w }
    : null;
  const now = s.clip?.key === clip.key ? positionOf(s) : 0;

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={styles.track}
        onLayout={(e: LayoutChangeEvent) => { width.value = e.nativeEvent.layout.width; setW(e.nativeEvent.layout.width); }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Seek ${title}`}
        accessibilityValue={{ text: `${formatClock(now)} of ${formatClock(total)}` }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => seekClip(clip, clampSeek(now + (e.nativeEvent.actionName === "increment" ? SKIP : -SKIP), total), false)}
        testID={testID}
      >
        <View style={styles.rail} />
        {band ? <View style={[styles.band, band]} /> : null}
        <Animated.View style={[styles.fill, headX]} />
        <Animated.View style={[styles.knob, knob]} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  center: { alignItems: "center", justifyContent: "center" },
  nudge: { marginLeft: 3 },
  track: { height: layout.minTouch, justifyContent: "center" },
  rail: { height: 4, borderRadius: 2, backgroundColor: color.divider },
  band: { position: "absolute", height: 4, borderRadius: 2, backgroundColor: color.outline, opacity: 0.55 },
  fill: { position: "absolute", left: 0, height: 4, borderRadius: 2, backgroundColor: color.primary },
  knob: { position: "absolute", left: 0, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: color.text },
  times: { flexDirection: "row", justifyContent: "space-between", marginTop: -spacing.sm },
  transport: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xl, marginTop: spacing.xs },
  skip: { width: layout.minTouch, height: layout.minTouch, alignItems: "center", justifyContent: "center", borderRadius: layout.minTouch / 2 },
  play: { width: 56, height: 56, borderRadius: 28, backgroundColor: color.primary, alignItems: "center", justifyContent: "center" },
});
