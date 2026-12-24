import { Ionicons } from "@expo/vector-icons";
import { Href, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";

import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button, ModalSheet, SheetRow } from "@/src/components/ui";
import type { BlockedPerson, ReportReason, ReportTarget } from "@/src/contracts/safety";
import { haptic, usePulse } from "@/src/motion";
import { legalRoute } from "@/src/navigation/routes";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { REPORT_REASONS, URGENT_REASONS } from "@/src/safety/reasons";
import { useData } from "@/src/store/DataContext";
import { color, layout, spacing } from "@/src/theme";

export interface ReportSubject extends ReportTarget {
  /** Who posted it, offered for blocking once the report is sent. */
  person: BlockedPerson;
}

interface ReportSheetProps {
  /** What is being reported. Keep it while the sheet closes. */
  subject: ReportSubject | null;
  visible: boolean;
  onClose: () => void;
  onDismissed?: () => void;
  /** Runs after the person was blocked from here. */
  onBlocked?: () => void;
}

const WHAT = { post: "post", profile: "profile", comment: "comment", message: "message", listing: "listing" } as const;

/** Report anything: pick one reason and it is sent. Then it offers to block the person. */
export function ReportSheet({ subject, visible, onClose, onDismissed, onBlocked }: ReportSheetProps) {
  const router = useRouter();
  const { height } = useWindowDimensions();
  const { reportContent, isReported, isBlocked, setBlocked } = useData();
  const { showToast } = useToast();
  const [sending, setSending] = useState<ReportReason | null>(null);
  const [sent, setSent] = useState<ReportReason | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pulse = usePulse();
  const id = subject?.id;

  useEffect(() => {
    if (!visible) return;
    setSending(null);
    setSent(null);
    setError(null);
  }, [id, visible]);

  if (!subject) return null;
  const { person } = subject;

  const send = async (reason: ReportReason) => {
    if (sending) return;
    setSending(reason);
    setError(null);
    try {
      await reportContent({ type: subject.type, id: subject.id }, reason);
      setSent(reason);
      pulse.pulse();
      haptic("success");
    } catch (cause) {
      const { code } = toRepoError(cause);
      setError(code === "not_found" ? "This is no longer there."
        : code === "rate_limited" ? "You've sent a lot of reports. Try again in an hour."
        : "Couldn't send the report. Try again.");
    } finally {
      setSending(null);
    }
  };

  const block = async () => {
    try {
      await setBlocked(person, true);
      onClose();
      showToast(`You blocked @${person.handle}.`, "success");
      onBlocked?.();
    } catch {
      setError(`Couldn't block @${person.handle}. Try again.`);
    }
  };

  const done = sent !== null || (isReported(subject.id) && !sending);
  return (
    <ModalSheet visible={visible} onRequestClose={onClose} onDismissed={onDismissed} label="Report" testID="report-sheet">
      {done ? (
        <View style={styles.done} accessibilityLiveRegion="polite" testID="report-done">
          <View style={styles.title}>
            <Animated.View style={pulse.style}>
              <Ionicons name="checkmark-circle" size={22} color={color.primary} />
            </Animated.View>
            <AppText variant="heading">{sent ? "Thanks for telling us" : "You already reported this"}</AppText>
          </View>
          <AppText variant="caption" tone="secondary">
            {`A person will look at it. @${person.handle} won't know it was you.`}
          </AppText>
          {sent && URGENT_REASONS.has(sent) ? (
            <AppText variant="caption" testID="report-urgent">If someone is in danger now, call your emergency number. In the EU it&apos;s 112.</AppText>
          ) : null}
          {sent === "copyright" ? (
            <Button label="Is it your work? Claim it" variant="link" size="sm" onPress={() => { onClose(); router.push(legalRoute("copyright") as Href); }} testID="report-copyright" />
          ) : null}
          {error ? <AppText variant="caption" tone="error" accessibilityRole="alert">{error}</AppText> : null}
          {isBlocked(person.id) ? null : (
            <Button label={`Block @${person.handle}`} variant="secondary" fullWidth onPress={() => void block()} testID="report-block" />
          )}
          <Button label="Done" fullWidth onPress={onClose} testID="report-close" />
        </View>
      ) : (
        <>
          <AppText variant="heading" style={styles.question}>{`What's wrong with this ${WHAT[subject.type]}?`}</AppText>
          {error ? <AppText variant="caption" tone="error" accessibilityRole="alert" style={styles.question} testID="report-error">{error}</AppText> : null}
          <ScrollView style={{ maxHeight: height * 0.6 }}>
            {REPORT_REASONS.map(({ reason, label }) => (
              <SheetRow key={reason} icon={sending === reason ? "hourglass-outline" : "flag-outline"} label={label} onPress={() => void send(reason)} testID={`report-${reason}`} />
            ))}
          </ScrollView>
        </>
      )}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  question: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  done: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm, gap: spacing.md },
  title: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
});
