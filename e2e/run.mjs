// Runs every live test against a running playground (docs/end-to-end-tests.md):
// the app's own adapter first, then two people clicking through the exported app.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Stack } from "../apps/web-dashboard/scripts/playground-stack.mjs";
import {
  localUrl,
  playground,
} from "../apps/web-dashboard/scripts/playground-targets.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const frontend = join(here, "../frontend");
const stack = new Stack(playground);
const publishableKey = stack.publishableKey();
const webDir =
  process.env.E2E_WEB_DIR ?? mkdtempSync(join(tmpdir(), "beathub-web-"));
const env = {
  ...process.env,
  CI: "1",
  BEATHUB_LOCAL_STACK: playground.id,
  BEATHUB_LOCAL_PUBLISHABLE_KEY: publishableKey,
  BEATHUB_LOCAL_SECRET_KEY: stack.secretKey(),
  BEATHUB_LIVE_INTEGRATION: "1",
  BEATHUB_PLAYGROUND_URL: localUrl(playground.api),
  BEATHUB_PLAYGROUND_KEY: publishableKey,
  E2E_WEB_DIR: webDir,
  EXPO_PUBLIC_BEATHUB_DATA_SOURCE: "live",
  // The gateway in server.mjs: Supabase plus the payments function.
  EXPO_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54800",
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
  EXPO_PUBLIC_BEATHUB_INGEST_URL: localUrl(playground.ingest),
};

let failed = false;
function run(name, command, args, cwd) {
  console.log(`\n== ${name}`);
  const { status } = spawnSync(command, args, { cwd, env, stdio: "inherit" });
  if (status !== 0) failed = true;
  return status === 0;
}
/** The suites sign in as the same seeded people, and Auth sends one code a minute per address. */
const forgetCodeLimits = () =>
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      `supabase_db_${playground.id}`,
      "psql",
      "-U",
      "postgres",
      "-Atq",
    ],
    {
      input:
        "update auth.users set recovery_sent_at = now() - interval '61 seconds', confirmation_sent_at = now() - interval '61 seconds';",
    },
  );

for (const file of readdirSync(join(frontend, "__tests__"))) {
  // live-sandbox needs an invite-only stack of its own.
  if (
    !/^live-.*\.integration\.test\.ts$/.test(file) ||
    file.startsWith("live-sandbox.")
  )
    continue;
  forgetCodeLimits();
  run(file, "npx", ["jest", "--runInBand", `__tests__/${file}`], frontend);
}
if (
  run(
    "Web export",
    "npx",
    ["expo", "export", "-p", "web", "--output-dir", webDir],
    frontend,
  )
)
  run("Two people in the app", "npm", ["test"], here);
if (!process.env.E2E_WEB_DIR) rmSync(webDir, { recursive: true, force: true });
process.exitCode = failed ? 1 : 0;
