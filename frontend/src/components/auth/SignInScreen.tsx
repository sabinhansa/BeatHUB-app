import { useRouter } from "expo-router";
import React, { useEffect } from "react";

import { useEntry, useEntryRedirect } from "@/src/auth/EntryContext";
import { EntryError, EntryField, EntryLayout, entryStyles } from "@/src/components/auth/EntryParts";
import { Button } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useData } from "@/src/store/DataContext";

/**
 * Sign-in, live mode only: an email field and one Send code pill. Nothing else. A session that
 * could not be restored (revoked, forbidden, offline) lands here with its one-line message.
 * Forgiving input: spaces and capitals are fine, the entry machine normalises the address.
 */
export function SignInScreen() {
  const router = useRouter();
  const { sandboxAuth, sandboxSession, restoreSession } = useData();
  const { state, setEmail, sendCode } = useEntry();
  useEntryRedirect();

  useEffect(() => {
    if (!sandboxAuth) router.replace(ROUTES.welcome);
  }, [router, sandboxAuth]);

  const restoreFailure = sandboxSession?.status === "denied" ? sandboxSession.error.code : null;
  const error = state.error ?? restoreFailure;
  const sending = state.busy === "sending";

  const submit = async () => {
    if (await sendCode()) router.push(ROUTES.code);
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.welcome));

  return (
    <EntryLayout title="Sign in" line="We'll email you a 6 digit code." onBack={back} testID="sign-in">
      <EntryField
        label="Email"
        icon="mail-outline"
        value={state.email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={() => void submit()}
        editable={!sending}
        invalid={state.error === "invalid_email"}
        testID="sign-in-email"
      />
      {error ? (
        <EntryError
          error={error}
          onRetry={state.error ? () => void submit() : () => void restoreSession()}
          onBack={() => router.replace(ROUTES.welcome)}
          testID="sign-in-error"
        />
      ) : null}
      <Button label="Send code" fullWidth loading={sending} onPress={() => void submit()} style={entryStyles.cta} testID="sign-in-send" />
    </EntryLayout>
  );
}
