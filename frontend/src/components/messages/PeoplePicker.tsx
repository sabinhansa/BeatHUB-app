import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { Avatar, SearchField } from "@/src/components/messages/parts";
import { AppText, ModalSheet, PressableScale, StaggerItem } from "@/src/components/ui";
import { normalizeSearch } from "@/src/repositories/shopRepository";
import { avatar, color, layout, spacing, textStyles, weight } from "@/src/theme";
import type { ChatProfile } from "@/src/types/messages";

export function filterPeople(people: ChatProfile[], query: string): ChatProfile[] {
  const q = normalizeSearch(query);
  if (!q) return people;
  return people.filter((p) => {
    const hay = normalizeSearch(`${p.name} ${p.handle}`);
    return q.split(" ").every((w) => hay.includes(w));
  });
}

/** A searchable list of profiles. Rows stagger in 30 ms apart. */
export function PeopleList({ people, onPick, recentIds = [], testID = "people" }: { people: ChatProfile[]; onPick: (p: ChatProfile) => void; recentIds?: string[]; testID?: string }) {
  const [query, setQuery] = useState("");
  const sorted = useMemo(() => {
    const rank = (id: string) => (recentIds.includes(id) ? recentIds.indexOf(id) : recentIds.length + 1);
    return [...people].sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name));
  }, [people, recentIds]);
  const shown = filterPeople(sorted, query);
  return (
    <View style={styles.wrap}>
      <View style={styles.searchRow}>
        <SearchField value={query} onChange={setQuery} placeholder="Search people" label="Search people" testID={`${testID}-search`} />
      </View>
      {shown.length === 0 ? (
        <AppText variant="body" tone="secondary" align="center" style={styles.empty}>Nobody by that name yet.</AppText>
      ) : (
        shown.map((p, i) => (
          <StaggerItem key={p.id} index={i}>
            <PressableScale onPress={() => onPick(p)} haptics="selection" accessibilityRole="button" accessibilityLabel={`${p.name}, ${p.handle}`} style={styles.row} testID={`${testID}-${p.id}`}>
              <Avatar profile={p} size={avatar.md} />
              <View style={styles.text}>
                <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.handle} numberOfLines={1}>{p.handle}</Text>
              </View>
            </PressableScale>
          </StaggerItem>
        ))
      )}
    </View>
  );
}

/** New message: a sheet over the inbox listing every profile. Picking one opens the thread. */
export function PeoplePickerSheet({ visible, onClose, onDismissed, people, onPick, recentIds }: { visible: boolean; onClose: () => void; onDismissed?: () => void; people: ChatProfile[]; onPick: (p: ChatProfile) => void; recentIds?: string[] }) {
  const { height } = useWindowDimensions();
  return (
    <ModalSheet visible={visible} onRequestClose={onClose} onDismissed={onDismissed} label="New message" testID="people-sheet">
      <AppText variant="heading" style={styles.title}>New message</AppText>
      <ScrollView style={{ maxHeight: height * 0.66 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <PeopleList people={people} onPick={onPick} recentIds={recentIds} testID="people" />
      </ScrollView>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: spacing.sm },
  title: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  searchRow: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: layout.gutter, minHeight: 56 },
  text: { flex: 1 },
  name: { ...textStyles.row, ...weight.medium, color: color.text },
  handle: { ...textStyles.meta, color: color.textSecondary },
  empty: { paddingVertical: spacing.xl },
});
