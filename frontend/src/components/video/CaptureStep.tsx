import { Ionicons } from "@expo/vector-icons";
import { AudioPlayer, setAudioModeAsync } from "expo-audio";
import type { CameraView as CameraViewType } from "expo-camera";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { RecordButton } from "@/src/components/record/RecordButton";
import { AppText, Button, GlideFill, IconButton, PressableScale } from "@/src/components/ui";
import { BeatPill } from "@/src/components/video/BeatPill";
import { SideTool, SideTools } from "@/src/components/video/SideTools";
import { registerPlaybackStopper } from "@/src/feed/playback";
import type { BeatInfo } from "@/src/hooks/useBeatInfo";
import { clock } from "@/src/hooks/useSimulatedPlayback";
import { LocalFile, pickVideo } from "@/src/media/files";
import { endRecordingMode, PLAYBACK_MODE, readyPlayer, releasePlayer } from "@/src/media/players";
import type { BeatSound } from "@/src/media/useBeatSound";
import { artShadow, color, layout, numericStyle, radius, spacing, veil } from "@/src/theme";
import type { CameraModule } from "@/src/video/camera";
import { beatStartFrom, MAX_CLIP_SECONDS, MIN_CLIP_SECONDS } from "@/src/video/edit";
import { videoLength } from "@/src/video/frames";

export interface Clip {
  file: LocalFile;
  durationSec: number;
  /** Filmed here to the beat. */
  filmed?: { beatStartSec: number; ownSound: boolean };
}

interface CaptureStepProps {
  camera: CameraModule | null;
  /** False while another page is on top: nothing may film or play. */
  active: boolean;
  beat: BeatInfo | null;
  beatLoading: boolean;
  sound: BeatSound;
  onRetrySound: () => void;
  onPickBeat: () => void;
  onClearBeat: () => void;
  hasDraft: boolean;
  onOpenDraft: () => void;
  onClip: (clip: Clip) => void;
  onClose: () => void;
}

const LIMITS = [15, 30, 60] as const;
const TIMERS = [0, 3, 10] as const;
/** 60 seconds at this rate stay well under the 50 MB the server takes. */
const VIDEO_BITRATE = 5_000_000;
const TICK_MS = 100;

type Access = "asking" | "granted" | "denied" | "blocked";
type Stage = "idle" | "counting" | "starting" | "filming" | "finishing";

const extensionOf = (uri: string) => /\.([a-z0-9]+)$/i.exec(uri)?.[1].toLowerCase() ?? "mp4";

/** The first step of a video: film it, to a beat if there is one, or pick one from the library. */
export function CaptureStep(props: CaptureStepProps) {
  const { camera, beat, beatLoading, onPickBeat, onClearBeat, onClose, hasDraft, onOpenDraft, onClip } = props;
  const insets = useSafeAreaInsets();
  const [opening, setOpening] = useState(false);
  const [libraryIssue, setLibraryIssue] = useState<string | null>(null);

  // Called straight from a button: iOS drops the library when a sheet is still closing.
  const pick = async () => {
    if (opening) return;
    setLibraryIssue(null);
    setOpening(true);
    try {
      const file = await pickVideo();
      if (!file) return;
      const durationSec = file.durationSec || (await videoLength(file.uri));
      if (durationSec < MIN_CLIP_SECONDS) setLibraryIssue("That video is too short. Pick one of at least a second.");
      else onClip({ file, durationSec });
    } catch {
      setLibraryIssue("Couldn't open that video. Try another one.");
    } finally {
      setOpening(false);
    }
  };

  const top = (
    <View style={[styles.top, { paddingTop: insets.top + spacing.xs }]}>
      <IconButton icon="close" tone="art" label="Close" onPress={onClose} testID="video-close" />
      <View style={styles.topMiddle}><BeatPill beat={beat} loading={beatLoading} onPress={onPickBeat} onClear={onClearBeat} /></View>
      <View style={styles.topSide} />
    </View>
  );
  const issue = libraryIssue ? <AppText variant="caption" tone="error" align="center" accessibilityRole="alert" style={artShadow.text} testID="video-library-error">{libraryIssue}</AppText> : null;
  const draft = hasDraft ? <Button label="Continue your draft" icon="document-text-outline" variant="secondary" size="sm" onPress={onOpenDraft} testID="video-draft" /> : null;

  if (!camera) {
    return (
      <View style={styles.root} testID="video-capture">
        {top}
        <View style={styles.center}>
          <Ionicons name="film-outline" size={28} color={color.textSecondary} />
          <AppText variant="title" align="center">Pick a video</AppText>
          <AppText variant="caption" tone="secondary" align="center">{`Up to ${MAX_CLIP_SECONDS} seconds. Next you can trim it, add a beat and write on it.`}</AppText>
          {issue}
          <Button label="Open library" icon="images-outline" loading={opening} onPress={() => void pick()} testID="video-library" />
          {draft}
        </View>
      </View>
    );
  }
  return <Filming {...props} camera={camera} top={top} issue={issue} draft={draft} opening={opening} onLibrary={() => void pick()} />;
}

interface FilmingProps extends CaptureStepProps {
  camera: CameraModule;
  top: React.ReactNode;
  issue: React.ReactNode;
  draft: React.ReactNode;
  opening: boolean;
  onLibrary: () => void;
}

function Filming({ camera, active, beat, sound, onRetrySound, onClip, top, issue, draft, opening, onLibrary }: FilmingProps) {
  const insets = useSafeAreaInsets();
  const [access, setAccess] = useState<Access>("asking");
  const [micAllowed, setMicAllowed] = useState(false);
  const [front, setFront] = useState(true);
  const [light, setLight] = useState(false);
  const [timer, setTimer] = useState<(typeof TIMERS)[number]>(0);
  const [limit, setLimit] = useState<(typeof LIMITS)[number]>(30);
  /** Null follows the beat: with one playing, the microphone would record it a second time. */
  const [micChoice, setMicChoice] = useState<boolean | null>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [count, setCount] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const view = useRef<CameraViewType>(null);
  const backing = useRef<AudioPlayer | null>(null);
  const beatAtStop = useRef(0);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  const turn = useRef(0);

  const withBeat = beat !== null && sound.status === "ready";
  const mic = micAllowed && (micChoice ?? !withBeat);
  const busy = stage !== "idle";

  const ask = useCallback(async () => {
    try {
      const seen = await camera.Camera.requestCameraPermissionsAsync();
      if (!seen.granted) return setAccess(seen.canAskAgain ? "denied" : "blocked");
      const heard = await camera.Camera.requestMicrophonePermissionsAsync();
      setMicAllowed(heard.granted);
      setAccess("granted");
    } catch {
      setAccess("denied");
    }
  }, [camera]);
  useEffect(() => { void ask(); }, [ask]);
  // Back from Settings, where the answer may have changed.
  useEffect(() => {
    if (access !== "blocked") return undefined;
    const back = AppState.addEventListener("change", (state) => { if (state === "active") void ask(); });
    return () => back.remove();
  }, [access, ask]);

  const quiet = useCallback(() => {
    if (ticker.current) clearInterval(ticker.current);
    ticker.current = null;
    releasePlayer(backing.current);
    backing.current = null;
  }, []);

  const stop = useCallback(() => {
    if (backing.current) beatAtStop.current = backing.current.currentTime;
    backing.current?.pause();
    setStage((now) => (now === "filming" ? "finishing" : now));
    view.current?.stopRecording();
  }, []);

  const film = async () => {
    turn.current += 1;
    const mine = turn.current;
    const gone = () => mine !== turn.current;
    setFailure(null);
    setElapsed(0);
    try {
      if (timer > 0) {
        setStage("counting");
        for (let left: number = timer; left > 0; left -= 1) {
          setCount(left);
          await new Promise((resolve) => setTimeout(resolve, 1000));
          if (gone()) return;
        }
      }
      setStage("starting");
      if (withBeat) {
        // The phone's speaker, not its earpiece, unless the microphone has to stay open.
        await setAudioModeAsync({ ...PLAYBACK_MODE, allowsRecording: mic }).catch(() => undefined);
        const player = await readyPlayer(sound.source, TICK_MS);
        if (gone()) return releasePlayer(player);
        player.loop = true;
        backing.current = player;
      }
      if (!view.current) throw new Error("The camera is not ready");
      beatAtStop.current = 0;
      backing.current?.play();
      const recording = view.current.recordAsync({ maxDuration: limit, codec: "avc1" });
      setStage("filming");
      const began = Date.now();
      ticker.current = setInterval(() => {
        const seconds = (Date.now() - began) / 1000;
        setElapsed(Math.min(limit, seconds));
        // The camera stops itself at the limit, so the beat's place is noted all along.
        if (backing.current?.playing) beatAtStop.current = backing.current.currentTime;
      }, TICK_MS);
      const result = await recording;
      if (gone()) return;
      setStage("finishing");
      const stoppedAt = beatAtStop.current;
      quiet();
      await endRecordingMode();
      if (!result?.uri) throw new Error("Nothing was filmed");
      const durationSec = await videoLength(result.uri);
      if (gone()) return;
      setStage("idle");
      if (durationSec < MIN_CLIP_SECONDS) return setFailure("That was too short. Film at least a second.");
      const extension = extensionOf(result.uri);
      onClip({
        file: { uri: result.uri, name: `video.${extension}`, mimeType: extension === "mov" ? "video/quicktime" : "video/mp4", bytes: null, durationSec },
        durationSec,
        filmed: { beatStartSec: withBeat ? beatStartFrom(stoppedAt, durationSec, sound.durationSec) : 0, ownSound: mic },
      });
    } catch {
      if (gone()) return;
      quiet();
      void endRecordingMode();
      setStage("idle");
      setFailure("Couldn't film. Check that no other app is using the camera, then try again.");
    }
  };

  const cancel = useCallback(() => {
    turn.current += 1;
    try { view.current?.stopRecording(); } catch { /* not filming */ }
    quiet();
    void endRecordingMode();
    setStage("idle");
  }, [quiet]);
  useEffect(() => registerPlaybackStopper(cancel), [cancel]);
  useEffect(() => { if (!active) cancel(); }, [active, cancel]);
  useEffect(() => () => { turn.current += 1; quiet(); }, [quiet]);
  // The phone takes the camera away in the background. What was filmed until then is kept.
  useEffect(() => {
    const leave = AppState.addEventListener("change", (state) => { if (state === "background") { if (stage === "filming") stop(); else if (busy) cancel(); } });
    return () => leave.remove();
  }, [busy, cancel, stage, stop]);

  if (access !== "granted") {
    return (
      <View style={styles.root} testID="video-capture">
        {top}
        <View style={styles.center}>
          {access === "asking" ? <AppText variant="caption" tone="secondary">Opening the camera…</AppText> : (
            <>
              <Ionicons name="videocam-off-outline" size={28} color={color.textSecondary} />
              <AppText variant="title" align="center">{access === "blocked" ? "The camera is off for BeatHUB" : "Film your video here"}</AppText>
              <AppText variant="caption" tone="secondary" align="center" testID="video-access">{access === "blocked" ? "Turn it on in Settings, or pick a video you already have." : "BeatHUB needs the camera to film. You can also pick a video you already have."}</AppText>
              {issue}
              {access === "blocked"
                ? <Button label="Open Settings" onPress={() => void Linking.openSettings()} testID="video-settings" />
                : <Button label="Allow the camera" onPress={() => void ask()} testID="video-allow" />}
              <Button label="Pick from library" icon="images-outline" variant="secondary" loading={opening} onPress={onLibrary} testID="video-library" />
              {draft}
            </>
          )}
        </View>
      </View>
    );
  }

  const tools: SideTool[] = [
    { key: "flip", icon: "camera-reverse-outline", label: "Flip", name: front ? "Use the back camera" : "Use the front camera", onPress: () => { setReady(false); setFront(!front); setLight(false); } },
    ...(front ? [] : [{ key: "light", icon: light ? "flash" : "flash-off-outline", label: "Light", active: light, onPress: () => setLight(!light) } as const]),
    { key: "timer", icon: "timer-outline", label: timer ? `${timer}s` : "Timer", name: timer ? `Timer, ${timer} seconds` : "Timer, off", active: timer > 0, onPress: () => setTimer(TIMERS[(TIMERS.indexOf(timer) + 1) % TIMERS.length]) },
    { key: "mic", icon: mic ? "mic" : "mic-off-outline", label: mic ? "Mic on" : "Mic off", active: mic, onPress: () => (micAllowed ? setMicChoice(!mic) : void Linking.openSettings()) },
  ];
  const hint = failure ? null
    : beat && sound.status === "failed" ? null
    : beat && sound.status === "loading" ? "Loading the beat…"
    : beat && sound.status === "none" ? "This beat has no sound here yet. It will be tagged."
    : withBeat && mic ? "Wear headphones, or the beat is heard twice."
    : withBeat ? "The beat plays while you film."
    : null;
  const filming = stage === "filming" || stage === "finishing";

  return (
    <View style={styles.root} testID="video-capture">
      <camera.CameraView
        ref={view}
        style={StyleSheet.absoluteFill}
        mode="video"
        active={active}
        facing={front ? "front" : "back"}
        mirror={front}
        enableTorch={light && !front}
        mute={!mic}
        videoQuality="720p"
        videoBitrate={VIDEO_BITRATE}
        onCameraReady={() => setReady(true)}
        onMountError={() => setFailure("Couldn't start the camera. Close other apps that use it, then try again.")}
      />
      {busy ? null : top}
      {busy ? null : <SideTools tools={tools} top={insets.top + 64} testID="video-camera" />}
      {stage === "counting" ? (
        <View style={[styles.center, styles.over]}><AppText accessibilityLiveRegion="assertive" style={[styles.count, numericStyle, artShadow.soft]} allowFontScaling={false} testID="video-countdown">{count}</AppText></View>
      ) : null}

      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.lg }]}>
        {issue}
        {failure ? <AppText variant="caption" tone="error" align="center" accessibilityRole="alert" style={artShadow.text} testID="video-film-error">{failure}</AppText> : null}
        {beat && sound.status === "failed" && !failure ? (
          <View style={styles.inline}>
            <AppText variant="caption" tone="error" accessibilityRole="alert">Couldn&apos;t load the beat.</AppText>
            <Button label="Try again" variant="link" size="sm" onPress={onRetrySound} testID="video-sound-retry" />
          </View>
        ) : null}
        {hint && !busy ? <AppText variant="caption" align="center" style={[styles.art, artShadow.text]} testID="video-hint">{hint}</AppText> : null}
        {filming ? (
          <View style={styles.progress}>
            <AppText variant="bodyStrong" accessibilityLabel={`Filming, ${clock(elapsed)}`} style={[styles.art, numericStyle, artShadow.text]} testID="video-elapsed">{`${clock(elapsed)} / ${clock(limit)}`}</AppText>
            <View style={styles.track}><GlideFill progress={elapsed / limit} tickMs={TICK_MS} style={styles.fill} /></View>
          </View>
        ) : busy ? null : (
          <View style={styles.limits} accessibilityRole="radiogroup" accessibilityLabel="Longest length">
            {LIMITS.map((seconds) => (
              <PressableScale key={seconds} onPress={() => setLimit(seconds)} haptics="selection" accessibilityRole="radio" accessibilityLabel={`${seconds} seconds`} accessibilityState={{ checked: limit === seconds }} style={styles.limit} testID={`video-limit-${seconds}`}>
                <View style={[styles.limitPill, limit === seconds && styles.limitOn]}><AppText variant="label" style={{ color: limit === seconds ? color.black : color.artText }}>{`${seconds}s`}</AppText></View>
              </PressableScale>
            ))}
          </View>
        )}
        <View style={styles.controls}>
          <View style={styles.side}>
            {busy ? null : (
              <PressableScale onPress={onLibrary} accessibilityRole="button" accessibilityLabel="Pick from library" accessibilityState={{ busy: opening }} style={styles.library} testID="video-library">
                <Ionicons name="images-outline" size={24} color={color.artText} />
                <AppText variant="count" style={[styles.art, artShadow.text]}>Library</AppText>
              </PressableScale>
            )}
          </View>
          {stage === "counting"
            ? <Button label="Cancel" variant="secondary" onPress={cancel} testID="video-countdown-cancel" />
            : <RecordButton recording={filming} disabled={stage === "starting" || stage === "finishing" || (!filming && (!ready || opening || (beat !== null && (sound.status === "loading" || sound.status === "failed"))))} onPress={filming ? stop : () => void film()} testID={filming ? "video-stop" : "video-film"} />}
          <View style={styles.side} />
        </View>
        {busy ? null : draft}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.black },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.xs, gap: spacing.xs, zIndex: 1 },
  topMiddle: { flex: 1, flexDirection: "row", justifyContent: "center", minWidth: 0 },
  topSide: { width: layout.minTouch },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, paddingHorizontal: spacing.xl },
  over: { ...StyleSheet.absoluteFillObject },
  // A number to read from across the room.
  count: { fontSize: 96, lineHeight: 112, color: color.artText },
  art: { color: color.artText },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", gap: spacing.md, paddingHorizontal: layout.gutter },
  inline: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  progress: { alignItems: "center", gap: spacing.sm, alignSelf: "stretch" },
  track: { height: 4, alignSelf: "stretch", borderRadius: 2, backgroundColor: veil, overflow: "hidden" },
  fill: { height: 4, backgroundColor: color.primary },
  limits: { flexDirection: "row", gap: spacing.xs },
  limit: { minWidth: 52, minHeight: layout.minTouch, alignItems: "center", justifyContent: "center" },
  limitPill: { height: 28, paddingHorizontal: spacing.md, borderRadius: radius.pill, justifyContent: "center" },
  limitOn: { backgroundColor: color.white },
  controls: { flexDirection: "row", alignItems: "center", alignSelf: "stretch", justifyContent: "space-between" },
  side: { width: 88, alignItems: "center" },
  library: { minWidth: 64, minHeight: 56, alignItems: "center", justifyContent: "center", gap: 2 },
});
