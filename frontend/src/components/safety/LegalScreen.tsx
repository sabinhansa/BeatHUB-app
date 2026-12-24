import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { AppText, Header, Screen } from "@/src/components/ui";
import { LEGAL_PAGES, LEGAL_REVIEWED, LEGAL_VERSION, LegalPageName } from "@/src/legal/content";
import { layout, spacing } from "@/src/theme";

/** One legal text (docs/legal), readable without an account. */
export function LegalScreen({ page, onBack }: { page: LegalPageName; onBack: () => void }) {
  const { title, sections } = LEGAL_PAGES[page];
  return (
    <Screen padded={false} testID={`legal-${page}`}>
      <Header title={title} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <AppText variant="meta" tone="secondary" testID="legal-version">
          {LEGAL_REVIEWED ? `Version ${LEGAL_VERSION}` : `Draft ${LEGAL_VERSION.replace(/-draft$/, "")}. A lawyer still has to check this text.`}
        </AppText>
        {sections.map(({ heading, blocks }, index) => (
          <View key={heading ?? index} style={styles.section}>
            {heading ? <AppText variant="heading" accessibilityRole="header">{heading}</AppText> : null}
            {blocks.map(({ text, list }, at) =>
              list ? (
                <View key={at} style={styles.list}>
                  {list.map((item) => (
                    <View key={item} style={styles.item} accessible accessibilityLabel={item}>
                      <AppText variant="body" tone="secondary">•</AppText>
                      <AppText variant="body" tone="secondary" style={styles.itemText}>{item}</AppText>
                    </View>
                  ))}
                </View>
              ) : (
                <AppText key={at} variant="body" tone="secondary">{text}</AppText>
              ),
            )}
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: layout.gutter, paddingBottom: layout.scrollEnd, gap: spacing.lg },
  section: { gap: spacing.sm },
  list: { gap: spacing.xs },
  item: { flexDirection: "row", gap: spacing.sm },
  itemText: { flex: 1 },
});
