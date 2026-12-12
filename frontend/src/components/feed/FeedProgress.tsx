import React, { useEffect, useMemo, useRef, useState } from "react";
import { LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { cancelAnimation, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import type { PlaybackClock } from "@/src/feed/clock";
import { formatDuration } from "@/src/feed/format";
import { isBackwardJump, progressRatio, ratioFromX, seekTarget } from "@/src/feed/scrub";
import { duration as motionDuration, easing, scale } from "@/src/motion";
import { color, feedLayout, textStyles } from "@/src/theme";

interface FeedProgressProps {
  postId: string;
  title: string;
  /** The post's player. Null until the media layer has created it. */
  clock: PlaybackClock | null;
  /** Fallback length (catalog or post duration) until the player reports its own. */
  durationSec: number;
  bottom: number;
  reduceMotion: boolean;
  /** Freezes vertical paging while the knob is dragged. */
  onGestureLock: (locked: boolean) => void;
}

const TOUCH = 28;
const KNOB = 10;
/** Matches the players' update interval, so the line glides between reports. */
const TICK_MS = 250;

/**
 * The post's playback line with a scrub knob, driven by the real player through `clock`. Between
 * player reports the line tweens linearly. Holding the knob pauses the player and freezes updates:
 * the line follows the finger locally with no tween and no seeking, the knob grows and stretches
 * 12% along its travel and the time shows above it. Release seeks once to the exact time (clamped
 * to [0, duration - 0.1]) and resumes if the post was playing. Screen readers get an adjustable
 * control that steps five seconds.
 */
export function FeedProgress({ postId, title, clock, durationSec, bottom, reduceMotion, onGestureLock }: FeedProgressProps) {
  const p = useSharedValue(0);
  const drag = useSharedValue(0);
  const held = useSharedValue(0);
  const dragging = useSharedValue(0);
  const width = useSharedValue(0);
  const [trackWidth, setTrackWidth] = useState(0);
  const [scrubSec, setScrubSec] = useState<number | null>(null);
  const [a11ySec, setA11ySec] = useState(0);
  const [durationLabel, setDurationLabel] = useState(Math.round(Math.max(durationSec, 1)));
  const holding = useRef(false);
  const total = () => Math.max(clock?.getDuration() ?? durationSec, 1);
  const latest = useRef({ clock, onGestureLock, total, reduceMotion });
  latest.current = { clock, onGestureLock, total, reduceMotion };

  // Follow the player. Updates are ignored while the knob is held (the finger owns the line).
  useEffect(() => {
    if (!clock) return undefined;
    let last = clock.getTime();
    p.value = progressRatio(last, total());
    return clock.subscribe((sec) => {
      if (holding.current) return;
      const next = progressRatio(sec, latest.current.total());
      if (isBackwardJump(last, sec) || latest.current.reduceMotion) {
        cancelAnimation(p);
        p.value = next;
      } else {
        p.value = withTiming(next, { duration: TICK_MS, easing: easing.linear });
      }
      last = sec;
      setA11ySec((current) => (Math.round(sec) === current ? current : Math.round(sec)));
      const length = Math.round(latest.current.total());
      setDurationLabel((current) => (current === length ? current : length));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock, p]);
  useEffect(() => () => cancelAnimation(p), [p]);

  const beginJS = () => {
    holding.current = true;
    latest.current.clock?.hold();
    latest.current.onGestureLock(true);
  };
  const showJS = (sec: number) => setScrubSec(sec);
  const endJS = (ratio: number) => {
    const target = seekTarget(ratio, latest.current.total());
    holding.current = false;
    setScrubSec(null);
    setA11ySec(Math.round(target));
    latest.current.clock?.seek(target);
    latest.current.onGestureLock(false);
  };

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-4, 4])
        .failOffsetY([-14, 14])
        .hitSlop({ top: 10, bottom: 6 })
        .onBegin((event) => {
          // Freeze the line where the finger is: no tween, no seek until release.
          cancelAnimation(p);
          dragging.value = withTiming(1, { duration: motionDuration.fast, easing: easing.enter });
          drag.value = ratioFromX(event.x, width.value);
          held.value = 1;
          runOnJS(beginJS)();
        })
        .onUpdate((event) => {
          // Absolute position in the track: translation can start at activation, not at the touch.
          drag.value = ratioFromX(event.x, width.value);
        })
        .onFinalize(() => {
          dragging.value = withTiming(0, { duration: Math.round(motionDuration.fast * 0.8), easing: easing.exit });
          p.value = drag.value;
          held.value = 0;
          runOnJS(endJS)(drag.value);
        })
        .withTestId(`feed-scrub-${postId}`),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [postId],
  );

  const shown = () => {
    "worklet";
    return held.value ? drag.value : p.value;
  };
  // The time label above the knob follows the drag, once per whole second.
  const totalShared = useSharedValue(durationLabel);
  useEffect(() => { totalShared.value = durationLabel; }, [durationLabel, totalShared]);
  useAnimatedReaction(
    () => (held.value ? Math.round(drag.value * totalShared.value) : -1),
    (sec, previous) => {
      if (sec >= 0 && sec !== previous) runOnJS(showJS)(sec);
    },
  );

  const fill = useAnimatedStyle(() => ({ width: shown() * width.value }));
  const line = useAnimatedStyle(() => ({ height: feedLayout.progressHeight + dragging.value * 2 }));
  const knob = useAnimatedStyle(() => {
    const grow = 1 + dragging.value * 0.6;
    return {
      opacity: 0.85 + dragging.value * 0.15,
      transform: [
        { translateX: shown() * width.value - KNOB / 2 },
        // Stretch 12% along the travel axis while dragging (squash and stretch).
        { scaleX: grow * (reduceMotion ? 1 : 1 + (scale.knobStretch - 1) * dragging.value) },
        { scaleY: grow },
      ],
    };
  });

  const onLayout = (event: LayoutChangeEvent) => {
    width.value = event.nativeEvent.layout.width;
    setTrackWidth(event.nativeEvent.layout.width);
  };

  const step = (delta: number) => {
    const length = total();
    const target = seekTarget(progressRatio((clock?.getTime() ?? a11ySec) + delta, length), length);
    setA11ySec(Math.round(target));
    p.value = progressRatio(target, length);
    clock?.seek(target);
  };
  const totalSec = durationLabel;

  return (
    <View style={[styles.wrap, { bottom }]} testID={`feed-progress-${postId}`}>
      {scrubSec !== null ? (
        <View style={[styles.time, { pointerEvents: "none" }]}>
          <Text style={styles.timeText}>
            <Text style={styles.timeStrong}>{formatDuration(scrubSec)}</Text> / {formatDuration(totalSec)}
          </Text>
        </View>
      ) : null}
      <GestureDetector gesture={pan} touchAction="none">
        <View
          style={styles.touch}
          onLayout={onLayout}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Position in ${title}`}
          accessibilityValue={{ min: 0, max: totalSec, now: a11ySec, text: `${formatDuration(a11ySec)} of ${formatDuration(totalSec)}` }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) => step(event.nativeEvent.actionName === "increment" ? 5 : -5)}
        >
          <Animated.View style={[styles.track, line]}>
            <Animated.View style={[styles.fill, fill]} />
          </Animated.View>
          {trackWidth > 0 ? <Animated.View style={[styles.knob, knob]} /> : null}
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, zIndex: 5 },
  touch: { height: TOUCH, justifyContent: "flex-end", paddingBottom: 0 },
  track: { width: "100%", backgroundColor: "rgba(255,255,255,0.22)", overflow: "hidden" },
  fill: { height: "100%", backgroundColor: color.artText },
  knob: {
    position: "absolute",
    left: 0,
    bottom: -(KNOB - feedLayout.progressHeight) / 2,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: color.artText,
  },
  // Above the post's copy (creator, product, caption), so the time never sits on the text.
  time: { position: "absolute", bottom: TOUCH + 156, left: 0, right: 0, alignItems: "center" },
  timeText: { ...textStyles.heading, color: color.artTextSecondary, textShadowColor: "rgba(0,0,0,0.6)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  timeStrong: { color: color.artText },
});
