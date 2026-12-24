import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { TextInput } from "react-native";
import Animated from "react-native-reanimated";

import { useEntry } from "@/src/auth/EntryContext";
import { MINIMUM_AGE, TERMS_VERSION } from "@/src/auth/terms";
import { EntryField, EntryLayout, EntryStage, entryStyles } from "@/src/components/auth/EntryParts";
import { LegalLink } from "@/src/components/safety/LegalLink";
import { AppText, Button, StaggerItem } from "@/src/components/ui";
import { haptic, usePulse } from "@/src/motion";
import type { ProductRole } from "@/src/contracts/m1";
import { ROUTES, roleHome } from "@/src/navigation/routes";
import { ContentRejectedError, ProfileInputError, REJECTED_TEXT, toRepoError } from "@/src/repositories/sandboxRepository";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";

/**
 * Everybody has the same kind of profile, so sign-up asks for no role. The backend contract still
 * stores one; every new profile gets the unified default (anyone can post and sell).
 */
const DEFAULT_ROLE: ProductRole = "producer";

const HANDLE_CHECK_MS = 350;
const HANDLE = /^[a-z0-9_]{3,24}$/;

/** Forgiving handle input: a leading @, capitals and spaces are fine; spaces become underscores. */
export function handleFromInput(raw: string): string {
  return raw.replace(/^\s*@+/, "").replace(/\s+/g, "_").toLowerCase();
}

export function profileInputMessage(reason: ProfileInputError["reason"]): string {
  switch (reason) {
    case "invalid_handle": return "Handle: 3 to 24 letters, numbers or _.";
    case "invalid_display_name": return "Enter a name.";
    case "handle_taken": return "That handle is taken.";
    case "invalid_avatar":
    case "invalid_details": return "Something went wrong.";
  }
}

/** One screen for an admitted tester with no profile yet: handle and name. Then Home. */
export function CreateProfileScreen() {
  const router = useRouter();
  const { user, role: appRole } = useApp();
  const { sandboxAuth, sandboxSession, profilePending } = useData();
  const [handle, setHandle] = useState("");
  const { suggestedName } = useEntry();
  const [displayName, setDisplayName] = useState(suggestedName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameInput = useRef<TextInput>(null);
  const done = usePulse();

  const status = sandboxSession?.status;
  useEffect(() => {
    if (status === "signed_in" && user && appRole) router.replace(roleHome(appRole));
    else if (status === "denied" || (status === "signed_out" && !profilePending)) router.replace(ROUTES.signIn);
  }, [appRole, profilePending, router, status, user]);

  // Says whether the handle is free while typing. Creating the profile still decides: a failed or
  // late check never blocks the button.
  const [checked, setChecked] = useState<{ handle: string; free: boolean } | null>(null);
  useEffect(() => {
    if (!sandboxAuth || !HANDLE.test(handle)) return;
    let current = true;
    const timer = setTimeout(() => {
      sandboxAuth.handleAvailable(handle).then((free) => { if (current) setChecked({ handle, free }); }, () => undefined);
    }, HANDLE_CHECK_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [handle, sandboxAuth]);
  const verdict = checked?.handle === handle ? checked : null;

  if (!sandboxAuth) return null;

  const submit = async () => {
    const clean = handle.trim().replace(/^@/, "").toLowerCase();
    if (!HANDLE.test(clean)) return setError(profileInputMessage("invalid_handle"));
    if (displayName.trim().length === 0) return setError(profileInputMessage("invalid_display_name"));
    setBusy(true);
    setError(null);
    try {
      await sandboxAuth.acceptTerms(TERMS_VERSION);
      await sandboxAuth.createProfile({ handle: clean, displayName: displayName.trim(), role: DEFAULT_ROLE, avatar: null });
      done.pulse();
      haptic("success");
    } catch (cause) {
      setError(cause instanceof ContentRejectedError ? REJECTED_TEXT : cause instanceof ProfileInputError ? profileInputMessage(cause.reason) : toRepoError(cause).retryable ? "Can't reach BeatHUB." : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const useAnother = () => {
    // The retirement gate shows progress and Retry, and opens Welcome once removal is confirmed.
    void sandboxAuth.signOut().catch(() => undefined);
  };

  const handleError = error === profileInputMessage("invalid_handle") || error === profileInputMessage("handle_taken");
  const nameError = error === profileInputMessage("invalid_display_name");

  return (
    <EntryLayout title="Create your profile" line="Pick the handle people will find you by." testID="create-profile">
      <EntryField
        label="Handle"
        icon="at"
        value={handle}
        onChangeText={(text) => { setHandle(handleFromInput(text)); setError(null); }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        maxLength={25}
        returnKeyType="next"
        onSubmitEditing={() => nameInput.current?.focus()}
        invalid={handleError || verdict?.free === false}
        testID="profile-handle"
      />
      {verdict && !error ? (
        <AppText variant="meta" tone={verdict.free ? "secondary" : "error"} accessibilityLiveRegion="polite" testID="profile-handle-status">
          {verdict.free ? `@${handle} is free.` : profileInputMessage("handle_taken")}
        </AppText>
      ) : null}
      <EntryField
        ref={nameInput}
        label="Display name"
        icon="person-outline"
        value={displayName}
        onChangeText={(text) => { setDisplayName(text); setError(null); }}
        autoComplete="name"
        textContentType="name"
        maxLength={60}
        returnKeyType="done"
        invalid={nameError}
        testID="profile-name"
      />
      {error ? (
        <StaggerItem index={0}>
          <AppText variant="meta" tone="error" accessibilityRole="alert" accessibilityLiveRegion="polite" testID="profile-error">{error}</AppText>
        </StaggerItem>
      ) : null}
      <EntryStage slot={3}>
        <Animated.View style={done.style}>
          <Button label="Create my profile" fullWidth loading={busy} onPress={() => void submit()} style={entryStyles.cta} testID="profile-continue" />
        </Animated.View>
      </EntryStage>
      <EntryStage slot={4}>
        <AppText variant="meta" tone="secondary" align="center" testID="profile-terms">
          {`By creating a profile you confirm that you're ${MINIMUM_AGE} or older and accept the `}
          <LegalLink page="terms">Terms</LegalLink>
          {" and the "}
          <LegalLink page="privacy">Privacy Policy</LegalLink>
          {"."}
        </AppText>
        <Button label="Use another email" variant="link" size="sm" onPress={useAnother} testID="profile-other-email" />
      </EntryStage>
    </EntryLayout>
  );
}
