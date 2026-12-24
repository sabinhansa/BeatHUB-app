import { Href, useRouter } from "expo-router";
import React, { useRef } from "react";
import { StyleSheet } from "react-native";
import Animated from "react-native-reanimated";

import { useFeedback } from "@/src/components/FeedbackProvider";
import { AppText, ModalSheet, SheetRow } from "@/src/components/ui";
import { betaReviewEnabled } from "@/src/config/betaReview";
import { ROUTES } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { useOptionalData } from "@/src/store/DataContext";
import { useStaggeredEntrance } from "@/src/motion";
import { layout, spacing } from "@/src/theme";

interface ProfileSettingsSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Runs after the sheet has closed; return focus to the Settings button here. */
  onDismissed?: () => void;
  /** Opens the music links editor once the sheet has closed. Omit to hide the row. */
  onEditLinks?: () => void;
  /** Opens Profile settings (photo, name, handle, bio) once the sheet has closed. Omit to hide the row. */
  onEditProfile?: () => void;
}

/** Sheet rows settle in one after another (30 ms stagger) each time the sheet opens. */
function Staggered({ index, children }: { index: number; children: React.ReactNode }) {
  const style = useStaggeredEntrance(index, { distance: 6 });
  return <Animated.View style={style}>{children}</Animated.View>;
}

/**
 * The one Profile settings menu: edit profile (photo, name, handle, bio), music links, account (live only), privacy and safety, beta feedback, Beta Review when the tester flag is
 * on, and sign out. Everybody has the same kind of profile, so there is no role switch.
 */
export function ProfileSettingsSheet({ visible, onClose, onDismissed, onEditLinks, onEditProfile }: ProfileSettingsSheetProps) {
  const router = useRouter();
  const { logout } = useApp();
  const { openFeedback } = useFeedback();
  const data = useOptionalData();
  const sandboxAuth = data?.sandboxAuth ?? null;
  const after = useRef<(() => void) | null>(null);

  const closeThen = (run: () => void) => {
    after.current = run;
    onClose();
  };

  return (
    <ModalSheet
      visible={visible}
      onRequestClose={onClose}
      onDismissed={() => {
        const run = after.current;
        after.current = null;
        if (run) run();
        else onDismissed?.();
      }}
      label="Settings"
      testID="profile-settings"
    >
      <Staggered index={0}><AppText variant="heading" style={styles.title}>Settings</AppText></Staggered>
      {onEditProfile ? (
        <Staggered index={1}>
          <SheetRow icon="person-circle-outline" label="Edit profile" onPress={() => closeThen(onEditProfile)} testID="settings-edit-profile" />
        </Staggered>
      ) : null}
      {onEditLinks ? (
        <Staggered index={2}>
          <SheetRow icon="musical-notes-outline" label="Music links" onPress={() => closeThen(onEditLinks)} testID="settings-links" />
        </Staggered>
      ) : null}
      {sandboxAuth ? (
        <Staggered index={3}>
          <SheetRow icon="key-outline" label="Account" onPress={() => closeThen(() => router.push(ROUTES.account as Href))} testID="settings-account" />
          {data?.commerce ? <SheetRow icon="cash-outline" label="Sales and payouts" onPress={() => closeThen(() => router.push(ROUTES.payouts as Href))} testID="settings-payouts" /> : null}
        </Staggered>
      ) : null}
      <Staggered index={4}>
        <SheetRow icon="shield-outline" label="Privacy and safety" onPress={() => closeThen(() => router.push(ROUTES.safety as Href))} testID="settings-safety" />
      </Staggered>
      <Staggered index={5}>
        <SheetRow icon="chatbubble-outline" label="Give feedback" onPress={() => closeThen(openFeedback)} testID="settings-feedback" />
      </Staggered>
      {betaReviewEnabled() ? (
        <Staggered index={6}>
          <SheetRow icon="shield-checkmark-outline" label="Beta Review" onPress={() => closeThen(() => router.push(ROUTES.betaReview as Href))} testID="settings-beta-review" />
        </Staggered>
      ) : null}
      <Staggered index={7}>
        <SheetRow
          icon="log-out-outline"
          label="Sign out"
          tone="danger"
          onPress={() => closeThen(() => {
            if (sandboxAuth) {
              // Live: viewer data and playback clear now. The retirement gate covers the app until the
              // session is confirmed gone, offers Retry on failure, and then opens Welcome.
              void sandboxAuth.signOut().catch(() => undefined);
              return;
            }
            logout();
            router.replace(ROUTES.welcome);
          })}
          testID="settings-logout"
        />
      </Staggered>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  title: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
});
