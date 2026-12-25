import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { Toggle } from "@/src/components/shop/common";
import { BPM_RANGE, DEFAULT_FILTERS, PRICE_RANGE } from "@/src/components/shop/filters";
import { RangeSlider } from "@/src/components/shop/RangeSlider";
import { AppText, Button, Chip, FadeScroll, ModalSheet } from "@/src/components/ui";
import { SHOP_GENRES, SHOP_KEYS, SHOP_MOODS } from "@/src/data/shopFixtures";
import { LICENSE_ORDER, TYPE_LABEL } from "@/src/data/shopPricing";
import { color, layout, listingAccent, spacing, wordAccent } from "@/src/theme";
import type { LicenseTierId, ListingType, ShopFilters } from "@/src/types/shop";

const LICENSE_LABEL: Record<LicenseTierId, string> = { basic: "MP3 lease", premium: "WAV lease", trackout: "Trackout", unlimited: "Unlimited", exclusive: "Exclusive" };
const TYPES: ListingType[] = ["beat", "acapella", "loop", "sample_pack", "drum_kit", "midi_kit", "preset", "service"];

export interface FilterSheetProps {
  visible: boolean;
  value: ShopFilters;
  onApply: (next: ShopFilters) => void;
  onClose: () => void;
  /** Result count for a draft, shown on the apply button before applying. */
  countFor: (draft: ShopFilters) => number;
}

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((i) => i !== item) : [...list, item];
}

export function FilterSheet({ visible, value, onApply, onClose, countFor }: FilterSheetProps) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { if (visible) setDraft(value); }, [value, visible]);
  const set = (patch: Partial<ShopFilters>) => setDraft((d) => ({ ...d, ...patch }));
  const count = countFor(draft);

  return (
    <ModalSheet visible={visible} onRequestClose={onClose} label="Filters" testID="shop-filter-sheet">
      <View style={styles.head}>
        <AppText variant="heading" style={styles.flex}>Filters</AppText>
        <Button label="Reset" variant="ghost" size="sm" onPress={() => setDraft(DEFAULT_FILTERS)} testID="filter-reset" />
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Group title="Type">
          {TYPES.map((t) => (
            <Chip key={t} label={TYPE_LABEL[t]} accent={listingAccent[t]} selected={draft.types.includes(t)} onPress={() => set({ types: toggle(draft.types, t) })} />
          ))}
        </Group>
        <Group title="Genre">
          {SHOP_GENRES.map((g) => (
            <Chip key={g} label={g} accent={wordAccent(g)} selected={draft.genres.includes(g)} onPress={() => set({ genres: toggle(draft.genres, g) })} />
          ))}
        </Group>
        <RangeSlider
          label="BPM"
          min={BPM_RANGE[0]}
          max={BPM_RANGE[1]}
          step={1}
          value={draft.bpm}
          onChange={(bpm) => set({ bpm })}
          format={(v) => (v >= BPM_RANGE[1] ? `${v}+` : String(v))}
          testID="filter-bpm"
        />
        <Group title="Key" row>
          {SHOP_KEYS.map((k) => (
            <Chip key={k} label={k} selected={draft.keys.includes(k)} onPress={() => set({ keys: toggle(draft.keys, k) })} style={styles.keyChip} />
          ))}
        </Group>
        <Group title="Mood">
          {SHOP_MOODS.map((m) => (
            <Chip key={m} label={m} accent={wordAccent(m)} selected={draft.moods.includes(m)} onPress={() => set({ moods: toggle(draft.moods, m) })} />
          ))}
        </Group>
        <RangeSlider
          label="Price"
          min={PRICE_RANGE[0]}
          max={PRICE_RANGE[1]}
          step={5}
          value={draft.price}
          onChange={(price) => set({ price })}
          format={(v) => (v >= PRICE_RANGE[1] ? `$${v}+` : `$${v}`)}
          tint={color.money}
          testID="filter-price"
        />
        <Group title="License">
          {LICENSE_ORDER.map((id) => (
            <Chip key={id} label={LICENSE_LABEL[id]} accent={color.money} selected={draft.licenses.includes(id)} onPress={() => set({ licenses: toggle(draft.licenses, id) })} />
          ))}
        </Group>
        <Toggle label="Free downloads only" hint="Producers who let you try before you buy" value={draft.freeOnly} onChange={(freeOnly) => set({ freeOnly })} testID="filter-free" />
      </ScrollView>
      <View style={styles.footer}>
        <Button
          label={count === 0 ? "No matches" : `Show ${count} ${count === 1 ? "result" : "results"}`}
          fullWidth
          disabled={count === 0}
          onPress={() => onApply(draft)}
          testID="filter-apply"
        />
      </View>
    </ModalSheet>
  );
}

/** A labelled chip group. `row` keeps it to one scrollable line so the sheet stays short. */
function Group({ title, children, row }: { title: string; children: React.ReactNode; row?: boolean }) {
  return (
    <View style={styles.group} accessibilityLabel={title}>
      <AppText variant="bodyStrong">{title}</AppText>
      {row ? (
        <FadeScroll edgeColor={color.overlay} contentContainerStyle={styles.rowChips} style={styles.rowScroll}>
          {children}
        </FadeScroll>
      ) : (
        <View style={styles.wrap}>{children}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: layout.gutter, minHeight: layout.minTouch },
  scroll: { flexGrow: 0 },
  body: { paddingHorizontal: layout.gutter, paddingBottom: spacing.lg, gap: spacing.lg },
  group: { gap: spacing.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  keyChip: { minWidth: 48 },
  rowScroll: { marginHorizontal: -layout.gutter, flexGrow: 0 },
  rowChips: { gap: spacing.sm, paddingHorizontal: layout.gutter, paddingVertical: 6 },
  footer: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
});
