import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { UploadBar } from "@/src/components/media/UploadBar";
import { soundDetail, usePickedSound } from "@/src/components/media/usePickedSound";
import { haptic, ListingArt, PressableScale, TYPE_ICON } from "@/src/components/shop/common";
import { RightsFields } from "@/src/components/safety/RightsFields";
import { LicenseEditor, LicenseOptions, PriceInput } from "@/src/components/shop/LicenseEditor";
import { useStopPreviewOnBlur } from "@/src/components/shop/preview";
import { PreviewWindowEditor } from "@/src/components/shop/PreviewWindowEditor";
import { AUDIO, mediaById, type MediaAsset } from "@/src/media/catalog";
import { useShopRoutes } from "@/src/components/shop/routes";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button, IconButton, FooterBar } from "@/src/components/ui";
import { artworkFor, SHOP_GENRES, SHOP_MOODS } from "@/src/data/shopFixtures";
import { DEFAULT_PREVIEW_LENGTH, defaultLicenseTiers, defaultPreviewStart, defaultServicePackages, parsePrice, priceIssue, TYPE_LABEL, validateTiers } from "@/src/data/shopPricing";
import { duration, easing, usePulse } from "@/src/motion";
import { MediaUploadError, uploadMessage } from "@/src/repositories/mediaUploads";
import { ContentRejectedError } from "@/src/repositories/sandboxRepository";
import { EMPTY_RIGHTS, rightsIssue, toDeclaration } from "@/src/safety/rights";
import { useData } from "@/src/store/DataContext";
import { color, layout, listingAccent, radius } from "@/src/theme";
import type { ListingDraft, ListingType } from "@/src/types/shop";
import { ChipGroup, Field, FilePick, FILES, isSoundType, OptionToggles, PackagesEditor } from "@/src/components/shop/ListingFields";
import { styles } from "@/src/components/shop/listingFormStyles";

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
  const { media, publishListing, declareListingRights } = useData();
  const { showToast } = useToast();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<ListingDraft>(blank);
  const [publishing, setPublishing] = useState(false);
  const success = usePulse(1.06);
  const set = (patch: Partial<ListingDraft>) => setDraft((d) => ({ ...d, ...patch }));
  // Live sessions pick and upload a real file. Without a preview (a ZIP) there is no window to choose.
  const picked = usePickedSound(({ file, track }) => {
    const lengthSec = track ? Math.min(DEFAULT_PREVIEW_LENGTH, Math.floor(track.durationSec)) : DEFAULT_PREVIEW_LENGTH;
    set({ fileName: file.name, previewLengthSec: lengthSec, previewStart: track ? defaultPreviewStart(track.durationSec, lengthSec) : 0 });
  });
  const [progress, setProgress] = useState<number | null>(null);
  // Live sessions declare the rights to what they sell.
  const [rights, setRights] = useState(EMPTY_RIGHTS);
  const missingRights = media ? rightsIssue(rights) : null;
  const uploaded = useRef<ListingDraft | null>(null);
  const draftAudio = media ? picked.sound?.track : (draft.audioId ? mediaById(draft.audioId) : undefined) ?? FILE_AUDIO[draft.type];
  useStopPreviewOnBlur();

  const audio = draft.type !== "service" && draft.type !== "midi_kit" && draft.type !== "preset" && draft.type !== "drum_kit" && draft.type !== "sample_pack";
  const detailsOk = draft.title.trim().length > 0 && (draft.fileName !== null || draft.type === "service") && draft.genre !== "";
  const priceIssues = draft.type === "beat" ? validateTiers(draft.licenses) : draft.type === "service" ? draft.packages.flatMap((p) => priceIssue(p) ?? []) : draft.freeDownload ? [] : !parsePrice(draft.price) ? ["Set a price or make it a free download."] : [priceIssue({ name: TYPE_LABEL[draft.type], priceCents: parsePrice(draft.price) ?? 0 })].flatMap((issue) => issue ?? []);
  const canContinue = step === 0 || (step === 1 ? detailsOk : step === 2 ? true : priceIssues.length === 0 && !missingRights);

  const back = () => {
    if (step > 0) return setStep(step - 1);
    if (router.canGoBack()) router.back();
    else router.dismissTo(routes.home);
  };

  const publish = async () => {
    setPublishing(true);
    try {
      const listing = await publishListing(await withUpload());
      if (media) await declareListingRights(listing.id, toDeclaration(rights));
      success.pulse();
      showToast("Live in the Shop", "success");
      setTimeout(() => router.replace(routes.listing(listing.id)), duration.pulse);
    } catch (cause) {
      setPublishing(false);
      setProgress(null);
      showToast(cause instanceof MediaUploadError || cause instanceof ContentRejectedError ? uploadMessage(cause) : "Could not publish. Your draft is still here.", "error");
    }
  };

  /** The same object for the same draft and files, so publishing again updates the listing instead of adding one. */
  const withUpload = async (): Promise<ListingDraft> => {
    if (!media || !picked.sound) return draft;
    setProgress(0);
    const upload = await media.upload("master", picked.sound.file, { previewStartSec: Math.max(0, draft.previewStart), previewLengthSec: draft.previewLengthSec ?? DEFAULT_PREVIEW_LENGTH }, setProgress);
    const last = uploaded.current;
    if (last && last.upload === upload) return Object.assign(last, draft, { upload });
    uploaded.current = { ...draft, upload };
    return uploaded.current;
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
                    onPress={() => { haptic(); set(typeDefaults(type)); picked.clear(); setStep(1); }}
                    style={[styles.typeRow, draft.type === type && styles.typeRowOn]}
                    testID={`post-type-${type}`}
                  >
                    <View style={styles.typeIcon}><MaterialCommunityIcons name={TYPE_ICON[type]} size={22} color={listingAccent[type]} /></View>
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
                {media ? (
                  <FilePick
                    type={draft.type}
                    fileName={draft.fileName}
                    onPick={() => void picked.pick({ zip: !isSoundType(draft.type) })}
                    detail={picked.sound ? soundDetail(picked.sound) : draft.type === "service" ? "Optional. WAV, MP3 or M4A" : isSoundType(draft.type) ? "WAV, MP3 or M4A, up to 50 MB" : "Up to 50 MB"}
                    busy={picked.reading}
                    error={picked.error}
                  />
                ) : (
                  <FilePick type={draft.type} fileName={draft.fileName} onPick={() => set({ fileName: FILES[draft.type].name })} />
                )}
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
                {draft.type !== "service" && draftAudio ? (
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
                {media ? <RightsFields value={rights} onChange={setRights} disabled={publishing} testID="post-rights" /> : null}
                {/* Guidance, not an error: Publish stays disabled until the price is set. */}
                {priceIssues.length && draft.type !== "beat" ? <AppText variant="meta" tone="secondary">{priceIssues[0]}</AppText> : missingRights ? <AppText variant="meta" tone="secondary">{missingRights}</AppText> : null}
              </>
            )}
          </Animated.View>
        </ScrollView>

        {step > 0 ? (
          <FooterBar style={styles.footer}>
            {publishing && progress !== null ? <UploadBar progress={progress} testID="post-progress" /> : null}
            <Animated.View style={success.style}>
              <Button
                label={step === STEPS.length - 1 ? "Publish now" : "Continue"}
                icon={step === STEPS.length - 1 ? "rocket-outline" : undefined}
                fullWidth
                disabled={!canContinue}
                loading={publishing}
                onPress={next}
                testID="post-next"
              />
            </Animated.View>
          </FooterBar>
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
