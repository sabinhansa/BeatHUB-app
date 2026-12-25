import { createFixtureSandboxRepository, FixtureScenario } from "@/src/repositories/fixtureSandboxRepository";
import { createDeviceMedia } from "@/src/repositories/deviceMedia";
import type { SandboxRepository } from "@/src/repositories/sandboxRepository";

export interface LiveEnv {
  url?: string;
  publishableKey?: string;
  /** Origin of the ingest service that checks and converts uploads. Without it a live app can read, and says so when someone posts. */
  ingestUrl?: string;
}

// Expo inlines `process.env.EXPO_PUBLIC_*` only for literal property reads, so each is spelled out.
const ENV_SOURCE = process.env.EXPO_PUBLIC_BEATHUB_DATA_SOURCE;
const ENV_LIVE: LiveEnv = {
  url: process.env.EXPO_PUBLIC_SUPABASE_URL,
  publishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  ingestUrl: process.env.EXPO_PUBLIC_BEATHUB_INGEST_URL,
};

/**
 * Single place that selects the sandbox adapter. `fixture` (the default, and the test default) needs no
 * network. `live` talks to the Supabase sandbox named by environment variables. Screens never import
 * a concrete adapter.
 */
export function selectSandboxRepository(
  source: string | undefined = ENV_SOURCE,
  scenario: FixtureScenario = { kind: "tester", profileId: "profile_ada" },
  live: LiveEnv = ENV_LIVE,
): SandboxRepository {
  if (source === "live") {
    if (!live.url || !live.publishableKey) {
      throw new Error("Live data source needs EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
    }
    // Loaded lazily so the fixture path never pulls in the Supabase client.
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { createLiveClient } = require("@/src/services/supabaseClient") as typeof import("@/src/services/supabaseClient");
    const { createLiveSandboxRepository } = require("@/src/repositories/liveSandboxRepository") as typeof import("@/src/repositories/liveSandboxRepository");
    /* eslint-enable @typescript-eslint/no-require-imports */
    return createLiveSandboxRepository({
      client: createLiveClient({ url: live.url, publishableKey: live.publishableKey }),
      apiUrl: live.url,
      ingestUrl: live.ingestUrl,
    });
  }
  if (source && source !== "fixture") throw new Error(`Unsupported BeatHUB data source: ${source}`);
  return createFixtureSandboxRepository({ scenario, device: createDeviceMedia() });
}
