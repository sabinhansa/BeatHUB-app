import { Ionicons } from "@expo/vector-icons";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BeatCover } from "@/src/components/feed/BeatCover";
import { AppText, Button, Chip, IconButton, PressableScale, Segmented } from "@/src/components/ui";
import { BeatPill } from "@/src/components/video/BeatPill";
import { CoverBar, FRAME_COUNT, frameTimes, TrimBar } from "@/src/components/video/FrameStrip";
import { LevelSlider } from "@/src/components/video/LevelSlider";
import { OverlayEditor } from "@/src/components/video/OverlayEditor";
import { SideTools } from "@/src/components/video/SideTools";
import type { OverlayInk, VideoEdit, VideoOverlay } from "@/src/contracts/m1";
import type { BeatInfo } from "@/src/hooks/useBeatInfo";
import { clock } from "@/src/hooks/useSimulatedPlayback";
import type { BeatSound } from "@/src/media/useBeatSound";
import { color, layout, overlayInks, radius, spacing, textStyles, veil } from "@/src/theme";
import { fitEdit, MAX_OVERLAY_TEXT, MAX_OVERLAYS, tagBeat, VideoProject } from "@/src/video/edit";
import { grabFrames } from "@/src/video/frames";
import { useVideoMix } from "@/src/video/useVideoMix";

interface EditStepProps {
  project: VideoProject;
  onChange: (next: VideoProject) => void;
  /** False while another page is on top: the preview pauses. */
  active: boolean;
  beat: BeatInfo | null;
  beatLoading: boolean;
  sound: BeatSound;
  onRetrySound: () => void;
  onPickBeat: () => void;
  onNext: () => void;
  onClose: () => void;
}

type Panel = "beat" | "trim" | "text" | "cover";

const percent = (value: number) => `${Math.round(value * 100)}%`;
const INKS = Object.keys(overlayInks) as OverlayInk[];
/** The preview reports where it is often enough for the beat to stay with it. */
const TICK_SEC = 0.1;

/** The second step: the finished video, playing, with everything that can still be changed about it. */
export function EditStep({ project, onChange, active, beat, beatLoading, sound, onRetrySound, onPickBeat, onNext, onClose }: EditStepProps) {
  const insets = useSafeAreaInsets();
  const { edit, overlays, durationSec, file } = project;
  const [panel, setPanel] = useState<Panel | null>(null);
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(false);

  const player = useVideoPlayer({ uri: file.uri }, (made) => { made.timeUpdateEventInterval = TICK_SEC; });
  const mixBeat = useMemo(() => (sound.status === "ready" ? { source: sound.source, durationSec: sound.durationSec } : null), [sound]);
  const choosingCover = panel === "cover";
  const playing = active && !paused && !choosingCover && !failed;
  useVideoMix({ player, edit, beat: mixBeat, playing });

  useEffect(() => {
    const status = player.addListener("statusChange", ({ status: next }) => setFailed(next === "error"));
    return () => status.remove();
  }, [player]);
  // While the cover is chosen the preview stands still on it.
  useEffect(() => {
    if (!choosingCover) return;
    try { player.currentTime = edit.coverSec; } catch { /* released */ }
  }, [choosingCover, edit.coverSec, player]);

  const [frames, setFrames] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    grabFrames(player, file.uri, frameTimes(durationSec), FRAME_PIXELS).then((next) => { if (alive) setFrames(next.slice(0, FRAME_COUNT)); }, () => undefined);
    return () => { alive = false; };
  }, [durationSec, file.uri, player]);

  const latest = useRef(project);
  latest.current = project;
  const patch = (next: Partial<VideoEdit>) => onChange({ ...latest.current, edit: fitEdit({ ...latest.current.edit, ...next }, durationSec) });
  const setOverlays = (next: VideoOverlay[]) => onChange({ ...latest.current, overlays: next });
  const patchOverlay = (index: number, next: Partial<VideoOverlay>) => setOverlays(latest.current.overlays.map((overlay, at) => (at === index ? { ...overlay, ...next } : overlay)));

  const open = (next: Panel) => {
    setPanel(panel === next ? null : next);
    if (next === "text" && panel !== "text") setSelected(overlays.length ? 0 : null);
  };
  const closePanel = () => {
    setPanel(null);
    setSelected(null);
    // A text without letters is not a text.
    const kept = latest.current.overlays.filter((overlay) => overlay.text.trim());
    if (kept.length !== latest.current.overlays.length) setOverlays(kept);
  };
  const addText = () => {
    setSelected(overlays.length);
    setOverlays([...overlays, { text: "", x: 0.5, y: 0.25 + 0.12 * overlays.length, ink: "white", filled: false }]);
  };
  const next = () => {
    closePanel();
    onNext();
  };

  const current = selected === null ? undefined : overlays[selected];
  const landscape = !!file.width && !!file.height && file.width > file.height;

  return (
    <View style={styles.root} testID="video-edit">
      <View style={styles.stage} onLayout={({ nativeEvent: { layout: box } }) => setSize({ width: box.width, height: box.height })}>
        <VideoView player={player} style={styles.fill} contentFit={landscape ? "contain" : "cover"} nativeControls={false} allowsPictureInPicture={false} playsInline testID="video-preview" />
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => (panel ? closePanel() : setPaused(!paused))}
          accessibilityRole="button"
          accessibilityLabel={panel ? "Close the tool" : paused ? "Play" : "Pause"}
          testID="video-preview-toggle"
        />
        {paused && !panel ? <View style={styles.glyph}><View style={styles.disc}><Ionicons name="play" size={28} color={color.artText} /></View></View> : null}
        <OverlayEditor overlays={overlays} size={size} selected={panel === "text" ? selected : null} onSelect={(index) => { setSelected(index); setPanel("text"); }} onMove={(index, x, y) => patchOverlay(index, { x, y })} />
        {failed ? (
          <View style={styles.glyph}><AppText variant="caption" tone="error" accessibilityRole="alert" testID="video-preview-error">Couldn&apos;t play this video. Close it and pick another one.</AppText></View>
        ) : null}

        <View style={[styles.top, { paddingTop: insets.top + spacing.xs }]}>
          <IconButton icon="close" tone="art" label="Close" onPress={onClose} testID="video-close" />
          <View style={styles.topMiddle}><BeatPill beat={beat} loading={beatLoading} onPress={beat ? () => open("beat") : onPickBeat} onClear={() => onChange({ ...project, edit: tagBeat(edit, null) })} /></View>
          <View style={styles.topSide} />
        </View>
        {panel ? null : (
          <SideTools
            top={insets.top + 64}
            testID="video-tool"
            tools={[
              { key: "beat", icon: "musical-notes-outline", label: "Sound", onPress: () => open("beat") },
              { key: "trim", icon: "cut-outline", label: "Trim", onPress: () => open("trim") },
              { key: "text", icon: "text-outline", label: "Text", onPress: () => open("text") },
              { key: "cover", icon: "image-outline", label: "Cover", onPress: () => open("cover") },
            ]}
          />
        )}
      </View>

      {panel ? null : (
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.sm }]}>
          <AppText variant="caption" tone="secondary" testID="video-length">{clock(edit.lengthSec)}</AppText>
          <Button label="Next" icon="arrow-forward" iconAfter disabled={failed} onPress={next} testID="video-next" />
        </View>
      )}

      {panel ? (
        <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }} style={styles.sticky}>
          <View style={[styles.panel, { paddingBottom: insets.bottom + spacing.md }]} testID={`video-panel-${panel}`}>
            <View style={styles.panelHead}>
              <AppText variant="heading" accessibilityRole="header">{TITLES[panel]}</AppText>
              <Button label="Done" variant="link" size="sm" onPress={closePanel} testID="video-panel-done" />
            </View>

            {panel === "beat" ? (
              beat ? (
                <>
                  <View style={styles.beatRow}>
                    <View style={styles.art} accessible={false}><BeatCover id={beat.id} post={beat.post} /></View>
                    <View style={styles.beatText}>
                      <AppText variant="bodyStrong" numberOfLines={1}>{beat.title}</AppText>
                      <AppText variant="meta" tone="secondary" numberOfLines={1}>{`${beat.creator} · tagged on your post`}</AppText>
                    </View>
                    <Button label="Change" variant="secondary" size="sm" onPress={onPickBeat} testID="video-beat-change" />
                  </View>
                  {sound.status === "ready" ? (
                    <>
                      <Segmented
                        label="How the beat is used"
                        value={edit.beatVolume > 0 ? "play" : "tag"}
                        options={[{ value: "play", label: "Play the beat", testID: "video-beat-play" }, { value: "tag", label: "Only tag it", testID: "video-beat-tag" }]}
                        onChange={(mode) => patch(mode === "play" ? { beatVolume: 1 } : { beatVolume: 0, voiceVolume: 1 })}
                      />
                      {edit.beatVolume > 0 ? (
                        <>
                          <LevelSlider label="Beat" value={edit.beatVolume} step={0.05} onChange={(beatVolume) => patch({ beatVolume: Math.max(0.05, beatVolume) })} format={percent} testID="video-level-beat" />
                          <LevelSlider label="Video's own sound" value={edit.voiceVolume} step={0.05} onChange={(voiceVolume) => patch({ voiceVolume })} format={percent} testID="video-level-own" />
                          <LevelSlider label="Beat starts at" value={edit.beatStartSec} max={Math.max(0, Math.floor(sound.durationSec - 1))} step={0.1} onChange={(beatStartSec) => patch({ beatStartSec: Math.round(beatStartSec * 10) / 10 })} format={(value) => `${clock(value)}.${Math.floor((value * 10) % 10)}`} testID="video-beat-start" />
                        </>
                      ) : <AppText variant="caption" tone="secondary">For videos that have the beat in them already, like a cook-up.</AppText>}
                    </>
                  ) : sound.status === "failed" ? (
                    <View style={styles.inline}>
                      <AppText variant="caption" tone="error" accessibilityRole="alert">Couldn&apos;t load the beat.</AppText>
                      <Button label="Try again" variant="link" size="sm" onPress={onRetrySound} testID="video-sound-retry" />
                    </View>
                  ) : <AppText variant="caption" tone="secondary">{sound.status === "none" ? "This beat has no sound here yet, so it is only tagged." : "Loading the beat…"}</AppText>}
                </>
              ) : (
                <>
                  <AppText variant="caption" tone="secondary">{beatLoading ? "Loading the beat…" : "Play a beat under your video. It is tagged on the post, so people can open, save and license it."}</AppText>
                  <Button label="Add a beat" icon="musical-notes" variant="secondary" onPress={onPickBeat} testID="video-beat-add" />
                </>
              )
            ) : null}

            {panel === "trim" ? (
              <>
                <TrimBar frames={frames} durationSec={durationSec} edit={edit} onChange={(startSec, lengthSec) => patch({ startSec, lengthSec })} />
                <AppText variant="caption" tone="secondary" accessibilityLiveRegion="polite" testID="video-trim-text">{`${edit.lengthSec.toFixed(1)} seconds kept`}</AppText>
              </>
            ) : null}

            {panel === "cover" ? (
              <>
                <CoverBar frames={frames} durationSec={durationSec} edit={edit} onChange={(coverSec) => patch({ coverSec })} />
                <AppText variant="caption" tone="secondary">People see this picture before the video plays, and on your profile.</AppText>
              </>
            ) : null}

            {panel === "text" ? (
              <>
                {current && selected !== null ? (
                  <>
                    <TextInput
                      key={selected}
                      value={current.text}
                      onChangeText={(text) => patchOverlay(selected, { text })}
                      autoFocus={!current.text}
                      multiline
                      maxLength={MAX_OVERLAY_TEXT}
                      placeholder="Write something, like FREE for the first 10"
                      placeholderTextColor={color.outline}
                      accessibilityLabel="Text on the video"
                      style={styles.input}
                      testID="video-text-input"
                    />
                    <View style={styles.inks} accessibilityRole="radiogroup" accessibilityLabel="Colour">
                      {INKS.map((ink) => (
                        <PressableScale key={ink} onPress={() => patchOverlay(selected, { ink })} haptics="selection" accessibilityRole="radio" accessibilityLabel={ink} accessibilityState={{ checked: current.ink === ink }} style={styles.inkTarget} testID={`video-ink-${ink}`}>
                          <View style={[styles.inkRing, current.ink === ink && styles.inkOn]}><View style={[styles.ink, { backgroundColor: overlayInks[ink].ink }]} /></View>
                        </PressableScale>
                      ))}
                    </View>
                    <View style={styles.inline}>
                      <Chip label="Background" selected={current.filled} onPress={() => patchOverlay(selected, { filled: !current.filled })} testID="video-text-filled" />
                      <Button label="Remove" variant="danger" size="sm" onPress={() => { setOverlays(overlays.filter((_, index) => index !== selected)); setSelected(null); }} testID="video-text-remove" />
                    </View>
                  </>
                ) : <AppText variant="caption" tone="secondary">{overlays.length ? "Tap a text on the video to change it. Drag it to move it." : "Put a title, a price or a question on your video."}</AppText>}
                {overlays.length < MAX_OVERLAYS && (!current || current.text.trim()) ? <Button label={overlays.length ? "Add another text" : "Add text"} icon="add" variant="secondary" size="sm" onPress={addText} testID="video-text-add" /> : null}
              </>
            ) : null}
          </View>
        </KeyboardStickyView>
      ) : null}
    </View>
  );
}

const TITLES: Record<Panel, string> = { beat: "Sound", trim: "Trim", text: "Text", cover: "Cover" };
const FRAME_PIXELS = 160;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.black },
  stage: { flex: 1, overflow: "hidden" },
  fill: { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" },
  glyph: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl, pointerEvents: "none" },
  disc: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: veil },
  top: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.xs, gap: spacing.xs, pointerEvents: "box-none" },
  topMiddle: { flex: 1, flexDirection: "row", justifyContent: "center", minWidth: 0, pointerEvents: "box-none" },
  topSide: { width: layout.minTouch },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: layout.gutter, paddingTop: spacing.sm },
  // Over the picture, so opening a tool never changes the picture's shape.
  sticky: { position: "absolute", left: 0, right: 0, bottom: 0 },
  panel: { gap: spacing.md, paddingHorizontal: layout.gutter, paddingTop: spacing.md, backgroundColor: color.overlay, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  panelHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  beatRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  art: { width: 44, height: 44, borderRadius: radius.md, overflow: "hidden", backgroundColor: color.panel },
  beatText: { flex: 1, minWidth: 0 },
  inline: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  input: { ...textStyles.body, minHeight: 48, maxHeight: 96, padding: spacing.md, color: color.text, backgroundColor: color.panel, borderRadius: radius.md, textAlignVertical: "top" },
  inks: { flexDirection: "row", justifyContent: "space-between", marginHorizontal: -spacing.sm },
  inkTarget: { width: layout.minTouch, height: layout.minTouch, alignItems: "center", justifyContent: "center" },
  inkRing: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: color.transparent, alignItems: "center", justifyContent: "center" },
  inkOn: { borderColor: color.text },
  ink: { width: 24, height: 24, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: color.outline },
});
