// Reusable license editor (lane D). Post to Shop embeds it today; the producer beat editor can
// embed it later: it is fully controlled and has no data or navigation dependencies.
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

import { haptic, Toggle } from "@/src/components/shop/common";
import { AppText, Chip } from "@/src/components/ui";
import { formatPrice, parsePrice, validateTiers } from "@/src/data/shopPricing";
import { duration, easing, exit } from "@/src/motion";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";
import type { LicenseTerms, LicenseTier, LicenseTierId } from "@/src/types/shop";

export interface LicenseOptions {
  freeDownload: boolean;
  offersEnabled: boolean;
  bulkDeal: boolean;
  exclusiveAvailable: boolean;
}

export interface LicenseEditorProps {
  tiers: LicenseTier[];
  onChange: (tiers: LicenseTier[]) => void;
  /** Store options under the tiers. Leave out to show tiers only. */
  options?: LicenseOptions;
  onOptionsChange?: (options: LicenseOptions) => void;
  testID?: string;
}

const COUNT_CHOICES: Record<"streams" | "copies" | "musicVideos" | "performances", { label: string; values: (number | null)[] }> = {
  streams: { label: "Streams", values: [10000, 50000, 100000, 250000, 500000, 1000000, null] },
  copies: { label: "Distribution copies", values: [1000, 2500, 5000, 10000, 50000, null] },
  musicVideos: { label: "Music videos", values: [0, 1, 2, 5, null] },
  performances: { label: "Paid performances", values: [0, 10, 50, 100, null] },
};

const short = (v: number | null) => (v === null ? "Unlimited" : v === 0 ? "None" : v >= 1000000 ? `${v / 1000000}M` : v >= 1000 ? `${v / 1000}k` : String(v));

/** Two-figure summary that fits one line on a phone ("50k streams · 2.5k copies"). */
const compactTerms = (terms: LicenseTerms) =>
  terms.streams === null && terms.copies === null
    ? "Unlimited streams and copies"
    : `${short(terms.streams)} streams  ·  ${short(terms.copies)} copies`;

const move = LinearTransition.duration(duration.base).easing(easing.move);

/**
 * Producer license setup. Each tier has an on switch and a price; "Terms" opens its usage limits.
 * Exclusive is tied to the "Sell exclusive rights" option so the two never disagree.
 */
export function LicenseEditor({ tiers, onChange, options, onOptionsChange, testID = "license-editor" }: LicenseEditorProps) {
  const [open, setOpen] = useState<LicenseTierId | null>(null);
  const issues = validateTiers(tiers);

  const patch = (id: LicenseTierId, next: Partial<LicenseTier>) => onChange(tiers.map((t) => (t.id === id ? { ...t, ...next } : t)));
  const setEnabled = (id: LicenseTierId, enabled: boolean) => {
    patch(id, { enabled });
    if (id === "exclusive" && options && onOptionsChange) onOptionsChange({ ...options, exclusiveAvailable: enabled, offersEnabled: enabled && options.offersEnabled });
  };
  const setOption = (key: keyof LicenseOptions, value: boolean) => {
    if (!options || !onOptionsChange) return;
    const next = { ...options, [key]: value };
    if (key === "exclusiveAvailable") {
      if (!value) next.offersEnabled = false;
      onChange(tiers.map((t) => (t.id === "exclusive" ? { ...t, enabled: value } : t)));
    }
    onOptionsChange(next);
  };

  return (
    <View testID={testID} style={styles.root}>
      {tiers.map((t) => (
        <Animated.View key={t.id} layout={move} style={[styles.tier, !t.enabled && styles.tierOff]}>
          <View style={styles.tierHead}>
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={`Offer ${t.name}`}
              accessibilityState={{ checked: t.enabled }}
              onPress={() => { haptic(); setEnabled(t.id, !t.enabled); }}
              hitSlop={8}
              style={styles.check}
              testID={`${testID}-${t.id}-toggle`}
            >
              <View style={[styles.box, t.enabled && styles.boxOn]}>
                {t.enabled ? <Ionicons name="checkmark" size={16} color={color.onPrimary} /> : null}
              </View>
            </Pressable>
            <View style={styles.flex}>
              <AppText variant="bodyStrong" numberOfLines={1}>{t.name}</AppText>
              <AppText variant="meta" tone="secondary" numberOfLines={1}>{t.files.join(", ")}</AppText>
            </View>
            <PriceInput
              cents={t.priceCents}
              label={`${t.name} price`}
              disabled={!t.enabled}
              onChange={(priceCents) => patch(t.id, { priceCents })}
              testID={`${testID}-${t.id}-price`}
            />
          </View>
          {t.enabled ? (
            <Pressable
              onPress={() => setOpen(open === t.id ? null : t.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open === t.id }}
              accessibilityLabel={`${t.name} terms`}
              style={styles.termsToggle}
              testID={`${testID}-${t.id}-terms`}
            >
              <AppText variant="meta" tone="secondary" numberOfLines={1} style={styles.flex}>
                {compactTerms(t.terms)}
              </AppText>
              <AppText variant="meta" tone="primary">{open === t.id ? "Done" : "Terms"}</AppText>
              <Ionicons name={open === t.id ? "chevron-up" : "chevron-down"} size={16} color={color.textSecondary} />
            </Pressable>
          ) : null}
          {t.enabled && open === t.id ? (
            <Animated.View entering={FadeIn.duration(duration.base).easing(easing.enter)} exiting={FadeOut.duration(exit(duration.base)).easing(easing.exit)}>
              <TermsEditor terms={t.terms} onChange={(terms) => patch(t.id, { terms })} />
            </Animated.View>
          ) : null}
        </Animated.View>
      ))}

      {issues.length ? (
        <View style={styles.issues} accessibilityLiveRegion="polite">
          {issues.map((i) => (
            <View key={i} style={styles.issue}>
              <Ionicons name="alert-circle" size={16} color={color.error} />
              <AppText variant="meta" tone="error">{i}</AppText>
            </View>
          ))}
        </View>
      ) : null}

      {options && onOptionsChange ? (
        <View style={styles.options}>
          <Toggle label="Free download" hint="Artists can grab a tagged MP3 for free" value={options.freeDownload} onChange={(v) => setOption("freeDownload", v)} testID={`${testID}-free`} />
          <Toggle label="Sell exclusive rights" hint="The beat leaves the store once sold" value={options.exclusiveAvailable} onChange={(v) => setOption("exclusiveAvailable", v)} testID={`${testID}-exclusive`} />
          <Toggle label="Accept offers" hint="Artists can offer a price for exclusive rights" value={options.offersEnabled} disabled={!options.exclusiveAvailable} onChange={(v) => setOption("offersEnabled", v)} testID={`${testID}-offers`} />
          <Toggle label="Buy 2 get 1 free" hint="Applies across everything you sell" value={options.bulkDeal} onChange={(v) => setOption("bulkDeal", v)} testID={`${testID}-bulk`} />
        </View>
      ) : null}
    </View>
  );
}

function TermsEditor({ terms, onChange }: { terms: LicenseTerms; onChange: (t: LicenseTerms) => void }) {
  return (
    <View style={styles.termsBody}>
      {(Object.keys(COUNT_CHOICES) as (keyof typeof COUNT_CHOICES)[]).map((key) => (
        <View key={key} style={styles.termGroup}>
          <AppText variant="meta" tone="secondary">{COUNT_CHOICES[key].label}</AppText>
          <View style={styles.wrap}>
            {COUNT_CHOICES[key].values.map((v) => (
              <Chip key={String(v)} label={short(v)} role="radio" selected={terms[key] === v} onPress={() => onChange({ ...terms, [key]: v })} />
            ))}
          </View>
        </View>
      ))}
      <View style={styles.wrap}>
        <Chip label="Radio" selected={terms.radio} onPress={() => onChange({ ...terms, radio: !terms.radio })} />
        <Chip label="Stems" selected={terms.stems} onPress={() => onChange({ ...terms, stems: !terms.stems })} />
        <Chip label="Credit required" selected={terms.creditRequired} onPress={() => onChange({ ...terms, creditRequired: !terms.creditRequired })} />
      </View>
    </View>
  );
}

/** Forgiving dollar input: accepts "$30", "29,99" or "30". Shows the formatted price when idle. */
export function PriceInput({ cents, onChange, label, disabled, testID }: { cents: number; onChange: (cents: number) => void; label: string; disabled?: boolean; testID?: string }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (cents > 0 ? (cents / 100).toFixed(2) : "");
  return (
    <View style={[styles.price, disabled && styles.tierOff]}>
      <AppText variant="bodyStrong" tone="secondary">$</AppText>
      <TextInput
        value={shown}
        editable={!disabled}
        onChangeText={(t) => {
          setText(t);
          const parsed = parsePrice(t);
          if (parsed !== null) onChange(parsed);
        }}
        onBlur={() => setText(null)}
        keyboardType="decimal-pad"
        inputMode="decimal"
        placeholder="0.00"
        placeholderTextColor={color.outline}
        accessibilityLabel={label}
        accessibilityHint={cents > 0 ? `Currently ${formatPrice(cents)}` : undefined}
        style={styles.priceInput}
        testID={testID}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: { gap: spacing.sm },
  tier: { borderRadius: radius.lg, backgroundColor: color.panel, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  tierOff: { opacity: 0.55 },
  tierHead: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 52 },
  check: { minWidth: layout.minTouch - 12, minHeight: layout.minTouch, justifyContent: "center" },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: color.outline, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },
  termsToggle: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: layout.minTouch, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
  termsBody: { gap: spacing.md, paddingBottom: spacing.md },
  termGroup: { gap: spacing.xs + 2 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  price: { flexDirection: "row", alignItems: "center", gap: 2, height: 40, width: 104, paddingHorizontal: spacing.sm, borderRadius: radius.md, borderWidth: layout.controlBorder, borderColor: color.outline },
  priceInput: { ...textStyles.bodyStrong, color: color.text, flex: 1, minWidth: 0, width: "100%", paddingVertical: 0, textAlign: "right" },
  issues: { gap: spacing.xs, paddingHorizontal: spacing.xs },
  issue: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  options: { marginTop: spacing.sm, gap: spacing.xs },
});
