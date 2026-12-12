import { useEffect } from "react";

import type { Profile } from "@/src/contracts/m1";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import type { SessionUser } from "@/src/types";

/** The app user for a live profile. No email is kept: the profile does not carry one and the app never stores it. */
export function userFromProfile(profile: Profile): SessionUser {
  return { id: profile.id, email: "", name: profile.displayName, handle: `@${profile.handle}` };
}

/**
 * Keeps the app's user and role equal to the live sandbox session (live mode only). A valid session
 * signs the app in with the profile's role. Any other resolved state signs the app out, so a
 * leftover demo identity or a revoked session never reaches a role home.
 */
export function LiveSessionBridge() {
  const { sandboxAuth, sandboxSession } = useData();
  const { ready, user, role, loginAs, logout, completeOnboarding } = useApp();
  const live = sandboxAuth !== null;
  const status = sandboxSession?.status ?? null;
  const profile = sandboxSession?.status === "signed_in" ? sandboxSession.profile : null;

  useEffect(() => {
    if (!live || !ready || status === null) return;
    if (profile) {
      if (user?.id !== profile.id || user.name !== profile.displayName || user.handle !== `@${profile.handle}` || role !== profile.role) {
        loginAs(userFromProfile(profile), profile.role);
        completeOnboarding();
      }
    } else if (user) {
      logout();
    }
  }, [completeOnboarding, live, loginAs, logout, profile, ready, role, status, user]);

  return null;
}
