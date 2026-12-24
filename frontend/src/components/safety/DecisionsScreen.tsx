import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { FormField } from "@/src/components/producer/FormField";
import { AppText, Button, EmptyState, ErrorState, Header, LoadingState, Screen } from "@/src/components/ui";
import type { ModerationDecision, MyDecisions } from "@/src/contracts/safety";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing } from "@/src/theme";

const THING = { post: "post", profile: "profile", comment: "comment", message: "message", listing: "listing" } as const;
const GROUND = { copyright: "Copyright", illegal: "Illegal content", terms: "Community Rules" } as const;

function headline({ action, targetType }: ModerationDecision): string {
  if (action === "remove") return `We removed your ${THING[targetType]}`;
  return action === "suspend" ? "We suspended your account" : "We sent you a warning";
}

function outcome({ appealedAt, reviewedAt, reversedAt }: ModerationDecision): string | null {
  if (reversedAt) return "Taken back";
  if (reviewedAt) return "Checked again and kept";
  return appealedAt ? "Your appeal is being checked" : null;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

function DecisionCard({ decision, onAppeal }: { decision: ModerationDecision; onAppeal: (message: string) => Promise<void> }) {
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const state = outcome(decision);
  const open = decision.appealUntil !== null && Date.parse(decision.appealUntil) > Date.now();

  const send = async () => {
    if (busy) return;
    if (!message.trim()) return setError("Tell us why we should look again.");
    setBusy(true);
    setError(undefined);
    try {
      await onAppeal(message.trim());
    } catch (cause) {
      setError(toRepoError(cause).code === "not_found" ? "This can't be appealed any more." : "Couldn't send that. Try again.");
      setBusy(false);
    }
  };

  return (
    <View style={styles.card} testID={`decision-${decision.id}`}>
      <AppText variant="heading">{headline(decision)}</AppText>
      <AppText variant="meta" tone="secondary">
        {[day(decision.createdAt), GROUND[decision.ground], decision.strike && !decision.reversedAt ? "Copyright strike" : null].filter(Boolean).join(" · ")}
      </AppText>
      {decision.excerpt ? <AppText variant="caption" tone="secondary" numberOfLines={4}>{`“${decision.excerpt}”`}</AppText> : null}
      <AppText variant="body">{decision.statement}</AppText>
      {state ? <AppText variant="bodyStrong" testID={`decision-state-${decision.id}`}>{state}</AppText> : null}
      {decision.review ? <AppText variant="body" tone="secondary">{decision.review}</AppText> : null}
      {!open ? null : writing ? (
        <>
          <FormField label="Why should we look again?" value={message} onChange={(next) => { setMessage(next); setError(undefined); }} multiline maxLength={2000} error={error} testID={`appeal-message-${decision.id}`} />
          <Button label="Send appeal" fullWidth loading={busy} onPress={() => void send()} testID={`appeal-send-${decision.id}`} />
        </>
      ) : (
        <Button label="Appeal" variant="secondary" fullWidth onPress={() => setWriting(true)} accessibilityHint={`Possible until ${day(decision.appealUntil!)}`} testID={`appeal-${decision.id}`} />
      )}
    </View>
  );
}

/** Every moderation decision about the viewer, with its reason and one appeal each. */
export function DecisionsScreen({ onBack }: { onBack: () => void }) {
  const { safetyRecords } = useData();
  const [decisions, setDecisions] = useState<MyDecisions | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setDecisions(await safetyRecords!.listDecisions());
    } catch {
      setFailed(true);
    }
  }, [safetyRecords]);
  useEffect(() => { if (safetyRecords) void load(); }, [load, safetyRecords]);

  return (
    <Screen padded={false} testID="decisions">
      <Header title="Decisions about you" onBack={onBack} />
      {decisions && decisions.items.length > 0 ? (
        <KeyboardAwareScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" bottomOffset={64}>
          {decisions.strikes > 0 ? (
            <AppText variant="caption" tone="secondary" testID="decisions-strikes">
              {`${decisions.strikes === 1 ? "1 copyright strike" : `${decisions.strikes} copyright strikes`} in the last 12 months. After three, accounts are normally suspended.`}
            </AppText>
          ) : null}
          {decisions.items.map((decision) => (
            <DecisionCard
              // A new state is a new card, so the appeal form closes once it is sent.
              key={`${decision.id}:${decision.appealedAt}`}
              decision={decision}
              onAppeal={async (message) => { await safetyRecords!.appeal(decision.id, message); await load(); }}
            />
          ))}
        </KeyboardAwareScrollView>
      ) : failed ? (
        <ErrorState title="Couldn't load this" message="Check your connection and try again." action={{ label: "Try again", icon: "refresh", onPress: () => void load(), testID: "decisions-retry" }} />
      ) : decisions ? (
        <EmptyState icon="checkmark-circle-outline" title="Nothing here" message="If we ever remove something of yours, you'll see why here and can ask us to look again." testID="decisions-empty" />
      ) : (
        <LoadingState label="Loading…" />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: layout.gutter, paddingBottom: layout.scrollEnd, gap: spacing.md },
  card: { padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel, gap: spacing.sm },
});
