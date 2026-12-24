import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { PickedSound, soundDetail, usePickedSound } from "@/src/components/media/usePickedSound";
import { FilePick } from "@/src/components/shop/ListingFields";
import { PreviewWindowEditor } from "@/src/components/shop/PreviewWindowEditor";
import { AppText, Button } from "@/src/components/ui";
import { DEFAULT_PREVIEW_LENGTH, defaultPreviewStart } from "@/src/data/shopPricing";
import { LocalFile, MAX_VIDEO_SECONDS, pickCover, pickVideo } from "@/src/media/files";
import { color, radius, spacing } from "@/src/theme";

export interface BeatFiles {
  sound: PickedSound | null;
  cover: LocalFile | null;
  video: LocalFile | null;
  previewStartSec: number;
  previewLengthSec: number;
}

export const NO_FILES: BeatFiles = { sound: null, cover: null, video: null, previewStartSec: 0, previewLengthSec: DEFAULT_PREVIEW_LENGTH };

/** The longest window there is: it is all an artist gets to record over. */
const WANTED_LENGTH = 60;

/** The files of a real beat: its sound with the part people hear, a cover and a video. */
export function BeatMediaFields({ value, onChange, disabled, error }: { value: BeatFiles; onChange: (next: Partial<BeatFiles>) => void; disabled: boolean; error?: string }) {
  const [issue, setIssue] = useState<string | null>(null);
  const picked = usePickedSound((sound) => {
    const total = sound.track?.durationSec ?? 0;
    const previewLengthSec = Math.min(WANTED_LENGTH, Math.floor(total));
    onChange({ sound, previewLengthSec, previewStartSec: defaultPreviewStart(total, previewLengthSec) });
  });
  const { sound, cover, video } = value;

  const choose = async (key: "cover" | "video") => {
    setIssue(null);
    try {
      const file = await (key === "cover" ? pickCover() : pickVideo());
      if (file) onChange({ [key]: file });
    } catch {
      setIssue(key === "cover" ? "Couldn't open your photos. Try again." : "Couldn't open your videos. Try again.");
    }
  };

  return (
    <View style={[styles.wrap, disabled && styles.off]} pointerEvents={disabled ? "none" : "auto"} testID="editor-files">
      <FilePick
        type="beat"
        fileName={sound?.file.name ?? null}
        onPick={() => void picked.pick()}
        detail={sound ? soundDetail(sound) : "WAV, MP3 or M4A, up to 50 MB"}
        busy={picked.reading}
        error={picked.error ?? error}
      />
      {sound?.track ? (
        <>
          <PreviewWindowEditor
            key={sound.track.id}
            audio={sound.track}
            startSec={value.previewStartSec}
            lengthSec={value.previewLengthSec}
            onChange={({ startSec, lengthSec }) => onChange({ previewStartSec: startSec, previewLengthSec: lengthSec })}
            testID="editor-preview-window"
          />
          <AppText variant="meta" tone="secondary">People hear this part and record over it. The full file stays private.</AppText>
        </>
      ) : null}
      <View style={styles.pair}>
        <View style={styles.thumb} accessible={false}>
          {cover ? <Image source={{ uri: cover.uri }} style={styles.image} /> : <Ionicons name="image-outline" size={24} color={color.textSecondary} />}
        </View>
        <View style={styles.text}>
          <AppText variant="bodyStrong">Cover</AppText>
          <AppText variant="meta" tone="secondary">{cover ? "Your picture" : "We make one if you skip this"}</AppText>
        </View>
        <Button label={cover ? "Change cover" : "Add cover"} variant="secondary" size="sm" onPress={() => void choose("cover")} testID="editor-cover-pick" />
      </View>
      <View style={styles.pair}>
        <View style={styles.thumb} accessible={false}><Ionicons name={video ? "videocam" : "videocam-outline"} size={24} color={video ? color.primary : color.textSecondary} /></View>
        <View style={styles.text}>
          <AppText variant="bodyStrong">Video</AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>{video ? video.name : `Optional, up to ${MAX_VIDEO_SECONDS} seconds`}</AppText>
        </View>
        <Button label={video ? "Remove video" : "Add video"} variant="secondary" size="sm" onPress={() => (video ? onChange({ video: null }) : void choose("video"))} testID="editor-video-pick" />
      </View>
      {issue ? <AppText variant="caption" tone="error" accessibilityRole="alert">{issue}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  off: { opacity: 0.5 },
  pair: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  thumb: { width: 48, height: 48, borderRadius: radius.md, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: color.panel },
  image: { width: 48, height: 48 },
  text: { flex: 1, minWidth: 0 },
});
