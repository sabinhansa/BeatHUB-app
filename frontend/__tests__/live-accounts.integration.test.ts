/**
 * Opt-in: the whole account lifecycle through the live adapter against the disposable local stack
 * (project `beathub-m1-local`). Skipped unless BEATHUB_LIVE_INTEGRATION=1. Needs the stack, Mailpit
 * on 54624, Docker on PATH (to age OTP resend limits) and BEATHUB_LOCAL_PUBLISHABLE_KEY.
 */
import { execFileSync } from "node:child_process";

import { createLiveSandboxRepository } from "@/src/repositories/liveSandboxRepository";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { createMemorySessionStorage } from "@/src/services/secureSessionStorage";
import { createLiveClient } from "@/src/services/supabaseClient";

// The playground when its address is set, else the plain local stack.
const API = process.env.BEATHUB_PLAYGROUND_URL ?? "http://127.0.0.1:54621";
const MAILPIT = process.env.BEATHUB_PLAYGROUND_URL ? "http://127.0.0.1:54724" : "http://127.0.0.1:54624";
const KEY = process.env.BEATHUB_LOCAL_PUBLISHABLE_KEY ?? "";
const suffix = Date.now().toString(36);
const EMAIL = `life.${suffix}@example.com`;
const HANDLE = `life_${suffix}`;

const seen = new Set<string>();
async function nextCode() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const search = await (await fetch(`${MAILPIT}/api/v1/search?${new URLSearchParams({ query: `to:${EMAIL}` })}`)).json();
    const id = search.messages?.[0]?.ID as string | undefined;
    if (id && !seen.has(id)) {
      seen.add(id);
      const detail = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json();
      const token = /<strong[^>]*>(\d{6})<\/strong>/.exec(detail.HTML)?.[1];
      if (token) return token;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("no code arrived");
}
const skipResendLimit = () =>
  execFileSync("docker", ["exec", "-i", process.env.BEATHUB_PLAYGROUND_URL ? "supabase_db_beathub-playground" : "supabase_db_beathub-m1-local", "psql", "-U", "postgres", "-d", "postgres", "-Atq"], {
    input: `update auth.users set recovery_sent_at = now() - interval '61 seconds', confirmation_sent_at = now() - interval '61 seconds' where email = '${EMAIL}';`,
  });
const device = () => createLiveSandboxRepository({ client: createLiveClient({ url: API, publishableKey: KEY }, createMemorySessionStorage()), apiUrl: API });
const codeOf = (run: Promise<unknown>) => run.then(() => "ok", (cause) => toRepoError(cause).code);

(process.env.BEATHUB_LIVE_INTEGRATION === "1" ? describe : describe.skip)("account lifecycle against the local stack", () => {
  jest.setTimeout(60_000);

  it("signs up, signs out everywhere, and deletes for good", async () => {
    const phone = device();
    await phone.auth.requestCode(EMAIL);
    expect(await codeOf(phone.auth.requestCode(EMAIL))).toBe("rate_limited");
    expect(await phone.auth.verifyCode(EMAIL, await nextCode())).toEqual({ status: "signed_out" });
    expect(await phone.auth.needsProfile()).toBe(true);
    expect(await phone.auth.handleAvailable("support")).toBe(false);
    expect(await phone.auth.handleAvailable(HANDLE)).toBe(true);
    await phone.auth.acceptTerms("test");
    await phone.auth.createProfile({ handle: HANDLE, displayName: "Life", role: "producer", avatar: null });
    expect(await phone.getSession()).toMatchObject({ status: "signed_in", profile: { handle: HANDLE } });
    expect(await phone.auth.account()).toEqual({ email: EMAIL, apple: false });

    // A second device, signed out from the first.
    const tablet = device();
    skipResendLimit();
    await tablet.auth.requestCode(EMAIL);
    expect(await tablet.auth.verifyCode(EMAIL, await nextCode())).toMatchObject({ status: "signed_in" });
    await phone.auth.signOutEverywhere();
    expect(await tablet.getSession()).toEqual({ status: "denied", error: { code: "forbidden", retryable: false } });

    skipResendLimit();
    await phone.auth.requestCode(EMAIL);
    await phone.auth.verifyCode(EMAIL, await nextCode());
    skipResendLimit();
    await phone.auth.requestDeletionCode();
    const code = await nextCode();
    expect(await codeOf(phone.auth.deleteAccount({ kind: "code", code: code === "000000" ? "111111" : "000000" }))).toBe("code_expired");
    expect(await phone.getSession()).toMatchObject({ status: "signed_in" });
    expect(await phone.auth.deleteAccount({ kind: "code", code })).toEqual({ appleDisconnected: null });
    expect(await phone.getSession()).toMatchObject({ status: "denied" });

    // The same address starts over with nothing left.
    const again = device();
    await again.auth.requestCode(EMAIL);
    await again.auth.verifyCode(EMAIL, await nextCode());
    expect(await again.auth.needsProfile()).toBe(true);
    skipResendLimit();
    await again.auth.requestDeletionCode();
    await again.auth.deleteAccount({ kind: "code", code: await nextCode() });
  });
});
