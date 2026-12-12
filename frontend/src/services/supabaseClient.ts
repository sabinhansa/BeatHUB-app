import { createClient } from "@supabase/supabase-js";

import type { LiveClient } from "@/src/repositories/liveSandboxRepository";
import { AuthStorage, defaultSessionStorage } from "@/src/services/secureSessionStorage";

export interface LiveConfig {
  url: string;
  publishableKey: string;
}

/** Builds the supabase-js client for the live sandbox adapter. Called only when the live source is selected. */
export function createLiveClient({ url, publishableKey }: LiveConfig, storage: AuthStorage = defaultSessionStorage()): LiveClient {
  const storageKey = "beathub.sandbox.auth";
  const client = createClient(url, publishableKey, {
    auth: {
      storage,
      storageKey,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
    global: {
      // A non-JWT publishable key must not be sent as a bearer token; the gateway takes it from `apikey`.
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (headers.get("Authorization") === `Bearer ${publishableKey}`) headers.delete("Authorization");
        return fetch(input, { ...init, headers });
      },
    },
  });
  const retireSession = async () => {
    // Same keys the Auth client clears on a successful local sign-out.
    await storage.removeItem(storageKey);
    await storage.removeItem(`${storageKey}-code-verifier`);
  };
  return Object.assign(client, { retireSession }) as unknown as LiveClient;
}
