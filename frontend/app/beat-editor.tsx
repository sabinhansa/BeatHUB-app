import { Href, Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";

import { RouteRecovery } from "@/src/components/navigation/RouteRecovery";
import { ARTWORK_LOOKS } from "@/src/components/feed/FeedArtwork";
import { BeatThumb, COVER_PREFIX } from "@/src/components/producer/BeatThumb";
import { FormField } from "@/src/components/producer/FormField";
import { LicenseEditor, LicenseOptions } from "@/src/components/shop/LicenseEditor";
import { useToast } from "@/src/components/ToastProvider";
import { defaultLicenseTiers } from "@/src/data/shopPricing";
import type { LicenseTier } from "@/src/types/shop";
import { AppText, Button, Chip, Header, LoadingState } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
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
          <View style={styles.half}><FormField label="Key" value={form.key} onChange={(value) => update("key", value)} placeholder="F# minor" testID="editor-key" /></View>
        </View>

        <View style={styles.group}>
          <AppText variant="meta" tone="secondary">Genre</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Genre">
            {GENRES.map((genre) => (
              <Chip key={genre} label={genre} role="radio" selected={form.genre === genre} onPress={() => update("genre", form.genre === genre ? "" : genre)} testID={`editor-genre-${genre}`} />
            ))}
          </ScrollView>
        </View>

        <FormField label="Mood" value={form.mood} onChange={(value) => update("mood", value)} placeholder="Dark, energetic" testID="editor-mood" />
        <FormField label="Tags" value={form.tags} onChange={(value) => update("tags", value)} placeholder="808 nightdrive hard" testID="editor-tags" />

        <View style={styles.rule} />
        <AppText variant="heading">Sound and cover</AppText>
        <View style={styles.group}>
          <AppText variant="meta" tone="secondary">Cover</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.covers} accessibilityRole="radiogroup" accessibilityLabel="Cover">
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
          </ScrollView>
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
          <View style={styles.rule} />
          <AppText variant="heading">Pricing and licenses</AppText>
          <AppText variant="caption" tone="secondary" style={styles.pricingText}>Pick the licenses people can buy when this beat goes on sale in the Shop.</AppText>
          <LicenseEditor tiers={tiers} onChange={setTiers} options={licenseOptions} onOptionsChange={setLicenseOptions} />
        </View>

        {failed ? (
          <View accessibilityRole="alert" testID="editor-save-error">
            <AppText variant="caption" tone="error">Could not save the draft. Try again.</AppText>
          </View>
        ) : null}
      </KeyboardAwareScrollView>
      <View style={styles.footer}>
        <Button label="Save beat draft" icon="save-outline" fullWidth loading={saving} onPress={() => void save()} testID="editor-save" />
      </View>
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
  pricing: { gap: spacing.md, marginTop: spacing.sm },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: color.divider },
  pricingSlot: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: color.panel },
  pricingText: { flex: 1 },
  footer: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.sm },
});
