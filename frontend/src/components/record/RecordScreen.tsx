import React, { useCallback, useEffect, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Linking, Platform, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DetailState } from "@/src/components/beat/StatePanels";
import { BeatCover } from "@/src/components/feed/BeatCover";
import { RecordButton } from "@/src/components/record/RecordButton";
import { TakeTiming } from "@/src/components/record/TakeTiming";
import { VideoDemo } from "@/src/components/record/VideoDemo";
import { Toggle } from "@/src/components/shop/common";
import { AppText, Button, ClampedTitle, GlideFill, Header } from "@/src/components/ui";
import { useReduceMotion } from "@/src/hooks/useAccessibilitySettings";
import { BeatInfo, useBeatInfo } from "@/src/hooks/useBeatInfo";
import { clock } from "@/src/hooks/useSimulatedPlayback";
import { LocalFile, MAX_VIDEO_SECONDS, pickVideo } from "@/src/media/files";
import { keepTake } from "@/src/media/takes";
import { useBeatSound } from "@/src/media/useBeatSound";
import { useTakePlayer } from "@/src/media/useTakePlayer";
import { RecorderIssue, useTakeRecorder } from "@/src/media/useTakeRecorder";
import { duration, easing, usePulse } from "@/src/motion";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { color, layout, numericStyle, radius, spacing } from "@/src/theme";

export interface RecordScreenProps {
  id: string;
  onBack: () => void;
  /** The take was kept as a draft: open it. */
  onKept: (demoId: string) => void;
  /** A video was posted: open the post. */
  onPosted?: (postId: string) => void;
}

type Saving = "no" | "saving" | "failed" | "saved";

/** A take is capped like a demo (M1 contract: 60 seconds). */
export const MAX_TAKE_SECONDS = 60;
const BARS = 28;
const METER_HEIGHT = 96;
/** How often the recorder reports a level. */
const METER_TICK_MS = 100;
const NO_LEVELS: readonly number[] = Array.from({ length: BARS }, () => 0);

/**
 * One meter bar. The height tweens across each reading so the meter moves on every display frame
 * instead of stepping (motion stays at 24 fps or more).
 */
function MeterBar({ height, tint, glide }: { height: number; tint: string; glide: boolean }) {
  const h = useSharedValue(height);
  useEffect(() => {
    h.value = glide ? withTiming(height, { duration: METER_TICK_MS, easing: easing.move }) : height;
  }, [glide, h, height]);
  const style = useAnimatedStyle(() => ({ height: h.value }));
  return <Animated.View style={[styles.bar, { backgroundColor: tint }, style]} />;
}

const ISSUES: Record<RecorderIssue, string> = {
  denied: "BeatHUB needs the microphone to record you.",
  blocked: "Microphone access is off. Turn it on in Settings.",
  failed: "Couldn't record. Check that no other app is using the microphone, then try again.",
  short: "That was too short. Record at least a second.",
};

/**
 * Record on this beat (issue 34): one action at each stage over the beat's context. Idle starts a
 * take, recording stops it (with the microphone's level), review plays it back over the beat and
 * keeps it as a draft or retakes. The recording stays on this device until it is posted.
 */
export function RecordScreen({ id, onBack, ...next }: RecordScreenProps) {
  const { load, retry } = useBeatInfo(id);
  if (load.status !== "ready") return <DetailState kind={load.status} noun="record" onBack={onBack} onRetry={retry} />;
  return <Recorder beat={load.beat} onBack={onBack} {...next} />;
}

function Recorder({ beat, onBack, onKept, onPosted }: Omit<RecordScreenProps, "id"> & { beat: BeatInfo }) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { user } = useApp();
  const { media, saveDemo, track } = useData();
  const { sound, retry: retrySound } = useBeatSound(beat);
  // A take can't be longer than the part of the beat there is to record over.
  const limit = sound.status === "ready" ? Math.min(MAX_TAKE_SECONDS, Math.max(1, Math.floor(sound.durationSec))) : MAX_TAKE_SECONDS;
  const recorder = useTakeRecorder(sound, limit);
  const { stage, seconds, level, take, issue } = recorder;
  const [headphones, setHeadphones] = useState(true);
  const [nudge, setNudge] = useState(0);
  const [saving, setSaving] = useState<Saving>("no");
  const [video, setVideo] = useState<LocalFile | null>(null);
  const [videoError, setVideoError] = useState(false);
  const pulse = usePulse();
  const handoff = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (handoff.current) clearTimeout(handoff.current); }, []);

  const recording = stage === "recording" || stage === "stopping";
  const review = stage === "review" && take !== null;
  const [levels, setLevels] = useState(NO_LEVELS);
  useEffect(() => {
    if (level !== null) setLevels((current) => [...current.slice(1), level]);
  }, [level, seconds]);

  const withBeat = headphones && sound.status === "ready";
  const leadMs = (take?.leadMs ?? 0) + nudge;
  const voiceUri = take?.uri ?? null;
  const voice = useCallback(async () => voiceUri, [voiceUri]);
  const player = useTakePlayer({ voice, beat: withBeat ? sound.source : null, leadMs, durationSec: take?.durationSec ?? 0 });

  const start = () => {
    setLevels(NO_LEVELS);
    setNudge(0);
    setSaving("no");
    void recorder.start();
    track("record_started", { beatId: beat.id });
  };
  const retake = () => {
    player.stop();
    setSaving("no");
    recorder.reset();
  };
  const keep = async () => {
    if (!take || !user || saving === "saving" || saving === "saved") return;
    player.stop();
    setSaving("saving");
    const demoId = `draft_${Date.now()}`;
    try {
      const file = await keepTake(user.id, demoId, take.uri);
      await saveDemo({
        id: demoId,
        beatId: beat.id,
        beatTitle: beat.title,
        producerName: beat.creator,
        notes: "",
        durationLabel: clock(Math.max(1, Math.round(player.total))),
        status: "draft",
        createdAt: new Date().toISOString(),
        take: { file, extension: take.extension, durationSec: take.durationSec, leadMs, withBeat },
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
  const chooseVideo = async () => {
    setVideoError(false);
    try {
      setVideo(await pickVideo());
    } catch {
      setVideoError(true);
    }
  };

  const shownSeconds = review && player.playing ? player.elapsed : review ? player.total : seconds;
  const status = (() => {
    if (recording) return "Recording…";
    if (stage === "starting") return "Getting ready…";
    if (review) return saving === "saved" ? "Saved to drafts" : "Keep this take?";
    if (sound.status === "loading") return "Loading the beat…";
    if (sound.status === "none") return "This beat has no sound yet. You can still record.";
    return "Ready when you are.";
  })();
  const problem = saving === "failed" ? "Couldn't save the take. Try again."
    : issue ? ISSUES[issue]
    : sound.status === "failed" ? "Couldn't load the beat."
    : player.issue ? "Couldn't play this take. You can still keep it."
    : videoError ? "Couldn't open your videos. Try again."
    : null;

  return (
    <View style={styles.root} testID="record-screen">
      <Header inset onBack={onBack} backLabel="Close" title="Record" />
      <View style={styles.context}>
        <View style={styles.thumb} accessible={false}><BeatCover id={beat.id} post={beat.post} /></View>
        <View style={styles.contextText}>
          <ClampedTitle title={beat.title} testID="record-beat-title" />
          <AppText variant="caption" tone="secondary" numberOfLines={1}>{beat.creator}{beat.meta ? ` · ${beat.meta}` : ""}</AppText>
        </View>
      </View>

      {video ? (
        <VideoDemo beat={beat} file={video} bottom={insets.bottom + spacing.lg} onCancel={() => setVideo(null)} onPosted={(postId) => onPosted?.(postId)} />
      ) : (
        <>
          <View style={styles.stage}>
            <View style={styles.meter} accessible accessibilityRole="progressbar" accessibilityLabel="Input level" testID="record-meter">
              {levels.map((reading, index) => {
                // Some browsers report no level: the bars rest at one height instead of pretending.
                const shown = recording ? (level === null ? 0.3 : reduceMotion ? level : reading) : review ? Math.max(0.12, reading) : 0.06;
                return (
                  <MeterBar
                    key={index}
                    height={4 + (METER_HEIGHT - 4) * shown}
                    glide={!reduceMotion}
                    tint={recording ? color.record : review ? color.textSecondary : color.divider}
                  />
                );
              })}
            </View>
            <View style={styles.readout}>
              {recording ? <View style={styles.live} accessible={false} /> : null}
              <AppText variant="title" accessibilityLiveRegion="polite" testID="record-timer" style={numericStyle} accessibilityLabel={`${recording ? "Recording" : review ? "Take length" : "Ready"}, ${clock(shownSeconds)}`}>
                {clock(shownSeconds)}
              </AppText>
              <AppText variant="caption" tone="muted" style={numericStyle}>/ {clock(review ? player.total : limit)}</AppText>
            </View>
            <View style={styles.progress} accessible={false}>
              <GlideFill progress={review ? player.progress : Math.min(1, seconds / limit)} tickMs={review ? METER_TICK_MS : 1000} style={styles.progressFill} />
            </View>
            <AppText variant="caption" tone="secondary" accessibilityLiveRegion="polite" testID="record-status">{status}</AppText>
            {problem ? (
              <View style={styles.problem}>
                <AppText variant="caption" tone="error" align="center" accessibilityRole="alert" testID="record-error">{problem}</AppText>
                {issue === "blocked" && Platform.OS !== "web" ? <Button label="Open Settings" variant="link" size="sm" onPress={() => void Linking.openSettings()} testID="record-settings" /> : null}
                {sound.status === "failed" ? <Button label="Try again" variant="link" size="sm" onPress={retrySound} testID="record-sound-retry" /> : null}
              </View>
            ) : null}
          </View>

          <View style={[styles.actions, { paddingBottom: insets.bottom + spacing.lg }]}>
            {!review ? (
              <>
                {stage === "idle" && sound.status === "ready" ? (
                  <Toggle
                    label="I'm wearing headphones"
                    hint={headphones ? "Only your voice is recorded. We add the beat." : "The microphone picks up the beat from your speaker."}
                    value={headphones}
                    onChange={setHeadphones}
                    testID="record-headphones"
                  />
                ) : null}
                <View style={styles.capture}>
                  <RecordButton
                    recording={recording}
                    disabled={stage === "starting" || stage === "stopping" || (!recording && (sound.status === "loading" || sound.status === "failed"))}
                    onPress={recording ? () => void recorder.stop() : start}
                    testID={recording ? "record-stop" : "record-start"}
                  />
                  <AppText variant="meta" tone="secondary">{recording ? "Tap to stop" : "Tap to record"}</AppText>
                </View>
                {media && stage === "idle" ? (
                  <Button label="Post a video instead" variant="ghost" icon="videocam-outline" fullWidth onPress={() => void chooseVideo()} accessibilityHint={`Up to ${MAX_VIDEO_SECONDS} seconds from your library`} testID="record-video" />
                ) : null}
              </>
            ) : (
              <>
                <Animated.View style={[styles.saved, pulse.style]} pointerEvents="none">
                  {saving === "saved" ? <Ionicons name="checkmark-circle" size={28} color={color.primary} accessibilityLabel="Saved" /> : null}
                </Animated.View>
                {withBeat ? <TakeTiming value={nudge} onChange={setNudge} disabled={saving === "saving" || saving === "saved"} /> : null}
                <Button label={player.playing ? "Pause take" : "Play take"} variant="secondary" icon={player.playing ? "pause" : "play"} fullWidth onPress={player.toggle} testID="record-play" />
                <Button label={saving === "failed" ? "Try again" : "Keep take"} icon="checkmark" fullWidth loading={saving === "saving"} onPress={() => void keep()} testID="record-keep" />
                <Button label="Retake" variant="ghost" icon="refresh" fullWidth onPress={retake} disabled={saving === "saved"} testID="record-retake" />
              </>
            )}
          </View>
        </>
      )}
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
  live: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.record, marginRight: spacing.xs },
  progress: { width: 160, height: 2, borderRadius: 1, backgroundColor: color.divider, overflow: "hidden" },
  progressFill: { height: 2, backgroundColor: color.text },
  problem: { alignItems: "center", gap: spacing.xs },
  actions: { paddingHorizontal: layout.gutter, gap: spacing.xs, minHeight: 180, justifyContent: "flex-end" },
  capture: { alignItems: "center", gap: spacing.xs },
  saved: { alignItems: "center", minHeight: 32, justifyContent: "center" },
});
