import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, LinearTransition } from "react-native-reanimated";

import { haptic } from "@/src/components/shop/common";
import { AppText, ModalSheet } from "@/src/components/ui";
import { formatPrice, isLimit, termsSummary, termValue } from "@/src/data/shopPricing";
import { duration, easing, exit } from "@/src/motion";
import { color, layout, radius, spacing } from "@/src/theme";
import type { LicenseTerms, LicenseTier, ServicePackage } from "@/src/types/shop";

const layoutMove = LinearTransition.duration(duration.base).easing(easing.move);
const reveal = FadeIn.duration(duration.base).easing(easing.enter);
const hide = FadeOut.duration(exit(duration.base)).easing(easing.exit);

/**
 * One-of-many tier list. The selected tier opens its terms underneath (progressive disclosure).
 * The first terms are already open when the page slides in; later choices fade in.
 */
export function LicensePicker({ tiers, value, onChange }: { tiers: LicenseTier[]; value: string; onChange: (id: string) => void }) {
  return (
    <LayoutAnimationConfig skipEntering>
      <View accessibilityRole="radiogroup" accessibilityLabel="License" style={styles.list}>
        {tiers.map((t) => {
          const selected = t.id === value;
          return (
            <Animated.View key={t.id} layout={layoutMove} style={[styles.tier, selected && styles.tierOn]}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={`${t.name}, ${formatPrice(t.priceCents)}, ${t.files.join(", ")}`}
                onPress={() => { haptic(); onChange(t.id); }}
                style={styles.tierHead}
                testID={`tier-${t.id}`}
              >
                <View style={[styles.radio, selected && styles.radioOn]}>
                  {selected ? <View style={styles.radioDot} /> : null}
                </View>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{t.name}</AppText>
                  <AppText variant="meta" tone="secondary">{t.files.join(", ")}</AppText>
                </View>
                <AppText variant="heading">{formatPrice(t.priceCents)}</AppText>
              </Pressable>
              {selected ? (
                <Animated.View entering={reveal} exiting={hide} style={styles.terms}>
                  {termsSummary(t.terms).map((line) => (
                    <View key={line} style={styles.termLine}>
                      <Ionicons name={isLimit(line) ? "remove" : "checkmark"} size={14} color={isLimit(line) ? color.outline : color.primary} />
                      <AppText variant="meta" tone={isLimit(line) ? "muted" : "secondary"}>{line}</AppText>
                    </View>
                  ))}
                </Animated.View>
              ) : null}
            </Animated.View>
          );
        })}
      </View>
    </LayoutAnimationConfig>
  );
}

const COMPARE_ROWS: { key: keyof LicenseTerms; label: string }[] = [
  { key: "streams", label: "Streams" },
  { key: "copies", label: "Copies" },
  { key: "musicVideos", label: "Videos" },
  { key: "radio", label: "Radio" },
  { key: "performances", label: "Shows" },
  { key: "stems", label: "Stems" },
  { key: "creditRequired", label: "Credit" },
];

const LABEL_W = 60;
const MIN_COL = 56;
/** Column heads: the first word of each tier ("Basic", "Premium", "Trackout"). */
const shortName = (name: string) => name.split(" ")[0];

/** Side by side terms for every tier the producer offers. */
export function CompareSheet({ visible, tiers, onClose, onPick }: { visible: boolean; tiers: LicenseTier[]; onClose: () => void; onPick: (id: string) => void }) {
  // Fit every tier on a phone so nothing is cut at the edge; scroll only when there is no room.
  const { width } = useWindowDimensions();
  const fit = Math.floor((width - layout.gutter * 2 - LABEL_W) / Math.max(1, tiers.length));
  const colWidth = Math.max(MIN_COL, Math.min(96, fit));
  return (
    <ModalSheet visible={visible} onRequestClose={onClose} label="Compare licenses" testID="shop-compare-sheet">
      <AppText variant="heading" style={styles.sheetTitle}>Compare licenses</AppText>
      <ScrollView horizontal scrollEnabled={fit < MIN_COL} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.table}>
        <View style={styles.labels}>
          <View style={styles.cellHead} />
          <View style={styles.cellPrice} />
          {COMPARE_ROWS.map((r) => (
            <View key={r.key} style={styles.cellLabel}>
              <AppText variant="meta" tone="secondary">{r.label}</AppText>
            </View>
          ))}
        </View>
        {tiers.map((t) => (
          <Pressable
            key={t.id}
            onPress={() => { onPick(t.id); onClose(); }}
            accessibilityRole="button"
            accessibilityLabel={`Choose ${t.name}, ${formatPrice(t.priceCents)}`}
            style={({ pressed }) => [styles.col, { width: colWidth }, pressed && styles.colPressed]}
          >
            <View style={styles.cellHead}>
              <AppText variant="meta" align="center" numberOfLines={1} style={styles.colTitle}>{shortName(t.name)}</AppText>
            </View>
            <View style={styles.cellPrice}>
              <AppText variant="meta" tone="primary" numberOfLines={1} style={styles.colTitle}>{formatPrice(t.priceCents)}</AppText>
            </View>
            {COMPARE_ROWS.map((r) => {
              const v = termValue(t.terms, r.key);
              const negative = v === "No" || v === "None";
              return (
                <View key={r.key} style={styles.cell}>
                  {v === "Yes" ? (
                    <Ionicons name="checkmark" size={16} color={color.primary} accessibilityLabel="Yes" />
                  ) : v === "Unlimited" ? (
                    <Ionicons name="infinite" size={18} color={color.text} accessibilityLabel="Unlimited" />
                  ) : (
                    <AppText variant="meta" tone={negative ? "muted" : "default"} numberOfLines={1}>{v === "None" ? "No" : v}</AppText>
                  )}
                </View>
              );
            })}
          </Pressable>
        ))}
      </ScrollView>
      <AppText variant="meta" tone="muted" style={styles.note}>Tap a column to pick that license. Exclusive rights take the beat off the Shop.</AppText>
    </ModalSheet>
  );
}

/** Basic, Standard, Premium package switcher for services. */
export function PackagePicker({ packages, value, onChange }: { packages: ServicePackage[]; value: string; onChange: (id: string) => void }) {
  const selected = packages.find((p) => p.id === value) ?? packages[0];
  return (
    <LayoutAnimationConfig skipEntering>
      <View style={styles.list}>
        <View style={styles.segments} accessibilityRole="radiogroup" accessibilityLabel="Package">
          {packages.map((p) => {
            const on = p.id === selected.id;
            return (
              <Pressable
                key={p.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${p.name}, ${formatPrice(p.priceCents)}`}
                onPress={() => { haptic(); onChange(p.id); }}
                style={[styles.segment, on && styles.segmentOn]}
                testID={`package-${p.id}`}
              >
                <AppText variant="meta" tone={on ? "onPrimary" : "secondary"} style={on ? styles.bold : null}>{p.name}</AppText>
                <AppText variant="bodyStrong" tone={on ? "onPrimary" : "default"}>{formatPrice(p.priceCents)}</AppText>
              </Pressable>
            );
          })}
        </View>
        <Animated.View key={selected.id} entering={reveal} style={styles.pkg}>
          <View style={styles.pkgMeta}>
            <View style={styles.termLine}>
              <Ionicons name="time-outline" size={16} color={color.textSecondary} />
              <AppText variant="body">{selected.deliveryDays} day delivery</AppText>
            </View>
            <View style={styles.termLine}>
              <Ionicons name="refresh" size={16} color={color.textSecondary} />
              <AppText variant="body">{selected.revisions} {selected.revisions === 1 ? "revision" : "revisions"}</AppText>
            </View>
          </View>
          {selected.includes.map((line) => (
            <View key={line} style={styles.termLine}>
              <Ionicons name="checkmark" size={14} color={color.primary} />
              <AppText variant="meta" tone="secondary">{line}</AppText>
            </View>
          ))}
        </Animated.View>
      </View>
    </LayoutAnimationConfig>
  );
}

const CELL_H = 40;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: "600" },
  list: { gap: spacing.sm },
  tier: { borderRadius: radius.lg, backgroundColor: color.panel, overflow: "hidden", borderWidth: 2, borderColor: color.transparent },
  // The chosen tier stands out: a cyan ring on the selected fill, not just a slightly lighter panel.
  tierOn: { backgroundColor: color.selected, borderColor: color.primary },
  tierHead: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.md },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: color.outline, alignItems: "center", justifyContent: "center" },
  radioOn: { borderColor: color.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.primary },
  terms: { paddingLeft: spacing.md + 20 + spacing.md, paddingRight: spacing.md, paddingBottom: spacing.md, gap: 4 },
  termLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  sheetTitle: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  table: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  labels: { width: LABEL_W },
  col: { alignItems: "center", borderRadius: radius.md },
  colPressed: { backgroundColor: color.panel },
  colTitle: { fontWeight: "600", fontSize: 12 },
  cellHead: { height: 32, justifyContent: "flex-end", alignSelf: "stretch" },
  cellPrice: { height: 32, justifyContent: "center" },
  cellLabel: { height: CELL_H, justifyContent: "center", paddingRight: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
  cell: { height: CELL_H, alignSelf: "stretch", alignItems: "center", justifyContent: "center", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
  note: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  segments: { flexDirection: "row", gap: spacing.sm },
  segment: { flex: 1, minHeight: 56, borderRadius: radius.lg, backgroundColor: color.panel, alignItems: "center", justifyContent: "center", gap: 2 },
  segmentOn: { backgroundColor: color.primary },
  pkg: { gap: spacing.xs + 2, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  pkgMeta: { flexDirection: "row", gap: spacing.lg, marginBottom: spacing.xs },
});
