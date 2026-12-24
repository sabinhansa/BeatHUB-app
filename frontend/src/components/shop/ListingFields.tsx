import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";

import { haptic, PressableScale, Toggle } from "@/src/components/shop/common";
import { PriceInput } from "@/src/components/shop/LicenseEditor";
import { AppText, Chip } from "@/src/components/ui";
import { formatPrice } from "@/src/data/shopPricing";
import { useCrossfade } from "@/src/motion";
import type { ListingDraft, ListingType, ServicePackage } from "@/src/types/shop";
import { color } from "@/src/theme";
import { styles } from "./listingFormStyles";

export const FILES: Record<ListingType, { name: string; size: string }> = {
  beat: { name: "untitled_master.wav", size: "48 MB" },
  acapella: { name: "lead_vocal_dry.wav", size: "62 MB" },
  loop: { name: "loop_140bpm.wav", size: "9 MB" },
  sample_pack: { name: "sample_pack.zip", size: "380 MB" },
  drum_kit: { name: "drum_kit.zip", size: "240 MB" },
  midi_kit: { name: "midi_kit.zip", size: "2 MB" },
  preset: { name: "preset_bank.zip", size: "16 MB" },
  service: { name: "portfolio_reel.mp3", size: "11 MB" },
};

export function OptionToggles({ draft, set, bulkOnly }: { draft: ListingDraft; set: (p: Partial<ListingDraft>) => void; bulkOnly?: boolean }) {
  return (
    <View style={styles.toggles}>
      {!bulkOnly ? <Toggle label="Free download" hint="Anyone can download it for free" value={draft.freeDownload} onChange={(freeDownload) => set({ freeDownload })} testID="post-free" /> : null}
      <Toggle label="Buy 2 get 1 free" hint="Applies across everything you sell" value={draft.bulkDeal} onChange={(bulkDeal) => set({ bulkDeal })} testID="post-bulk" />
    </View>
  );
}

export function PackagesEditor({ packages, onChange }: { packages: ServicePackage[]; onChange: (p: ServicePackage[]) => void }) {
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

interface FilePickProps {
  type: ListingType;
  fileName: string | null;
  onPick: () => void;
  /** The line under the name. Defaults to the offline demo's stand-in file. */
  detail?: string;
  busy?: boolean;
  error?: string | null;
}

/** Sounds are sold as audio files. Everything else but a service is sold as a ZIP. */
export const isSoundType = (type: ListingType) => type === "beat" || type === "acapella" || type === "loop" || type === "service";

export function FilePick({ type, fileName, onPick, detail, busy = false, error }: FilePickProps) {
  const fade = useCrossfade(fileName !== null);
  const label = type === "service" ? "Add a sample of your work" : isSoundType(type) ? "Choose audio file" : "Choose ZIP file";
  const line = detail ?? (fileName ? `${FILES[type].size}  ·  Ready` : type === "service" ? "Optional. MP3 or WAV" : "Simulated picker for the demo");
  return (
    <View style={styles.field}>
      <PressableScale onPress={() => { haptic(); onPick(); }} disabled={busy} accessibilityRole="button" accessibilityLabel={fileName ? `File ${fileName} added. Choose another` : label} accessibilityState={{ busy, disabled: busy }} style={styles.file} testID="post-file">
        <View style={styles.fileIcon}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.offStyle]}><Ionicons name="cloud-upload-outline" size={24} color={color.text} /></Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, styles.center, fade.onStyle]}><Ionicons name="checkmark-circle" size={24} color={color.primary} /></Animated.View>
        </View>
        <View style={styles.flex}>
          <AppText variant="bodyStrong" numberOfLines={1}>{fileName ?? label}</AppText>
          <AppText variant="meta" tone="secondary">{busy ? "Reading your file…" : line}</AppText>
        </View>
      </PressableScale>
      {error ? <AppText variant="caption" tone="error" accessibilityRole="alert" testID="post-file-error">{error}</AppText> : null}
    </View>
  );
}

export function ChipGroup({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <AppText variant="bodyStrong">{label}</AppText>
      <View style={styles.wrap}>
        {options.map((o) => <Chip key={o} label={o} role="radio" selected={value === o} onPress={() => onChange(value === o ? "" : o)} />)}
      </View>
    </View>
  );
}

export function Field({ label, value, onChange, placeholder, hint, numeric, multiline, style, testID }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: string; numeric?: boolean; multiline?: boolean; style?: object; testID?: string }) {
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
