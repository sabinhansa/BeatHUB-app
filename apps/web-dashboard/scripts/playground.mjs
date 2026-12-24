import { networkInterfaces } from "node:os";
import {
  catalogIdentities,
  playgroundIdentities,
  testerCount,
} from "./playground-fixtures.mjs";
import { Stack, preflight } from "./playground-stack.mjs";
import { localUrl, playground, verification } from "./playground-targets.mjs";

const usage =
  "Usage: playground up [--testers N] | verify | reset | down | code <identity>";

function parse([command, ...args]) {
  if (command === "up") {
    if (!args.length) return { command, count: testerCount() };
    if (args.length === 2 && args[0] === "--testers")
      return { command, count: testerCount(args[1]) };
  }
  if (command === "code" && args.length === 1)
    return { command, identity: args[0].trim().toLowerCase() };
  if (
    ["verify", "down", "reset", "--help", "-h"].includes(command) &&
    !args.length
  )
    return { command };
  throw new Error(usage);
}

function printEndpoints(count, key) {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter(
      (nic) =>
        nic?.family === "IPv4" &&
        !nic.internal &&
        !nic.address.startsWith("169.254."),
    );
  const origins = [
    ...new Set(lan.map(({ address }) => `http://${address}:${playground.api}`)),
  ];
  console.log(`Host API  ${localUrl(playground.api)}`);
  console.log(
    `LAN API   ${origins.join("  ") || "No LAN IPv4 address detected"}`,
  );
  console.log(`Android   http://10.0.2.2:${playground.api}`);
  console.log(`Mailpit   ${localUrl(playground.mail)}`);
  console.log(`Ingest    ${localUrl(playground.ingest)}`);
  console.log("\nApp environment (use any reachable API above)");
  console.log("EXPO_PUBLIC_BEATHUB_DATA_SOURCE=live");
  console.log(`EXPO_PUBLIC_SUPABASE_URL=${localUrl(playground.api)}`);
  console.log(`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${key}`);
  console.log(`EXPO_PUBLIC_BEATHUB_INGEST_URL=${localUrl(playground.ingest)}`);
  console.log("\nSeeded identities");
  for (const { email, role, access } of playgroundIdentities(count))
    console.log(`  ${email.padEnd(32)} ${role.padEnd(9)} ${access}`);
  console.log(
    `\nDemo catalog people (sign in as any of them)\n  ${catalogIdentities()
      .map(({ email }) => email)
      .join("\n  ")}`,
  );
}

async function startSeeded(stack, count) {
  const key = await stack.start(count);
  console.log(
    "Seeding deterministic identities, posts, media, reactions and moderation...",
  );
  console.log(stack.runFixture("./seed-sandbox-media.mjs", key, count));
  return key;
}

async function startDemo(stack, count) {
  const key = await startSeeded(stack, count);
  console.log(stack.runFixture("./seed-catalog.mjs", key, count));
  return key;
}

async function verify(stack) {
  const count = testerCount();
  if (stack.owned()) stack.stop();
  const verifyCleanRun = async () => {
    const key = await startSeeded(stack, count);
    console.log(
      "Checking separate OTP sessions, signed playback and moderation...",
    );
    const fingerprint = stack.runFixture("./verify-playground.mjs", key, count);
    console.log(stack.runFixture("./verify-access.mjs", key, count));
    console.log(stack.runFixture("./verify-core-catalog.mjs", key, count));
    console.log(stack.runFixture("./verify-feed.mjs", key, count));
    console.log(stack.runFixture("./verify-accounts.mjs", key, count));
    console.log(stack.runFixture("./verify-safety.mjs", key, count));
    console.log(stack.runFixture("./verify-feedback.mjs", key, count));
    console.log(stack.runFixture("./verify-demo-signups.mjs", key, count));
    console.log(stack.runFixture("./verify-media-pipeline.mjs", key, count));
    console.log(stack.runFixture("./verify-messages.mjs", key, count));
    console.log(stack.runFixture("./verify-commerce.mjs", key, count));
    console.log(
      "Running the sandbox identity, media and reaction verifiers...",
    );
    console.log(stack.runFixture("./verify-sandbox-identity.mjs", key, count));
    console.log(stack.runFixture("./verify-sandbox-ingest.mjs", key, count));
    stack.cli(
      "db",
      "advisors",
      "--type",
      "security",
      "--level",
      "error",
      "--fail-on",
      "error",
    );
    console.log("Security advisor passed with no errors.");
    // The second run must find everything in place.
    for (const added of [/ [1-9]\d* new audio/, / 0 new audio/]) {
      const report = stack.runFixture("./seed-catalog.mjs", key, count);
      if (!added.test(report)) throw new Error(`Demo catalog seed: ${report}`);
      console.log(report);
    }
    return fingerprint;
  };

  try {
    const first = await verifyCleanRun();
    stack.stop();
    const second = await verifyCleanRun();
    if (!/^[0-9a-f]{64}$/.test(first) || first !== second)
      throw new Error("The two clean runs produced different seed data.");
    console.log(
      `Reset, separate sessions, signed media, moderation and deterministic seed passed (${first}).`,
    );
  } finally {
    stack.stop();
  }
}

async function main() {
  const { command, count, identity } = parse(process.argv.slice(2));
  if (command === "--help" || command === "-h") {
    console.log(usage);
    return;
  }
  if (command === "code" && (!process.stdin.isTTY || !process.stdout.isTTY))
    throw new Error("Open a private interactive terminal to retrieve a code.");
  preflight();
  const stack = new Stack(command === "verify" ? verification : playground);

  await stack.locked(async () => {
    switch (command) {
      case "up":
        printEndpoints(count, await startDemo(stack, count));
        break;
      case "verify":
        await verify(stack);
        break;
      case "reset": {
        if (!stack.owned())
          throw new Error("Playground is down. Run playground up first.");
        const testers = testerCount(stack.testerCount());
        stack.stop();
        printEndpoints(testers, await startDemo(stack, testers));
        break;
      }
      case "down":
        stack.stop();
        console.log("Playground is down.");
        break;
      case "code": {
        process.env.BEATHUB_LOCAL_STACK = playground.id;
        process.env.BEATHUB_LOCAL_PUBLISHABLE_KEY = stack.publishableKey();
        const account = [
          ...playgroundIdentities(stack.testerCount()),
          ...catalogIdentities(),
        ].find(
          ({ email, handle }) => identity === email || identity === handle,
        );
        if (!account || !["admitted", "owner"].includes(account.access))
          throw new Error("Select a seeded admitted tester or owner.");
        const { mailboxCode } = await import("./sandbox-local.mjs");
        const token = await mailboxCode(account.email);
        if (!token)
          throw new Error("No current code. Request one in the app first.");
        process.stdout.write(`${token}\n`);
        break;
      }
    }
  });
}

try {
  await main();
} catch (error) {
  console.error(`Playground: ${error.message}`);
  process.exitCode = 1;
}
