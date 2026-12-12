import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { haptic, ListingArt, PressableScale, Toggle, TYPE_ICON } from "@/src/components/shop/common";
import { LicenseEditor, LicenseOptions, PriceInput } from "@/src/components/shop/LicenseEditor";
import { useStopPreviewOnBlur } from "@/src/components/shop/preview";
import { PreviewWindowEditor } from "@/src/components/shop/PreviewWindowEditor";
import { AUDIO, mediaById, type MediaAsset } from "@/src/media/catalog";
import { useShopRoutes } from "@/src/components/shop/routes";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button, Chip, IconButton } from "@/src/components/ui";
import { artworkFor, SHOP_GENRES, SHOP_MOODS } from "@/src/data/shopFixtures";
import { DEFAULT_PREVIEW_LENGTH, defaultLicenseTiers, defaultPreviewStart, defaultServicePackages, formatPrice, parsePrice, TYPE_LABEL, validateTiers } from "@/src/data/shopPricing";
import { duration, easing, useCrossfade, usePulse } from "@/src/motion";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";
import type { ListingDraft, ListingType, ServicePackage } from "@/src/types/shop";

const TYPES: { type: ListingType; hint: string }[] = [
  { type: "beat", hint: "Lease it with license tiers" },
  { type: "drum_kit", hint: "One shots, 808s, loops" },
  { type: "sample_pack", hint: "Melodies and compositions" },
  { type: "loop", hint: "A single loop or stem" },
  { type: "acapella", hint: "Vocals ready to produce on" },
  { type: "midi_kit", hint: "Chords and melodies as MIDI" },
  { type: "preset", hint: "Synth banks and presets" },
  { type: "service", hint: "Mixing, mastering, custom work" },
];

const STEPS = ["Type", "Details", "Look", "Price"] as const;
const ARTWORKS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => artworkFor(i));
const FILES: Record<ListingType, { name: string; size: string }> = {
  beat: { name: "untitled_master.wav", size: "48 MB" },
  acapella: { name: "lead_vocal_dry.wav", size: "62 MB" },
  loop: { name: "loop_140bpm.wav", size: "9 MB" },
  sample_pack: { name: "sample_pack.zip", size: "380 MB" },
  drum_kit: { name: "drum_kit.zip", size: "240 MB" },
  midi_kit: { name: "midi_kit.zip", size: "2 MB" },
  preset: { name: "preset_bank.zip", size: "16 MB" },
  service: { name: "portfolio_reel.mp3", size: "11 MB" },
};

/** The picker is simulated: each type stands in one of the owner's beats as the picked file. */
const FILE_AUDIO: Record<ListingType, MediaAsset> = {
  beat: AUDIO.george,
  acapella: AUDIO.swagItOut,
  loop: AUDIO.stepTeam141,
  sample_pack: AUDIO.doamnaDiriginta,
  drum_kit: AUDIO.veryMuchBass,
  midi_kit: AUDIO.darkForest,
  preset: AUDIO.contagious,
  service: AUDIO.george,
};

const blank = (): ListingDraft => ({
  type: "beat", title: "", fileName: null, tags: "", bpm: "", musicalKey: "", genre: "", mood: "", description: "",
  artwork: ARTWORKS[0], previewStart: 30, previewLengthSec: DEFAULT_PREVIEW_LENGTH, audioId: AUDIO.george.id, licenses: defaultLicenseTiers(), price: "", packages: defaultServicePackages(),
  freeDownload: false, offersEnabled: false, bulkDeal: false, exclusiveAvailable: false,
});

/** Post to Shop: pick a type, add the file and details, choose a look, set prices, publish. */
export default function PostToShop() {
  const router = useRouter();
  const routes = useShopRoutes();
  const { publishListing } = useData();
  const { showToast } = useToast();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<ListingDraft>(blank);
  const [publishing, setPublishing] = useState(false);
  const success = usePulse(1.06);
  const set = (patch: Partial<ListingDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const draftAudio = (draft.audioId ? mediaById(draft.audioId) : undefined) ?? FILE_AUDIO[draft.type];
  useStopPreviewOnBlur();

  const audio = draft.type !== "service" && draft.type !== "midi_kit" && draft.type !== "preset" && draft.type !== "drum_kit" && draft.type !== "sample_pack";
  const detailsOk = draft.title.trim().length > 0 && (draft.fileName !== null || draft.type === "service") && draft.genre !== "";
  const priceIssues = draft.type === "beat" ? validateTiers(draft.licenses) : draft.type === "service" ? draft.packages.filter((p) => p.priceCents <= 0).map((p) => `Set a price for ${p.name}.`) : !draft.freeDownload && !parsePrice(draft.price) ? ["Set a price or make it a free download."] : [];
  const canContinue = step === 0 || (step === 1 ? detailsOk : step === 2 ? true : priceIssues.length === 0);

  const back = () => {
    if (step > 0) return setStep(step - 1);
    if (router.canGoBack()) router.back();
    else router.replace(routes.home);
  };

  const publish = async () => {
    setPublishing(true);
    try {
      const listing = await publishListing(draft);
      success.pulse();
      showToast("Live in the Shop", "success");
      setTimeout(() => router.replace(routes.listing(listing.id)), duration.pulse);
    } catch {
      setPublishing(false);
      showToast("Could not publish. Your draft is still here.", "error");
    }
  };

  const next = () => {
    haptic();
    if (step < STEPS.length - 1) setStep(step + 1);
    else void publish();
  };

  const fraction = useSharedValue(1 / STEPS.length);
  useEffect(() => {
    fraction.value = withTiming((step + 1) / STEPS.length, { duration: duration.base, easing: easing.move });
  }, [fraction, step]);
  const bar = useAnimatedStyle(() => ({ width: `${fraction.value * 100}%` }));

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="shop-post-flow">
      <View style={styles.header}>
        <IconButton icon={step === 0 ? "close" : "chevron-back"} size={layout.headerIcon} label={step === 0 ? "Close" : "Back"} onPress={back} testID="post-back" />
        <AppText variant="title" style={styles.flex} numberOfLines={1}>{step === 0 ? "Post to Shop" : `${TYPE_LABEL[draft.type]}: ${STEPS[step].toLowerCase()}`}</AppText>
        <AppText variant="meta" tone="secondary" style={styles.stepCount}>{step + 1} of {STEPS.length}</AppText>
      </View>
      <View style={styles.progress} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: STEPS.length, now: step + 1 }}>
        <Animated.View style={[styles.progressFill, bar]} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Animated.View key={step} entering={FadeIn.duration(duration.base).easing(easing.enter)} style={styles.stepBody}>
            {step === 0 ? (
              <View style={styles.types} accessibilityRole="radiogroup" accessibilityLabel="What are you selling?">
                <AppText variant="body" tone="secondary">What are you selling?</AppText>
                {TYPES.map(({ type, hint }) => (
                  <PressableScale
                    key={type}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: draft.type === type }}
                    accessibilityLabel={`${TYPE_LABEL[type]}. ${hint}`}
                    onPress={() => { haptic(); set(typeDefaults(type)); setStep(1); }}
                    style={[styles.typeRow, draft.type === type && styles.typeRowOn]}
                    testID={`post-type-${type}`}
                  >
                    <View style={styles.typeIcon}><MaterialCommunityIcons name={TYPE_ICON[type]} size={22} color={color.primary} /></View>
                    <View style={styles.flex}>
                      <AppText variant="bodyStrong">{TYPE_LABEL[type]}</AppText>
                      <AppText variant="meta" tone="secondary">{hint}</AppText>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={color.outline} />
                  </PressableScale>
                ))}
              </View>
            ) : step === 1 ? (
              <>
                <FilePick type={draft.type} fileName={draft.fileName} onPick={() => set({ fileName: FILES[draft.type].name })} />
                <Field label="Title" value={draft.title} onChange={(title) => set({ title })} placeholder={draft.type === "service" ? "Mixing and mastering" : "Name it"} testID="post-title" />
                {audio || draft.type === "beat" ? (
                  <View style={styles.pair}>
                    <Field label="BPM" value={draft.bpm} onChange={(bpm) => set({ bpm })} placeholder="140" numeric style={styles.flex} testID="post-bpm" />
                    <Field label="Key" value={draft.musicalKey} onChange={(musicalKey) => set({ musicalKey })} placeholder="F minor" style={styles.flex} testID="post-key" />
                  </View>
                ) : null}
                <ChipGroup label="Genre" options={[...SHOP_GENRES]} value={draft.genre} onChange={(genre) => set({ genre })} />
                <ChipGroup label="Mood" options={[...SHOP_MOODS]} value={draft.mood} onChange={(mood) => set({ mood })} />
                <Field label="Tags" value={draft.tags} onChange={(tags) => set({ tags })} placeholder="808s, dark, night" hint="Separate with commas or spaces" testID="post-tags" />
              </>
            ) : step === 2 ? (
              <>
                <View style={styles.group}>
                  <AppText variant="bodyStrong">Artwork</AppText>
                  <View style={styles.lookRow}>
                    <ListingArt artwork={draft.artwork} type={draft.type} size={112} rounded={radius.lg} />
                    <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Artwork colour">
                      {ARTWORKS.map((a, i) => {
                        const on = a.color === draft.artwork.color && a.motif === draft.artwork.motif;
                        return (
                          <Pressable key={i} onPress={() => { haptic(); set({ artwork: a }); }} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`Artwork ${i + 1}`} style={styles.swatchTarget}>
                            <View style={[styles.swatch, { backgroundColor: a.color }, on && styles.swatchOn]}>
                              {on ? <Ionicons name="checkmark" size={16} color={a.ink} /> : null}
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </View>
                {draft.type !== "service" ? (
                  <PreviewWindowEditor
                    audio={draftAudio}
                    startSec={draft.previewStart}
                    lengthSec={draft.previewLengthSec ?? DEFAULT_PREVIEW_LENGTH}
                    onChange={({ startSec, lengthSec }) => set({ previewStart: startSec, previewLengthSec: lengthSec, audioId: draftAudio.id })}
                    testID="post-preview-window"
                  />
                ) : null}
                <Field label="Description" value={draft.description} onChange={(description) => set({ description })} placeholder="What makes it good to work with" multiline testID="post-description" />
              </>
            ) : (
              <>
                {draft.type === "beat" ? (
                  <LicenseEditor
                    tiers={draft.licenses}
                    onChange={(licenses) => set({ licenses })}
                    options={{ freeDownload: draft.freeDownload, offersEnabled: draft.offersEnabled, bulkDeal: draft.bulkDeal, exclusiveAvailable: draft.exclusiveAvailable }}
                    onOptionsChange={(o: LicenseOptions) => set(o)}
                  />
                ) : draft.type === "service" ? (
                  <PackagesEditor packages={draft.packages} onChange={(packages) => set({ packages })} />
                ) : (
                  <View style={styles.group}>
                    <View style={styles.priceRow}>
                      <View style={styles.flex}>
                        <AppText variant="bodyStrong">Price</AppText>
                        <AppText variant="meta" tone="secondary">One price, royalty free for buyers</AppText>
                      </View>
                      <PriceInput cents={parsePrice(draft.price) ?? 0} label="Price" disabled={draft.freeDownload} onChange={(c) => set({ price: (c / 100).toFixed(2) })} testID="post-price" />
                    </View>
                    <OptionToggles draft={draft} set={set} />
                  </View>
                )}
                {draft.type === "service" ? <OptionToggles draft={draft} set={set} bulkOnly /> : null}
                {/* Guidance, not an error: Publish stays disabled until the price is set. */}
                {priceIssues.length && draft.type !== "beat" ? <AppText variant="meta" tone="secondary">{priceIssues[0]}</AppText> : null}
              </>
            )}
          </Animated.View>
        </ScrollView>

        {step > 0 ? (
          <Animated.View style={[styles.footer, success.style]}>
            <Button
              label={step === STEPS.length - 1 ? "Publish to Shop" : "Continue"}
              icon={step === STEPS.length - 1 ? "rocket-outline" : undefined}
              fullWidth
              disabled={!canContinue}
              loading={publishing}
              onPress={next}
              testID="post-next"
            />
          </Animated.View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Picking a type resets the file and fits the preview window to that type's stand-in track. */
function typeDefaults(type: ListingType): Partial<ListingDraft> {
  const audio = FILE_AUDIO[type];
  const lengthSec = Math.min(DEFAULT_PREVIEW_LENGTH, Math.floor(audio.durationSec));
  return { type, fileName: null, audioId: audio.id, previewLengthSec: lengthSec, previewStart: defaultPreviewStart(audio.durationSec, lengthSec) };
}

function OptionToggles({ draft, set, bulkOnly }: { draft: ListingDraft; set: (p: Partial<ListingDraft>) => void; bulkOnly?: boolean }) {
  return (
    <View style={styles.toggles}>
      {!bulkOnly ? <Toggle label="Free download" hint="Anyone can download it for free" value={draft.freeDownload} onChange={(freeDownload) => set({ freeDownload })} testID="post-free" /> : null}
      <Toggle label="Buy 2 get 1 free" hint="Applies across everything you sell" value={draft.bulkDeal} onChange={(bulkDeal) => set({ bulkDeal })} testID="post-bulk" />
    </View>
  );
}

function PackagesEditor({ packages, onChange }: { packages: ServicePackage[]; onChange: (p: ServicePackage[]) => void }) {
  const patch = (id: string, next: Partial<ServicePackage>) => onChange(packages.map((p) => (p.id === id ? { ...p, ...next } : p)));
  return (
    <View style={styles.group}>
      {packages.map((p) => (
        <View key={p.id} style={styles.pkg}>
          <View style={styles.priceRow}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{p.name}</AppText>
              <AppText variant="meta" tone="secondary" numberOfLines={1}>{p.includes.join(", ")}</AppText>
            </View>
            <PriceInput cents={p.priceCents} label={`${p.name} price`} onChange={(priceCents) => patch(p.id, { priceCents })} />
          </View>
          <View style={styles.wrap}>
            {[1, 2, 3, 5, 7].map((d) => (
              <Chip key={d} label={`${d} ${d === 1 ? "day" : "days"}`} role="radio" selected={p.deliveryDays === d} onPress={() => patch(p.id, { deliveryDays: d })} />
            ))}
          </View>
        </View>
      ))}
      <AppText variant="meta" tone="muted">Buyers see {packages.map((p) => `${p.name} ${formatPrice(p.priceCents)}`).join(", ")}.</AppText>
    </View>
  );
}

function FilePick({ type, fileName, onPick }: { type: ListingType; fileName: string | null; onPick: () => void }) {
  const fade = useCrossfade(fileName !== null);
  const label = type === "service" ? "Add a sample of your work" : type === "beat" || type === "acapella" || type === "loop" ? "Choose audio file" : "Choose ZIP file";
  return (
    <PressableScale onPress={() => { haptic(); onPick(); }} accessibilityRole="button" accessibilityLabel={fileName ? `File ${fileName} added. Choose another` : label} style={styles.file} testID="post-file">
      <View style={styles.fileIcon}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.offStyle]}><Ionicons name="cloud-upload-outline" size={24} color={color.text} /></Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.onStyle]}><Ionicons name="checkmark-circle" size={24} color={color.primary} /></Animated.View>
      </View>
      <View style={styles.flex}>
        <AppText variant="bodyStrong" numberOfLines={1}>{fileName ?? label}</AppText>
        <AppText variant="meta" tone="secondary">{fileName ? `${FILES[type].size}  ·  Ready` : type === "service" ? "Optional. MP3 or WAV" : "Simulated picker for the demo"}</AppText>
      </View>
    </PressableScale>
  );
}

function ChipGroup({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <AppText variant="bodyStrong">{label}</AppText>
      <View style={styles.wrap}>
        {options.map((o) => <Chip key={o} label={o} role="radio" selected={value === o} onPress={() => onChange(value === o ? "" : o)} />)}
      </View>
    </View>
  );
}

function Field({ label, value, onChange, placeholder, hint, numeric, multiline, style, testID }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: string; numeric?: boolean; multiline?: boolean; style?: object; testID?: string }) {
  return (
    <View style={[styles.field, style]}>
      <AppText variant="bodyStrong">{label}</AppText>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.outline}
        keyboardType={numeric ? "number-pad" : "default"}
        inputMode={numeric ? "numeric" : "text"}
        multiline={multiline}
        accessibilityLabel={label}
        accessibilityHint={hint}
        style={[styles.input, multiline && styles.multiline]}
        testID={testID}
      />
      {hint ? <AppText variant="meta" tone="muted">{hint}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  flex: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", paddingLeft: spacing.xs, paddingRight: layout.gutter, minHeight: layout.headerHeight, gap: spacing.xs },
  stepCount: { marginLeft: spacing.sm },
  progress: { height: 2, marginHorizontal: layout.gutter, backgroundColor: color.divider, borderRadius: 1, overflow: "hidden" },
  progressFill: { height: 2, backgroundColor: color.primary },
  body: { padding: layout.gutter, paddingBottom: layout.scrollEnd },
  stepBody: { gap: spacing.lg },
  types: { gap: spacing.sm },
  typeRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  typeRowOn: { backgroundColor: "#241B36" },
  typeIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: color.canvas, alignItems: "center", justifyContent: "center" },
  file: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  fileIcon: { width: 32, height: 32 },
  pair: { flexDirection: "row", gap: spacing.md },
  field: { gap: spacing.xs + 2 },
  input: { ...textStyles.body, color: color.text, minHeight: layout.minTouch, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: layout.controlBorder, borderColor: color.outline },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  group: { gap: spacing.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  lookRow: { flexDirection: "row", gap: spacing.lg, alignItems: "center" },
  swatches: { flex: 1, flexDirection: "row", flexWrap: "wrap" },
  swatchTarget: { width: layout.minTouch, height: layout.minTouch, alignItems: "center", justifyContent: "center" },
  swatch: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  swatchOn: { borderWidth: 2, borderColor: color.text },
  priceRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  pkg: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  toggles: { gap: spacing.xs },
  footer: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
});
