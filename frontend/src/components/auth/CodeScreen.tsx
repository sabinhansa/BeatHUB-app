import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";

import { cleanCode, CODE_LENGTH, isCompleteCode, normalizeEmail, RESEND_SECONDS, resendSecondsLeft } from "@/src/auth/entryMachine";
import { useEntry, useEntryRedirect } from "@/src/auth/EntryContext";
import { EntryError, EntryLayout, EntryStage, entryStyles, OtpField } from "@/src/components/auth/EntryParts";
import { AppText, Button } from "@/src/components/ui";
import { haptic, usePulse } from "@/src/motion";
import { ROUTES } from "@/src/navigation/routes";
import { useData } from "@/src/store/DataContext";

/**
 * Code entry: six boxes that verify once full, Verify to try again, a Resend text action that shows the 60 second interval, and Use
 * another email. The code is never stored or logged; it lives in this field only. A verified code
 * pulses the boxes and the button before the session moves on.
 */
export function CodeScreen() {
  const router = useRouter();
  const { sandboxAuth } = useData();
  const { state, sendCode, verify, anotherEmail } = useEntry();
  const [code, setCode] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const boxesPulse = usePulse(1.04);
  const buttonPulse = usePulse();
  useEntryRedirect();

  const left = resendSecondsLeft(state, now);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [left]);

  // A cold deep link to this route has no email to verify against.
  useEffect(() => {
    if (sandboxAuth && !state.email) router.replace(ROUTES.signIn);
  }, [router, sandboxAuth, state.email]);

  const verifying = state.busy === "verifying";
  const sending = state.busy === "sending";
  const codeError = state.error === "invalid_code" || state.error === "code_expired";

  // On success the session changes and useEntryRedirect leaves for role home or profile creation.
  const submit = async (value = code) => {
    if (await verify(value)) {
      boxesPulse.pulse();
      buttonPulse.pulse();
      haptic("success");
    }
  };

  // The sixth digit verifies by itself, so a typed, pasted or autofilled code needs no extra tap.
  const change = (text: string) => {
    const next = cleanCode(text);
    setCode(next);
    if (next !== code && isCompleteCode(next)) void submit(next);
  };

  const resend = async () => {
    if (await sendCode()) {
      setCode("");
      setNow(Date.now());
    }
  };

  const another = () => {
    anotherEmail();
    router.replace(ROUTES.signIn);
  };

  return (
    <EntryLayout
      title="Check your email"
      line={
        <View>
          <AppText variant="body" tone="secondary" align="center">Enter the code we sent to</AppText>
          <AppText variant="bodyStrong" align="center" numberOfLines={1} testID="code-email">{normalizeEmail(state.email)}</AppText>
        </View>
      }
      onBack={another}
      backLabel="Use another email"
      testID="sign-in-code"
    >
      <OtpField
        value={code}
        length={CODE_LENGTH}
        onChangeText={change}
        onSubmit={() => void submit()}
        invalid={codeError}
        editable={!verifying}
        pulseStyle={boxesPulse.style}
        testID="code-input"
      />
      {state.error ? (
        <EntryError
          error={state.error}
          onRetry={() => (isCompleteCode(code) ? void submit() : void resend())}
          onBack={another}
          testID="code-error"
        />
      ) : null}
      <EntryStage slot={3}>
        <Animated.View style={buttonPulse.style}>
          <Button label="Verify" fullWidth loading={verifying} disabled={!isCompleteCode(code)} onPress={() => void submit()} style={entryStyles.cta} testID="code-verify" />
        </Animated.View>
      </EntryStage>
      <EntryStage slot={4} style={entryStyles.actions}>
        <Button
          label={left > 0 ? `Resend in ${left}s` : "Resend"}
          variant="link"
          size="sm"
          disabled={left > 0 || sending}
          onPress={() => void resend()}
          accessibilityHint={`A new code can be sent every ${RESEND_SECONDS} seconds.`}
          testID="code-resend"
        />
        <Button label="Use another email" variant="link" size="sm" onPress={another} testID="code-other-email" />
      </EntryStage>
    </EntryLayout>
  );
}
