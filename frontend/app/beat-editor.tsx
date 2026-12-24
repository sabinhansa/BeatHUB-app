import { Href, Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";

import { RouteRecovery } from "@/src/components/navigation/RouteRecovery";
import { ARTWORK_LOOKS } from "@/src/components/feed/FeedArtwork";
import { UploadBar } from "@/src/components/media/UploadBar";
import { BeatFiles, BeatMediaFields, NO_FILES } from "@/src/components/producer/BeatMediaFields";
import { usePostBeat } from "@/src/components/producer/usePostBeat";
import { BeatThumb, COVER_PREFIX } from "@/src/components/producer/BeatThumb";
import { FormField } from "@/src/components/producer/FormField";
import { RightsFields } from "@/src/components/safety/RightsFields";
import { LicenseEditor, LicenseOptions } from "@/src/components/shop/LicenseEditor";
import { Toggle } from "@/src/components/shop/common";
import { useToast } from "@/src/components/ToastProvider";
import { defaultLicenseTiers, validateTiers } from "@/src/data/shopPricing";
import type { LicenseTier } from "@/src/types/shop";
import { AppText, Button, Chip, FadeScroll, Header, LoadingState, FooterBar } from "@/src/components/ui";
import { beatRoute, ROUTES } from "@/src/navigation/routes";
import { EMPTY_RIGHTS, rightsIssue, toDeclaration } from "@/src/safety/rights";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { BeatDraftInput } from "@/src/types";
import { color, layout, radius, spacing } from "@/src/theme";
import { BeatValidationErrors, validateBeatDraft } from "@/src/validation/beat";

const GENRES = ["Trap", "Drill", "R&B", "Pop", "Rage", "Afrobeats", "Boom Bap", "Hyperpop"];
const PREVIEW_PREFIX = "bundled://preview/";
export const PREVIEW_LOOPS = [
  { id: "night-drive", label: "Night drive" },
  { id: "slow-burn", label: "Slow burn" },
  { id: "hard-808", label: "Hard 808" },
] as const;
const EMPTY_FORM: BeatDraftInput = {
  title: "", genre: "", mood: "", bpm: "", key: "", tags: "", description: "", price: "",
  licenseType: "Premium Lease", coverAdded: false, audioAdded: false, rightsConfirmed: false,
};

/** Compact Beat Editor, pushed from the Create menu or a Profile draft. Without `id` it starts a draft; with one it edits that beat. */
export default function BeatEditor() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { showToast } = useToast();
  const { ready: sessionReady, user } = useApp();
  const { ready, getBeat, upsertBeat, track } = useData();
  const existing = id ? getBeat(id) : undefined;
  const initializedId = useRef<string | null>(null);
  const [form, setForm] = useState<BeatDraftInput>(EMPTY_FORM);
  const [errors, setErrors] = useState<BeatValidationErrors>({});
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tiers, setTiers] = useState<LicenseTier[]>(defaultLicenseTiers);
  // Matches the default tiers: exclusive starts off, so offers on it start off too.
  const [licenseOptions, setLicenseOptions] = useState<LicenseOptions>({ freeDownload: false, offersEnabled: false, bulkDeal: true, exclusiveAvailable: false });

  useEffect(() => {
    if (!existing || initializedId.current === existing.id) return;
    initializedId.current = existing.id;
    setForm({
      title: existing.title,
      genre: existing.genre === "Unspecified" ? "" : existing.genre,
      mood: existing.mood === "Unspecified" ? "" : existing.mood,
      bpm: String(existing.bpm || ""),
      key: existing.key,
      tags: existing.tags.join(" "),
      description: existing.description,
      price: String(existing.price),
      licenseType: existing.licenseType,
      coverAdded: Boolean(existing.coverUrl),
      audioAdded: Boolean(existing.previewUrl),
      rightsConfirmed: true,
      coverUrl: existing.coverUrl,
      previewUrl: existing.previewUrl,
    });
  }, [existing]);

  // Live sessions upload the beat's real files and post it. Fixtures keep bundled stand-ins.
  const poster = usePostBeat();
  const [files, setFiles] = useState<BeatFiles>(NO_FILES);
  const [selling, setSelling] = useState(false);
  const [rights, setRights] = useState(EMPTY_RIGHTS);
  const [rightsError, setRightsError] = useState<string | null>(null);

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistProfile as Href));
  if (sessionReady && !user) return <Redirect href={ROUTES.welcome} />;
  if (!ready || !sessionReady) return <LoadingState label="Opening editor…" />;
  if (id && (!existing || existing.producerId !== user?.id)) {
    return <RouteRecovery title="Beat not found" message="It may have been removed." testID="editor-not-found" />;
  }

  const update = <Key extends keyof BeatDraftInput>(key: Key, value: BeatDraftInput[Key]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  };

  const save = async () => {
    const found = validateBeatDraft(form, false);
    setErrors(found);
    setFailed(false);
    if (Object.values(found).some(Boolean)) return;
    setSaving(true);
    try {
      const beat = await upsertBeat(form, false, existing?.id);
      track("beat_submission_created", { beatId: beat.id, draft: true, editing: Boolean(existing) });
      showToast("Draft saved.", "success");
      back();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const post = async () => {
    const found = validateBeatDraft({ ...form, coverAdded: true, audioAdded: files.sound !== null, rightsConfirmed: true }, true);
    const missing = rightsIssue(rights);
    setErrors(found);
    setRightsError(missing);
    setFailed(false);
    if (missing || Object.values(found).some(Boolean)) return;
    const result = await poster.post(form, files, selling ? { licenses: tiers, options: licenseOptions } : null, toDeclaration(rights));
    if (!result) return;
    track("beat_submission_created", { beatId: result.id, draft: false, editing: Boolean(existing) });
    showToast(selling ? "Your beat is live and in the Shop." : "Your beat is live.", "success");
    router.replace(beatRoute(result.id) as Href);
  };
  const posting = poster.progress !== null;
  const priceIssue = selling ? validateTiers(tiers)[0] : undefined;

  const coverIndex = form.coverUrl?.startsWith(COVER_PREFIX) ? Number(form.coverUrl.slice(COVER_PREFIX.length)) : -1;
  const previewId = form.previewUrl?.startsWith(PREVIEW_PREFIX) ? form.previewUrl.slice(PREVIEW_PREFIX.length) : "";

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]} testID="beat-editor">
      <Header title={existing ? "Edit beat" : "New beat"} onBack={back} />
      <KeyboardAwareScrollView bottomOffset={64} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <AppText variant="heading">Details</AppText>
        <FormField label="Title" value={form.title} onChange={(value) => update("title", value)} placeholder="Phantom Limb" error={errors.title} testID="editor-title" />
        <View style={styles.pair}>
          <View style={styles.half}><FormField label="BPM" value={form.bpm} onChange={(value) => update("bpm", value)} placeholder="140" keyboard="number-pad" maxLength={3} error={errors.bpm} testID="editor-bpm" /></View>
          <View style={styles.half}><FormField label="Key" value={form.key} onChange={(value) => update("key", value)} placeholder="F# minor" error={errors.key} testID="editor-key" /></View>
        </View>

        <View style={styles.group}>
          <AppText variant="meta" tone="secondary">Genre</AppText>
          <FadeScroll contentContainerStyle={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Genre">
            {GENRES.map((genre) => (
              <Chip key={genre} label={genre} role="radio" selected={form.genre === genre} onPress={() => update("genre", form.genre === genre ? "" : genre)} testID={`editor-genre-${genre}`} />
            ))}
          </FadeScroll>
          {errors.genre ? <AppText variant="meta" tone="error" accessibilityRole="alert">{errors.genre}</AppText> : null}
        </View>

        <FormField label="Mood" value={form.mood} onChange={(value) => update("mood", value)} placeholder="Dark, energetic" error={errors.mood} testID="editor-mood" />
        <FormField label="Tags" value={form.tags} onChange={(value) => update("tags", value)} placeholder="808 nightdrive hard" testID="editor-tags" />

        <AppText variant="heading" style={styles.sectionHead}>Sound and cover</AppText>
        {poster.available ? (
          <>
            <BeatMediaFields value={files} onChange={(next) => { setFiles((current) => ({ ...current, ...next })); if (next.sound) setErrors((current) => ({ ...current, audioAdded: undefined })); }} disabled={posting} error={errors.audioAdded && "Add your beat first."} />
            <FormField label="Caption" value={form.description} onChange={(value) => update("description", value)} placeholder="Say something about it" multiline maxLength={500} testID="editor-caption" />
            <Toggle label="Sell it in the Shop" hint="Pick the licenses people can buy" value={selling} onChange={setSelling} disabled={posting} testID="editor-sell" />
            {selling ? <LicenseEditor tiers={tiers} onChange={setTiers} options={licenseOptions} onOptionsChange={setLicenseOptions} /> : null}
            <RightsFields value={rights} onChange={(next) => { setRights(next); setRightsError(null); }} disabled={posting} error={rightsError} testID="editor-rights" />
          </>
        ) : (
          <>
          <View style={styles.group}>
            <AppText variant="meta" tone="secondary">Cover</AppText>
            <FadeScroll contentContainerStyle={styles.covers} accessibilityRole="radiogroup" accessibilityLabel="Cover">
              {ARTWORK_LOOKS.map((look, index) => (
                <Pressable
                  key={index}
                  onPress={() => setForm((current) => ({ ...current, coverAdded: true, coverUrl: `${COVER_PREFIX}${index}` }))}
                  accessibilityRole="radio"
                  accessibilityLabel={`Cover ${index + 1}`}
                  accessibilityState={{ checked: coverIndex === index }}
                  style={[styles.cover, coverIndex === index && styles.coverOn]}
                  testID={`editor-cover-${index}`}
                >
                  <BeatThumb look={look} size={44} />
                </Pressable>
              ))}
            </FadeScroll>
          </View>

          <View style={styles.group}>
            <AppText variant="meta" tone="secondary">Preview</AppText>
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Preview">
              {PREVIEW_LOOPS.map((loop) => (
                <Chip
                  key={loop.id}
                  label={loop.label}
                  icon={previewId === loop.id ? "checkmark" : "musical-note-outline"}
                  role="radio"
                  selected={previewId === loop.id}
                  onPress={() => setForm((current) => ({ ...current, audioAdded: true, previewUrl: `${PREVIEW_PREFIX}${loop.id}` }))}
                  testID={`editor-preview-${loop.id}`}
                />
              ))}
            </View>
          </View>

          <View style={styles.pricing} testID="editor-pricing">
            <AppText variant="heading">Pricing and licenses</AppText>
            <AppText variant="caption" tone="secondary" style={styles.pricingText}>Pick the licenses people can buy when this beat goes on sale in the Shop.</AppText>
            <LicenseEditor tiers={tiers} onChange={setTiers} options={licenseOptions} onOptionsChange={setLicenseOptions} />
          </View>
          </>
        )}

        {failed ? (
          <View accessibilityRole="alert" testID="editor-save-error">
            <AppText variant="caption" tone="error">Could not save the draft. Try again.</AppText>
          </View>
        ) : null}
      </KeyboardAwareScrollView>
      <FooterBar style={styles.footer}>
        {poster.available ? (
          <>
            {poster.progress === null ? null : <UploadBar progress={poster.progress} testID="editor-progress" />}
            {poster.error ? <AppText variant="caption" tone="error" accessibilityRole="alert" testID="editor-post-error">{poster.error}</AppText> : null}
            <Button label={poster.error ? "Try again" : "Post beat"} icon="send" fullWidth loading={posting} disabled={Boolean(priceIssue) || saving} onPress={() => void post()} testID="editor-post" />
            <Button label="Save details as a draft" variant="ghost" fullWidth loading={saving} disabled={posting} onPress={() => void save()} testID="editor-save" />
          </>
        ) : (
          <Button label="Save beat draft" icon="save-outline" fullWidth loading={saving} onPress={() => void save()} testID="editor-save" />
        )}
      </FooterBar>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  content: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.md },
  pair: { flexDirection: "row", gap: spacing.md },
  half: { flex: 1 },
  group: { gap: spacing.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  covers: { flexDirection: "row", gap: spacing.sm },
  cover: { padding: 2, borderRadius: 10, borderWidth: 2, borderColor: color.transparent, minWidth: layout.minTouch, minHeight: layout.minTouch },
  coverOn: { borderColor: color.primary },
  sectionHead: { marginTop: spacing.lg },
  pricing: { gap: spacing.md, marginTop: spacing.lg },
  pricingSlot: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: color.panel },
  pricingText: { flex: 1 },
  footer: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.sm, gap: spacing.xs },
});
