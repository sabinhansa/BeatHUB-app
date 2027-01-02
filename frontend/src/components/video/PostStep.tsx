import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { Image, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BeatCover } from "@/src/components/feed/BeatCover";
import { UploadBar } from "@/src/components/media/UploadBar";
import { RightsFields } from "@/src/components/safety/RightsFields";
import { ListingArt } from "@/src/components/shop/common";
import { AppText, Button, Chip, FadeScroll, FooterBar, Header, ModalSheet, PressableScale } from "@/src/components/ui";
import { VideoOverlays } from "@/src/components/video/OverlayText";
import { priceLabel, TYPE_LABEL } from "@/src/data/shopPricing";
import type { BeatInfo } from "@/src/hooks/useBeatInfo";
import { needsAnotherFile, uploadMessage } from "@/src/repositories/mediaUploads";
import type { RightsForm } from "@/src/safety/rights";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";
import type { Listing } from "@/src/types";
import { addTag, MAX_CAPTION, suggestTags, VideoProject } from "@/src/video/edit";

interface PostStepProps {
  project: VideoProject;
  onChange: (next: VideoProject) => void;
  cover: string | null;
  beat: BeatInfo | null;
  /** The poster's own listings, one of which the video can sell. */
  listings: Listing[];
  rights: RightsForm;
  onRights: (next: RightsForm) => void;
  rightsIssue: string | null;
  /** 0 to 1 while the video is on its way. */
  progress: number | null;
  error: unknown;
  savingDraft: boolean;
  onPickBeat: () => void;
  onBack: () => void;
  onSaveDraft: () => void;
  onPost: () => void;
}

function LinkRow({ label, title, detail, art, onPress, hint, disabled, testID }: { label: string; title: string; detail?: string; art: React.ReactNode; onPress: () => void; hint?: string; disabled?: boolean; testID: string }) {
  return (
    <PressableScale onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={[label, title, detail].filter(Boolean).join(", ")} accessibilityHint={hint} style={styles.link} testID={testID}>
      <View style={styles.linkArt} accessible={false}>{art}</View>
      <View style={styles.linkText}>
        <AppText variant="meta" tone="secondary">{label}</AppText>
        <AppText variant="bodyStrong" numberOfLines={1}>{title}</AppText>
        {detail ? <AppText variant="meta" tone="secondary" numberOfLines={1}>{detail}</AppText> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={color.textSecondary} />
    </PressableScale>
  );
}

/** The last step: what the post says, what it sells, and Post. */
export function PostStep({ project, onChange, cover, beat, listings, rights, onRights, rightsIssue, progress, error, savingDraft, onPickBeat, onBack, onSaveDraft, onPost }: PostStepProps) {
  const insets = useSafeAreaInsets();
  const { caption, overlays, productId } = project;
  const [choosing, setChoosing] = useState(false);
  const busy = progress !== null;
  const tags = useMemo(() => suggestTags(beat?.post, caption), [beat?.post, caption]);
  const product = listings.find((listing) => listing.id === productId);
  const setCaption = (next: string) => onChange({ ...project, caption: next });
  const choose = (id: string | null) => {
    onChange({ ...project, productId: id });
    setChoosing(false);
  };

  return (
    <View style={styles.root} testID="video-post">
      <Header inset onBack={busy ? undefined : onBack} title="New post" />
      <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.head}>
          <View style={styles.cover} accessible accessibilityRole="image" accessibilityLabel="Cover of your video">
            {cover ? <Image source={{ uri: cover }} style={styles.fill} resizeMode="cover" /> : <Ionicons name="videocam" size={24} color={color.textSecondary} />}
            <VideoOverlays overlays={overlays} />
          </View>
          <View style={styles.captionWrap}>
            <TextInput
              value={caption}
              onChangeText={setCaption}
              editable={!busy}
              multiline
              maxLength={MAX_CAPTION}
              placeholder={beat ? "Say something about this beat" : "Say what you're promoting"}
              placeholderTextColor={color.outline}
              accessibilityLabel="Caption"
              style={styles.caption}
              testID="video-caption"
            />
            <AppText variant="meta" tone="muted" align="right">{`${caption.length}/${MAX_CAPTION}`}</AppText>
          </View>
        </View>

        {tags.length ? (
          <FadeScroll contentContainerStyle={styles.tags} keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.bleed}>
            {tags.map((tag) => <Chip key={tag} label={`#${tag}`} disabled={busy} onPress={() => setCaption(addTag(caption, tag))} testID={`video-tag-${tag}`} />)}
          </FadeScroll>
        ) : null}

        <View style={styles.links}>
          <LinkRow
            label="Beat"
            title={beat ? beat.title : "Tag a beat"}
            detail={beat ? beat.creator : "People can open, save and license it"}
            art={beat ? <BeatCover id={beat.id} post={beat.post} /> : <Ionicons name="musical-notes-outline" size={22} color={color.text} />}
            onPress={onPickBeat}
            hint={beat ? "Changes the beat" : undefined}
            disabled={busy}
            testID="video-post-beat"
          />
          {listings.length ? (
            <LinkRow
              label="Product"
              title={product ? product.title : "Link something from your Shop"}
              detail={product ? `${TYPE_LABEL[product.type]} · ${priceLabel(product)}` : "Shows a buy button on the video"}
              art={product ? <ListingArt artwork={product.artwork} type={product.type} size={44} /> : <Ionicons name="pricetag-outline" size={22} color={color.text} />}
              onPress={() => setChoosing(true)}
              disabled={busy}
              testID="video-post-product"
            />
          ) : null}
        </View>

        <RightsFields value={rights} onChange={onRights} disabled={busy} error={rightsIssue} testID="video-rights" />
      </KeyboardAwareScrollView>

      <FooterBar style={{ paddingBottom: insets.bottom + spacing.sm }}>
        <View style={styles.footer}>
          {busy ? <UploadBar progress={progress} testID="video-progress" /> : null}
          {error ? <AppText variant="caption" tone="error" accessibilityRole="alert" testID="video-post-error">{uploadMessage(error)}</AppText> : null}
          <View style={styles.actions}>
            <View style={styles.action}><Button label="Save draft" variant="secondary" fullWidth loading={savingDraft} disabled={busy} onPress={onSaveDraft} testID="video-save-draft" /></View>
            <View style={styles.action}><Button label={error && !needsAnotherFile(error) ? "Try again" : "Post"} icon="send" fullWidth loading={busy} disabled={needsAnotherFile(error) || savingDraft} onPress={onPost} testID="video-post-button" /></View>
          </View>
        </View>
      </FooterBar>

      <ModalSheet visible={choosing} onRequestClose={() => setChoosing(false)} label="Link a product" testID="video-products">
        <ScrollView style={styles.products}>
          {listings.map((listing) => (
            <PressableScale key={listing.id} onPress={() => choose(listing.id)} accessibilityRole="radio" accessibilityLabel={`${listing.title}, ${TYPE_LABEL[listing.type]}, ${priceLabel(listing)}`} accessibilityState={{ checked: listing.id === productId }} style={styles.product} testID={`video-product-${listing.id}`}>
              <ListingArt artwork={listing.artwork} type={listing.type} size={44} />
              <View style={styles.linkText}>
                <AppText variant="bodyStrong" numberOfLines={1}>{listing.title}</AppText>
                <AppText variant="meta" tone="secondary">{`${TYPE_LABEL[listing.type]} · ${priceLabel(listing)}`}</AppText>
              </View>
              {listing.id === productId ? <Ionicons name="checkmark" size={20} color={color.primary} /> : null}
            </PressableScale>
          ))}
        </ScrollView>
        {productId ? <View style={styles.clear}><Button label="Don't link anything" variant="ghost" onPress={() => choose(null)} testID="video-product-none" /></View> : null}
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  content: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing["2xl"], gap: spacing.lg },
  head: { flexDirection: "row", gap: spacing.md },
  cover: { width: 96, height: 160, borderRadius: radius.md, overflow: "hidden", backgroundColor: color.panel, alignItems: "center", justifyContent: "center" },
  fill: { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" },
  captionWrap: { flex: 1, minWidth: 0 },
  caption: { ...textStyles.body, flex: 1, minHeight: 136, padding: 0, color: color.text, textAlignVertical: "top" },
  bleed: { marginHorizontal: -layout.gutter },
  tags: { gap: spacing.sm, paddingHorizontal: layout.gutter, paddingVertical: spacing.xs },
  links: { gap: spacing.sm },
  link: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.sm, minHeight: 64, borderRadius: radius.lg, backgroundColor: color.panel },
  linkArt: { width: 44, height: 44, borderRadius: radius.md, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: color.raised },
  linkText: { flex: 1, minWidth: 0 },
  footer: { gap: spacing.sm },
  actions: { flexDirection: "row", gap: spacing.sm },
  action: { flex: 1 },
  products: { flexGrow: 0 },
  product: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 60, paddingHorizontal: layout.gutter },
  clear: { alignItems: "center", paddingTop: spacing.sm },
});
