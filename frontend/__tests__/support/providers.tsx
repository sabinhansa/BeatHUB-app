// Shared test harness for the issue 34 screens: signed-in demo user over the fixture sandbox.
import React, { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/src/components/ToastProvider";
import { createFixtureSandboxRepository, FixtureSandboxRepository } from "@/src/repositories/fixtureSandboxRepository";
import { AppProvider, DEMO_USER, useApp } from "@/src/store/AppContext";
import { DataProvider } from "@/src/store/DataContext";
import type { Role, SessionUser } from "@/src/types";

export const NEW_USER: SessionUser = { id: "user_new", email: "new@beathub.app", name: "New Tester", handle: "@new_tester" };

export const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

export function tester(options: Parameters<typeof createFixtureSandboxRepository>[0] extends infer O ? Partial<O> : never = {}): FixtureSandboxRepository {
  return createFixtureSandboxRepository({ scenario: { kind: "tester", profileId: "profile_cy" }, ...options } as Parameters<typeof createFixtureSandboxRepository>[0]);
}

function Login({ role, user }: { role: Role; user: SessionUser }) {
  const { loginAs } = useApp();
  useEffect(() => { loginAs(user, role); }, [loginAs, role, user]);
  return null;
}

export function Providers({ children, sandbox = tester(), role = "artist", user = DEMO_USER }: { children: React.ReactNode; sandbox?: FixtureSandboxRepository; role?: Role; user?: SessionUser }) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider>
        <Login role={role} user={user} />
        <DataProvider sandbox={sandbox}><ToastProvider>{children}</ToastProvider></DataProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}
