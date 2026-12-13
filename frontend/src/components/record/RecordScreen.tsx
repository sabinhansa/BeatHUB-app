import React, { useEffect, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DetailState } from "@/src/components/beat/StatePanels";
import { FeedArtwork } from "@/src/components/feed/FeedArtwork";
import { RecordButton } from "@/src/components/record/RecordButton";
import { AppText, Button, ClampedTitle, GlideFill, Header } from "@/src/components/ui";
import { useReduceMotion } from "@/src/hooks/useAccessibilitySettings";
import { useBeatInfo } from "@/src/hooks/useBeatInfo";
import { clock } from "@/src/hooks/useSimulatedPlayback";
import { duration, easing, usePulse } from "@/src/motion";
import { useData } from "@/src/store/DataContext";
import { color, layout, numericStyle, radius, spacing } from "@/src/theme";

export interface RecordScreenProps {
  id: string;
  onBack: () => void;
  /** The take was kept as a draft: open it. */
  onKept: (demoId: string) => void;
}

type Stage = "idle" | "recording" | "review";
type Saving = "no" | "saving" | "failed" | "saved";

/** A take is capped like a demo (M1 contract: 60 seconds). */
export const MAX_TAKE_SECONDS = 60;
const BARS = 28;
const METER_HEIGHT = 96;
const METER_TICK_MS = 140;

/** Placeholder level meter: a deterministic wave, still when Reduce Motion is on or not recording. */
function levelFor(index: number, tick: number): number {
  return 0.2 + 0.8 * Math.abs(Math.sin(index * 0.9 + tick * 0.7) * Math.cos(index * 0.35 + tick * 0.3));
}

/**
 * One meter bar. The level changes on a ~7 Hz tick; the height tweens across each tick so the meter
 * moves on every display frame instead of stepping (motion stays at 24 fps or more).
 */
function MeterBar({ height, tint, glide }: { height: number; tint: string; glide: boolean }) {
  const h = useSharedValue(height);
  useEffect(() => {
    h.value = glide ? withTiming(height, { duration: METER_TICK_MS, easing: easing.move }) : height;
  }, [glide, h, height]);
  const style = useAnimatedStyle(() => ({ height: h.value }));
  return <Animated.View style={[styles.bar, { backgroundColor: tint }, style]} />;
}

/**
 * Record on this beat (issue 34): one action at each stage over the beat's context. Idle starts a
 * take, recording stops it (with a simple level meter placeholder), review keeps it as a draft or
 * retakes. The app has no microphone or audio module yet, so the take is simulated.
 */
export function RecordScreen({ id, onBack, onKept }: RecordScreenProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { load, retry } = useBeatInfo(id);
  const { saveDemo, track } = useData();
  const [stage, setStage] = useState<Stage>("idle");
  const [seconds, setSeconds] = useState(0);
  const [tick, setTick] = useState(0);
  const [saving, setSaving] = useState<Saving>("no");
  const latest = useRef(seconds);
  latest.current = seconds;
  const pulse = usePulse();
  const handoff = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (handoff.current) clearTimeout(handoff.current); }, []);

  useEffect(() => {
    if (stage !== "recording") return;
    const clockTimer = setInterval(() => setSeconds((value) => value + 1), 1000);
    const meterTimer = reduceMotion ? null : setInterval(() => setTick((value) => value + 1), METER_TICK_MS);
    return () => {
      clearInterval(clockTimer);
      if (meterTimer) clearInterval(meterTimer);
    };
  }, [reduceMotion, stage]);

  useEffect(() => {
    if (stage === "recording" && seconds >= MAX_TAKE_SECONDS) setStage("review");
  }, [seconds, stage]);

  if (load.status !== "ready") return <DetailState kind={load.status} noun="record" onBack={onBack} onRetry={retry} />;
  const { beat } = load;

  const start = () => {
    setSeconds(0);
    setSaving("no");
    setStage("recording");
    track("record_started", { beatId: beat.id });
  };
  const retake = () => {
    setSeconds(0);
    setSaving("no");
    setStage("idle");
  };
  const keep = async () => {
    if (saving === "saving" || saving === "saved") return;
    setSaving("saving");
    const demoId = `draft_${Date.now()}`;
    try {
      await saveDemo({
        id: demoId,
        beatId: beat.id,
        beatTitle: beat.title,
        producerName: beat.creator,
        notes: "",
        durationLabel: clock(Math.max(1, latest.current)),
        status: "draft",
        createdAt: new Date().toISOString(),
      });
      track("record_saved", { beatId: beat.id, posted: false });
      // Confirm with a success pulse, then hand off once it has peaked.
      setSaving("saved");
      pulse.pulse();
      if (reduceMotion) onKept(demoId);
      else handoff.current = setTimeout(() => onKept(demoId), duration.pulse);
    } catch {
      setSaving("failed");
    }
  };

  const recording = stage === "recording";
  return (
    <View style={styles.root} testID="record-screen">
      <Header inset onBack={onBack} backLabel="Close" title="Record" />
      <View style={styles.context}>
        <View style={styles.thumb} accessible={false}><FeedArtwork id={beat.id} /></View>
        <View style={styles.contextText}>
          <ClampedTitle title={beat.title} testID="record-beat-title" />
          <AppText variant="caption" tone="secondary" numberOfLines={1}>{beat.creator}{beat.meta ? ` · ${beat.meta}` : ""}</AppText>
        </View>
      </View>

      <View style={styles.stage}>
        <View style={styles.meter} accessible accessibilityRole="progressbar" accessibilityLabel="Input level" testID="record-meter">
          {Array.from({ length: BARS }, (_, index) => {
            const level = recording && !reduceMotion ? levelFor(index, tick) : recording ? 0.5 : stage === "review" ? 0.15 + 0.5 * levelFor(index, 3) : 0.06;
            return (
              <MeterBar
                key={index}
                height={4 + (METER_HEIGHT - 4) * level}
                glide={!reduceMotion}
                tint={recording ? color.primary : stage === "review" ? color.textSecondary : color.divider}
              />
            );
          })}
        </View>
        <View style={styles.readout}>
          {recording ? <View style={styles.live} accessible={false} /> : null}
          <AppText variant="title" accessibilityLiveRegion="polite" testID="record-timer" style={numericStyle} accessibilityLabel={`${recording ? "Recording" : stage === "review" ? "Take length" : "Ready"}, ${clock(seconds)}`}>
            {clock(seconds)}
          </AppText>
          <AppText variant="caption" tone="muted" style={numericStyle}>/ {clock(MAX_TAKE_SECONDS)}</AppText>
        </View>
        <View style={styles.progress} accessible={false}>
          <GlideFill progress={Math.min(1, seconds / MAX_TAKE_SECONDS)} tickMs={1000} style={styles.progressFill} />
        </View>
        <AppText variant="caption" tone="secondary" testID="record-status">
          {stage === "idle" ? "Ready when you are." : recording ? "Recording…" : saving === "saved" ? "Saved to drafts" : "Keep this take?"}
        </AppText>
        {saving === "failed" ? (
          <AppText variant="caption" tone="error" accessibilityRole="alert" testID="record-error">Couldn&apos;t save the take. Try again.</AppText>
        ) : null}
      </View>

      <View style={[styles.actions, { paddingBottom: insets.bottom + spacing.lg }]}>
        {stage !== "review" ? (
          <View style={styles.capture}>
            <RecordButton recording={recording} onPress={recording ? () => setStage("review") : start} testID={recording ? "record-stop" : "record-start"} />
            <AppText variant="meta" tone="secondary">{recording ? "Tap to stop" : "Tap to record"}</AppText>
          </View>
        ) : (
          <>
            <Animated.View style={[styles.saved, pulse.style]} pointerEvents="none">
              {saving === "saved" ? <Ionicons name="checkmark-circle" size={28} color={color.primary} accessibilityLabel="Saved" /> : null}
            </Animated.View>
            <Button label={saving === "failed" ? "Try again" : "Keep take"} icon="checkmark" fullWidth loading={saving === "saving"} onPress={() => void keep()} testID="record-keep" />
            <Button label="Retake" variant="ghost" icon="refresh" fullWidth onPress={retake} disabled={saving === "saved"} testID="record-retake" />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  context: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: layout.gutter, paddingTop: spacing.sm },
  thumb: { width: 48, height: 48, borderRadius: radius.sm, overflow: "hidden", backgroundColor: color.panel },
  contextText: { flex: 1, minWidth: 0, gap: 2 },
  stage: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, paddingHorizontal: layout.gutter },
  meter: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, height: METER_HEIGHT, alignSelf: "stretch" },
  bar: { width: 5, borderRadius: 3 },
  readout: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginTop: spacing.lg },
  live: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.error, marginRight: spacing.xs },
  progress: { width: 160, height: 2, borderRadius: 1, backgroundColor: color.divider, overflow: "hidden" },
  progressFill: { height: 2, backgroundColor: color.text },
  actions: { paddingHorizontal: layout.gutter, gap: spacing.xs, minHeight: 180, justifyContent: "flex-end" },
  capture: { alignItems: "center", gap: spacing.xs },
  saved: { alignItems: "center", minHeight: 32, justifyContent: "center" },
});
