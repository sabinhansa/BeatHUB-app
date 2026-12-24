import { Href, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { useToast } from "@/src/components/ToastProvider";
import { AppText, Header, Screen, SheetRow } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { AccountInfo } from "@/src/repositories/sandboxRepository";
import { useData } from "@/src/store/DataContext";
import { layout, spacing } from "@/src/theme";

/** Account, live mode only: how you sign in, sign out on every device, and delete the account. */
export function AccountScreen() {
  const router = useRouter();
  const { sandboxAuth } = useData();
  const { showToast } = useToast();
  const [info, setInfo] = useState<AccountInfo | null>(null);
  const [ending, setEnding] = useState(false);

  useEffect(() => {
    let active = true;
    sandboxAuth?.account().then((next) => { if (active) setInfo(next); }, () => undefined);
    return () => { active = false; };
  }, [sandboxAuth]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistProfile));

  const endAll = async () => {
    if (!sandboxAuth || ending) return;
    setEnding(true);
    try {
      // The retirement gate covers the app and then opens Welcome.
      await sandboxAuth.signOutEverywhere();
    } catch {
      setEnding(false);
      showToast("Couldn't sign out everywhere. Try again.", "error");
    }
  };

  return (
    <Screen padded={false} testID="account">
      <Header title="Account" onBack={back} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.identity} accessible testID="account-identity">
          <AppText variant="meta" tone="secondary">{info?.apple ? "Signed in with Apple" : "Signed in with email"}</AppText>
          <AppText variant="bodyStrong" numberOfLines={1}>{info?.email ?? " "}</AppText>
        </View>
        <SheetRow icon="log-out-outline" label={ending ? "Signing out…" : "Sign out on all devices"} onPress={() => void endAll()} testID="account-sign-out-everywhere" />
        <SheetRow icon="trash-outline" label="Delete account" tone="danger" onPress={() => router.push(ROUTES.deleteAccount as Href)} testID="account-delete" />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingVertical: spacing.md, gap: spacing.xs },
  identity: { paddingHorizontal: layout.gutter, paddingBottom: spacing.md, gap: spacing.xs },
});
