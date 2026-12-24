import { Href, useRouter } from "expo-router";
import React, { useState } from "react";
import { Linking, ScrollView, StyleSheet } from "react-native";

import { useToast } from "@/src/components/ToastProvider";
import { AppText, Header, Screen, SheetRow } from "@/src/components/ui";
import { CONTACT_EMAIL, LEGAL_PAGES, LegalPageName } from "@/src/legal/content";
import { legalRoute, ROUTES } from "@/src/navigation/routes";
import { shareData } from "@/src/safety/shareData";
import { useData } from "@/src/store/DataContext";
import { layout, spacing } from "@/src/theme";

const PAGES: readonly LegalPageName[] = ["guidelines", "terms", "privacy", "copyright"];

/** Settings, Privacy and safety: blocked people, decisions, your data, contact and the legal texts. */
export function SafetyScreen({ onBack }: { onBack: () => void }) {
  const router = useRouter();
  const { safetyRecords } = useData();
  const { showToast } = useToast();
  const [preparing, setPreparing] = useState(false);

  const download = async () => {
    if (!safetyRecords || preparing) return;
    setPreparing(true);
    try {
      await shareData(await safetyRecords.exportData());
    } catch {
      showToast("Couldn't prepare your data. Try again.", "error");
    } finally {
      setPreparing(false);
    }
  };

  return (
    <Screen padded={false} testID="safety">
      <Header title="Privacy and safety" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <SheetRow icon="ban-outline" label="Blocked people" onPress={() => router.push(ROUTES.blockedPeople as Href)} testID="safety-blocked" />
        {safetyRecords ? (
          <>
            <SheetRow icon="hammer-outline" label="Decisions about you" onPress={() => router.push(ROUTES.decisions as Href)} testID="safety-decisions" />
            <SheetRow icon="download-outline" label={preparing ? "Preparing your data…" : "Download my data"} onPress={() => void download()} testID="safety-download" />
          </>
        ) : null}
        {CONTACT_EMAIL ? (
          <SheetRow icon="mail-outline" label="Contact us" onPress={() => { Linking.openURL(`mailto:${CONTACT_EMAIL}`).catch(() => showToast(`Write to ${CONTACT_EMAIL}.`)); }} testID="safety-contact" />
        ) : null}
        <AppText variant="meta" tone="secondary" style={styles.label} accessibilityRole="header">Rules and legal</AppText>
        {PAGES.map((page) => (
          <SheetRow key={page} icon="document-text-outline" label={LEGAL_PAGES[page].title} onPress={() => router.push(legalRoute(page) as Href)} testID={`safety-${page}`} />
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingVertical: spacing.md, gap: spacing.xs },
  label: { paddingHorizontal: layout.gutter, paddingTop: spacing.lg },
});
