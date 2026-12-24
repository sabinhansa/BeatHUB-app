import { Ionicons } from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";

import { UploadBar } from "@/src/components/media/UploadBar";
import { AppText, Button } from "@/src/components/ui";
import type { BeatInfo } from "@/src/hooks/useBeatInfo";
import { fileSize, LocalFile } from "@/src/media/files";
import { needsAnotherFile, uploadMessage } from "@/src/repositories/mediaUploads";
import { RightsFields } from "@/src/components/safety/RightsFields";
import { EMPTY_RIGHTS, rightsIssue, toDeclaration } from "@/src/safety/rights";
import { useData } from "@/src/store/DataContext";
import { uuid } from "@/src/utils/uuid";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";

interface VideoDemoProps {
  beat: BeatInfo;
  file: LocalFile;
  bottom: number;
  onCancel: () => void;
  onPosted: (postId: string) => void;
}

/** Posts a video from the library as a demo on this beat. */
export function VideoDemo({ beat, file, bottom, onCancel, onPosted }: VideoDemoProps) {
  const { media } = useData();
  const [caption, setCaption] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [rights, setRights] = useState(EMPTY_RIGHTS);
  const [missing, setMissing] = useState<string | null>(null);
  const postId = useRef(uuid());
  const busy = progress !== null;

  const post = async () => {
    if (!media || busy) return;
    const issue = rightsIssue(rights);
    setMissing(issue);
    if (issue) return;
    setError(null);
    setProgress(0);
    try {
      const { audio, poster, video } = await media.upload("video", file, {}, setProgress);
      const { id } = await media.postDemo({ id: postId.current, title: beat.title, caption: caption.trim() || null, beatId: beat.id, audio, video: { video, poster }, rights: toDeclaration(rights) });
      onPosted(id);
    } catch (cause) {
      setError(cause);
      setProgress(null);
    }
  };

  return (
    <View style={[styles.root, { paddingBottom: bottom }]} testID="record-video-demo">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        <View style={styles.file}>
          <Ionicons name="videocam" size={24} color={color.primary} />
          <View style={styles.fileText}>
            <AppText variant="bodyStrong" numberOfLines={1}>{file.name}</AppText>
            {file.bytes ? <AppText variant="meta" tone="secondary">{fileSize(file.bytes)}</AppText> : null}
          </View>
        </View>
        <TextInput
          value={caption}
          onChangeText={setCaption}
          editable={!busy}
          maxLength={500}
          multiline
          placeholder="Say something about it"
          placeholderTextColor={color.outline}
          accessibilityLabel="Caption"
          style={styles.input}
          testID="record-video-caption"
        />
        <RightsFields value={rights} onChange={(next) => { setRights(next); setMissing(null); }} disabled={busy} error={missing} testID="record-video-rights" />
        {busy ? <UploadBar progress={progress} testID="record-video-progress" /> : null}
        {error ? <AppText variant="caption" tone="error" accessibilityRole="alert" testID="record-video-error">{uploadMessage(error)}</AppText> : null}
      </ScrollView>
      <Button label={error && !needsAnotherFile(error) ? "Try again" : "Post video"} icon="send" fullWidth loading={busy} disabled={needsAnotherFile(error)} onPress={() => void post()} testID="record-video-post" />
      <Button label="Back to recording" variant="ghost" fullWidth disabled={busy} onPress={onCancel} testID="record-video-cancel" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: layout.gutter, gap: spacing.xs },
  scroll: { flex: 1 },
  form: { paddingVertical: spacing.lg, gap: spacing.md },
  file: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  fileText: { flex: 1, minWidth: 0 },
  input: { ...textStyles.body, minHeight: 88, padding: spacing.md, color: color.text, backgroundColor: color.panel, borderRadius: radius.md, textAlignVertical: "top" },
});
