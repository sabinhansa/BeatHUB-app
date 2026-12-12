import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { storage } from "@/src/utils/storage";
import { Role, Session, SessionUser } from "@/src/types";

const KEYS = {
  session: "bh.v2.session",
  onboarding: "bh.v2.hasSeenOnboarding",
  legacyRole: "bh.role",
  legacyUser: "bh.user",
  legacyOnboarding: "bh.hasSeenOnboarding",
};

interface AppState {
  ready: boolean;
  role: Role | null;
  user: SessionUser | null;
  currentBeatId: string | null;
  playingBeatId: string | null;
  setRole: (role: Role) => void;
  loginAs: (user: SessionUser, role?: Role) => void;
  logout: () => void;
  hasSeenOnboarding: boolean;
  completeOnboarding: () => void;
  setCurrentBeat: (id: string | null) => void;
  togglePlay: (id: string) => void;
  playBeat: (id: string) => void;
  stopPlay: () => void;
}

const AppContext = createContext<AppState | undefined>(undefined);

export const DEMO_USER: SessionUser = {
  id: "producer_kaiyo",
  email: "demo@beathub.app",
  name: "Kaiyo",
  handle: "@kaiyo",
};

export function mockUserFromEmail(emailInput: string): SessionUser {
  const email = emailInput.trim().toLowerCase() || "you@beathub.app";
  if (email === DEMO_USER.email) return DEMO_USER;
  const stem = email.split("@")[0].replace(/[^a-z0-9_-]/g, "") || "you";
  return { id: `mock:${email}`, email, name: stem, handle: `@${stem}` };
}

function parseLegacy<Value>(value: unknown, fallback: Value): Value {
  if (typeof value !== "string") return (value as Value) ?? fallback;
  try {
    return JSON.parse(value) as Value;
  } catch {
    return fallback;
  }
}

function normalizeLegacyUser(value: unknown): SessionUser | null {
  const parsed = parseLegacy<Record<string, unknown> | null>(value, null);
  if (!parsed || typeof parsed.email !== "string") return null;
  const fallback = mockUserFromEmail(parsed.email);
  return {
    id: typeof parsed.id === "string" ? parsed.id : fallback.id,
    email: parsed.email,
    name: typeof parsed.name === "string" ? parsed.name : fallback.name,
    handle: typeof parsed.handle === "string" ? parsed.handle : fallback.handle,
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [role, setRoleState] = useState<Role | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [currentBeatId, setCurrentBeatId] = useState<string | null>(null);
  const [playingBeatId, setPlayingBeatId] = useState<string | null>(null);
  const [hasSeenOnboarding, setHasSeenOnboarding] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [session, onboarding] = await Promise.all([
          storage.getItem<Session | null>(KEYS.session, null),
          storage.getItem<boolean | null>(KEYS.onboarding, null),
        ]);
        if (session?.user) {
          const normalizedUser = session.user.email === DEMO_USER.email ? DEMO_USER : session.user;
          const normalizedRole = session.role === "artist" || session.role === "producer" ? session.role : null;
          setUser(normalizedUser);
          setRoleState(normalizedRole);
          if (normalizedUser.id !== session.user.id || normalizedRole !== session.role) {
            await storage.setItem(KEYS.session, { user: normalizedUser, role: normalizedRole });
          }
        } else {
          const [legacyUser, legacyRole] = await Promise.all([
            storage.getItem<unknown>(KEYS.legacyUser, null),
            storage.getItem<unknown>(KEYS.legacyRole, null),
          ]);
          const migratedUser = normalizeLegacyUser(legacyUser);
          const migratedRole = parseLegacy<Role | null>(legacyRole, null);
          if (migratedUser) {
            setUser(migratedUser);
            setRoleState(migratedRole === "artist" || migratedRole === "producer" ? migratedRole : null);
            await storage.setItem(KEYS.session, { user: migratedUser, role: migratedRole === "artist" || migratedRole === "producer" ? migratedRole : null });
          }
        }
        if (onboarding === true) setHasSeenOnboarding(true);
        if (onboarding === null) {
          const legacy = await storage.getItem<unknown>(KEYS.legacyOnboarding, null);
          const seen = parseLegacy<boolean>(legacy, false);
          setHasSeenOnboarding(seen);
          if (seen) await storage.setItem(KEYS.onboarding, true);
        }
      } catch (cause) {
        console.error("[session] Failed to hydrate local session", cause);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const setRole = useCallback((nextRole: Role) => {
    setRoleState(nextRole);
    setPlayingBeatId(null);
    setUser((currentUser) => {
      if (currentUser) void storage.setItem(KEYS.session, { user: currentUser, role: nextRole });
      return currentUser;
    });
  }, []);

  const loginAs = useCallback((nextUser: SessionUser, nextRole?: Role) => {
    const roleValue = nextRole ?? null;
    setUser(nextUser);
    setRoleState(roleValue);
    void storage.setItem(KEYS.session, { user: nextUser, role: roleValue });
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setRoleState(null);
    setCurrentBeatId(null);
    setPlayingBeatId(null);
    void storage.removeItem(KEYS.session);
    void storage.removeItem(KEYS.legacyUser);
    void storage.removeItem(KEYS.legacyRole);
  }, []);

  const completeOnboarding = useCallback(() => {
    setHasSeenOnboarding(true);
    void storage.setItem(KEYS.onboarding, true);
  }, []);

  const setCurrentBeat = useCallback((id: string | null) => setCurrentBeatId(id), []);
  const togglePlay = useCallback((id: string) => setPlayingBeatId((current) => current === id ? null : id), []);
  const stopPlay = useCallback(() => setPlayingBeatId(null), []);
  const playBeat = useCallback((id: string) => setPlayingBeatId(id), []);

  const value = useMemo<AppState>(() => ({
    ready,
    role,
    user,
    currentBeatId,
    playingBeatId,
    setRole,
    loginAs,
    logout,
    hasSeenOnboarding,
    completeOnboarding,
    setCurrentBeat,
    togglePlay,
    playBeat,
    stopPlay,
  }), [completeOnboarding, currentBeatId, hasSeenOnboarding, loginAs, logout, playBeat, playingBeatId, ready, role, setCurrentBeat, setRole, stopPlay, togglePlay, user]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppState {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used within AppProvider");
  return context;
}
