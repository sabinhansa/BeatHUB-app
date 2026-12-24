import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { View } from "react-native";

import { requestAppleCredential, useAppleAvailable } from "@/src/auth/appleSignIn";
import { cleanCode, CODE_LENGTH, EntryState, isCompleteCode } from "@/src/auth/entryMachine";
import { EntryError, EntryLayout, OtpField } from "@/src/components/auth/EntryParts";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { AccountInfo, DeletionProof, toRepoError } from "@/src/repositories/sandboxRepository";
import { useData } from "@/src/store/DataContext";
import { spacing } from "@/src/theme";

/**
 * Deletes the account inside the app (App Review guideline 5.1.1(v)). It says what goes, then asks
 * for fresh proof: the Apple sheet for an Apple account, otherwise a code sent to the account's own
 * email. Deletion is immediate and there is no undo.
 */
export function DeleteAccountScreen() {
  const router = useRouter();
  const { sandboxAuth } = useData();
  const { showToast } = useToast();
  const appleHere = useAppleAvailable();
  const [info, setInfo] = useState<AccountInfo | null>(null);
  const [step, setStep] = useState<"explain" | "code">("explain");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<EntryState["error"]>(null);

  useEffect(() => {
    let active = true;
    sandboxAuth?.account().then((next) => { if (active) setInfo(next); }, () => { if (active) setError("network"); });
    return () => { active = false; };
  }, [sandboxAuth]);

  const useApple = Boolean(info?.apple && appleHere);
  const leave = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistProfile));

  const attempt = async (run: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (cause) {
      setError(toRepoError(cause).code);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (proof: DeletionProof) => {
    const { appleDisconnected } = await sandboxAuth!.deleteAccount(proof);
    // The retirement gate opens Welcome; the toast stays visible over it.
    showToast(
      appleDisconnected === false
        ? "Account deleted. To finish, remove BeatHUB under Sign in with Apple in your iPhone settings."
        : "Your account is deleted.",
      "success",
    );
  };

  const sendCode = () => attempt(async () => {
    await sandboxAuth!.requestDeletionCode();
    setCode("");
    setStep("code");
  });
  const confirmCode = () => attempt(() => remove({ kind: "code", code }));
  const confirmApple = () => attempt(async () => {
    const credential = await requestAppleCredential();
    if (credential) await remove({ kind: "apple", credential });
  });

  if (!sandboxAuth) return null;

  if (step === "code") {
    return (
      <EntryLayout
        title="Confirm it's you"
        line={`Enter the code we sent to ${info?.email ?? "your email"}. This deletes your account right away.`}
        onBack={() => { setStep("explain"); setError(null); }}
        testID="delete-account-code"
      >
        <OtpField value={code} length={CODE_LENGTH} onChangeText={(text) => { setCode(cleanCode(text)); setError(null); }} invalid={error === "code_expired"} editable={!busy} testID="delete-code-input" />
        {error ? <EntryError error={error} onRetry={() => void confirmCode()} testID="delete-code-error" /> : null}
        <Button label="Delete my account" variant="danger" fullWidth loading={busy} disabled={!isCompleteCode(code)} onPress={() => void confirmCode()} testID="delete-confirm" />
        <Button label="Send a new code" variant="link" size="sm" disabled={busy} onPress={() => void sendCode()} testID="delete-resend" />
      </EntryLayout>
    );
  }

  return (
    <EntryLayout title="Delete your account?" line="This is permanent. It can't be undone." onBack={leave} testID="delete-account">
      <View style={{ gap: spacing.sm }}>
        <AppText variant="body">Your profile, posts, listings, likes, saves and uploaded files are deleted.</AppText>
        <AppText variant="body">Demos other people recorded on your beats are deleted too, because they contain your beat.</AppText>
        <AppText variant="body">Sales stay on record without your account, and people who bought from you keep their files and licenses. Save your own purchases first: you lose access to them.</AppText>
      </View>
      {error ? <EntryError error={error} onRetry={() => void (useApple ? confirmApple() : sendCode())} testID="delete-error" /> : null}
      <Button
        label={useApple ? "Confirm with Apple and delete" : "Email me a code to confirm"}
        variant="danger"
        fullWidth
        loading={busy}
        disabled={!info}
        onPress={() => void (useApple ? confirmApple() : sendCode())}
        testID="delete-start"
      />
      <Button label="Keep my account" variant="secondary" fullWidth disabled={busy} onPress={leave} testID="delete-cancel" />
    </EntryLayout>
  );
}
