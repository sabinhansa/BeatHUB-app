import { useRouter } from "expo-router";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState } from "react";

import { requestAppleCredential } from "@/src/auth/appleSignIn";
import {
  cleanCode,
  entryReducer,
  EntryState,
  initialEntryState,
  isCompleteCode,
  isValidEmail,
  normalizeEmail,
} from "@/src/auth/entryMachine";
import type { Session } from "@/src/contracts/m1";
import { ROUTES, roleHome } from "@/src/navigation/routes";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";

interface EntryApi {
  state: EntryState;
  setEmail: (email: string) => void;
  /** Sends (or resends) the code. Resolves true when a code was sent. Never logs the address or the code. */
  sendCode: () => Promise<boolean>;
  /** Redeems the typed code. Resolves with the new session, or null when it failed (the state holds the error). */
  verify: (code: string) => Promise<Session | null>;
  anotherEmail: () => void;
  /** Opens the Apple sheet and signs in or up. Resolves null when cancelled or failed (the state holds the error). */
  continueWithApple: () => Promise<Session | null>;
  /** The name Apple shared on a first sign-in, to prefill the new profile. */
  suggestedName: string;
}

const EntryContext = createContext<EntryApi | undefined>(undefined);

/** Holds the sign-in flow across the email and code routes. Live mode only: it needs `sandboxAuth`. */
export function EntryProvider({ children }: { children: React.ReactNode }) {
  const { sandboxAuth } = useData();
  const [state, dispatch] = useReducer(entryReducer, initialEntryState);
  const [suggestedName, setSuggestedName] = useState("");

  const setEmail = useCallback((email: string) => dispatch({ type: "email_changed", email }), []);

  const sendCode = useCallback(async () => {
    if (!sandboxAuth) return false;
    if (!isValidEmail(state.email)) {
      dispatch({ type: "invalid_input", error: "invalid_email" });
      return false;
    }
    dispatch({ type: "send_started" });
    try {
      await sandboxAuth.requestCode(normalizeEmail(state.email));
      dispatch({ type: "send_succeeded", now: Date.now() });
      return true;
    } catch (cause) {
      dispatch({ type: "send_failed", code: toRepoError(cause).code });
      return false;
    }
  }, [sandboxAuth, state.email]);

  const verify = useCallback(async (raw: string) => {
    if (!sandboxAuth) return null;
    const code = cleanCode(raw);
    if (!isCompleteCode(code)) {
      dispatch({ type: "invalid_input", error: "invalid_code" });
      return null;
    }
    dispatch({ type: "verify_started" });
    try {
      const session = await sandboxAuth.verifyCode(normalizeEmail(state.email), code);
      if (session.status === "denied") {
        dispatch({ type: "verify_failed", code: session.error.code });
        return null;
      }
      dispatch({ type: "verify_succeeded" });
      return session;
    } catch (cause) {
      dispatch({ type: "verify_failed", code: toRepoError(cause).code });
      return null;
    }
  }, [sandboxAuth, state.email]);

  const continueWithApple = useCallback(async () => {
    if (!sandboxAuth) return null;
    dispatch({ type: "apple_started" });
    try {
      const credential = await requestAppleCredential();
      if (!credential) {
        dispatch({ type: "apple_cancelled" });
        return null;
      }
      setSuggestedName(credential.fullName ?? "");
      const session = await sandboxAuth.signInWithApple(credential);
      if (session.status === "denied") {
        dispatch({ type: "verify_failed", code: session.error.code });
        return null;
      }
      dispatch({ type: "verify_succeeded" });
      return session;
    } catch (cause) {
      dispatch({ type: "verify_failed", code: toRepoError(cause).code });
      return null;
    }
  }, [sandboxAuth]);

  const anotherEmail = useCallback(() => dispatch({ type: "use_another_email" }), []);

  const value = useMemo(() => ({ state, setEmail, sendCode, verify, anotherEmail, continueWithApple, suggestedName }), [sendCode, setEmail, state, anotherEmail, verify, continueWithApple, suggestedName]);
  return <EntryContext.Provider value={value}>{children}</EntryContext.Provider>;
}

export function useEntry(): EntryApi {
  const context = useContext(EntryContext);
  if (!context) throw new Error("useEntry must be used within EntryProvider");
  return context;
}

/** Leaves the entry routes once the session is usable: role home, or profile creation for a new account. */
export function useEntryRedirect(): void {
  const router = useRouter();
  const { user, role } = useApp();
  const { sandboxSession, profilePending } = useData();
  const status = sandboxSession?.status;
  useEffect(() => {
    if (status === "signed_in" && user && role) router.replace(roleHome(role));
    else if (status === "signed_out" && profilePending) router.replace(ROUTES.createProfile);
  }, [profilePending, role, router, status, user]);
}
