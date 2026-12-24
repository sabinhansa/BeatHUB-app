import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { UploadBar } from "@/src/components/media/UploadBar";
import { PressableScale } from "@/src/components/shop/common";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button } from "@/src/components/ui";
import type { FileKind, ListingFile } from "@/src/contracts/commerce";
import { paymentError } from "@/src/data/commerceText";
import { fileSize, pickSound } from "@/src/media/files";
import { MediaUploadError, uploadMessage } from "@/src/repositories/mediaUploads";
import { useData } from "@/src/store/DataContext";
import { neededFiles } from "@/src/store/useLiveCommerce";
import { color, layout, radius, spacing } from "@/src/theme";
import type { Listing } from "@/src/types/shop";

const LABEL: Record<FileKind, { name: string; hint: string }> = {
  MP3: { name: "MP3", hint: "Untagged MP3" },
  WAV: { name: "WAV", hint: "Untagged WAV" },
  Stems: { name: "Stems", hint: "ZIP with the trackouts" },
  Tagged: { name: "Free download", hint: "MP3 with your tag" },
  Package: { name: "Files", hint: "What buyers download" },
};

/** On your own listing: the full files buyers get, and what is still missing before it can sell. */
export function ListingFiles({ listing }: { listing: Listing }) {
  const { commerce, media } = useData();
  const { showToast } = useToast();
  const [files, setFiles] = useState<ListingFile[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [upload, setUpload] = useState<{ kind: FileKind; progress: number } | null>(null);
  const needed = neededFiles(listing);

  const readFiles = commerce?.listFiles;
  const load = useCallback(async () => {
    setFailed(false);
    try {
      setFiles((await readFiles?.(listing.id)) ?? []);
    } catch {
      setFailed(true);
    }
  }, [listing.id, readFiles]);
  useEffect(() => { void load(); }, [load]);

  const pick = async (kind: FileKind) => {
    if (!commerce || !media || upload) return;
    try {
      const file = await pickSound({ zip: kind === "Stems" || (kind === "Package" && listing.type !== "loop" && listing.type !== "acapella") });
      if (!file) return;
      setUpload({ kind, progress: 0 });
      const { master } = await media.upload("master", file, { previewStartSec: 0, previewLengthSec: 15 }, (progress) => setUpload({ kind, progress }));
      setFiles(await commerce.attachFile(listing.id, kind, { path: master.path, name: file.name }));
      showToast("Saved for your buyers", "success");
    } catch (cause) {
      showToast(cause instanceof MediaUploadError ? uploadMessage(cause) : paymentError(cause), "error");
    }
    setUpload(null);
  };

  if (needed.length === 0) return null;
  const missing = files ? needed.filter((kind) => !files.some((file) => file.kind === kind)) : [];
  return (
    <View style={styles.wrap} testID="listing-files">
      <AppText variant="heading">Files for buyers</AppText>
      {failed ? <Button label="Couldn't load the files. Try again" variant="link" onPress={() => void load()} /> : null}
      {missing.length > 0 ? <AppText variant="meta" tone="secondary">People can&apos;t buy an option until its files are here.</AppText> : null}
      {files && needed.map((kind) => {
        const file = files.find((entry) => entry.kind === kind);
        const { name, hint } = LABEL[kind];
        return (
          <PressableScale
            key={kind}
            onPress={() => void pick(kind)}
            disabled={Boolean(upload)}
            accessibilityRole="button"
            accessibilityLabel={file ? `Replace ${name}, ${file.name}` : `Add ${name}, missing`}
            style={styles.row}
            testID={`listing-file-${kind}`}
          >
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{name}</AppText>
              {upload?.kind === kind ? <UploadBar progress={upload.progress} /> : (
                <AppText variant="meta" tone="secondary" numberOfLines={1}>{file ? `${file.name}  ·  ${fileSize(file.bytes)}` : hint}</AppText>
              )}
            </View>
            <Ionicons name={file ? "checkmark-circle" : "cloud-upload-outline"} size={22} color={file ? color.primary : color.text} />
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, marginHorizontal: layout.gutter },
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
});
