import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import {
  localUrl,
  playground,
  sandbox,
  verification,
} from "./playground-targets.mjs";

const targetId = process.env.BEATHUB_LOCAL_STACK ?? sandbox.id;
const target = [sandbox, playground, verification].find(
  ({ id }) => id === targetId,
);
assert.ok(target, "Unknown disposable sandbox target");
export const url = localUrl(target.api);
export const ingestUrl = target.ingest ? localUrl(target.ingest) : null;
const mailpit = localUrl(target.mail);
export const key = process.env.BEATHUB_LOCAL_PUBLISHABLE_KEY;
assert.ok(
  key?.startsWith("sb_publishable_"),
  "Set the disposable stack's publishable key",
);

export function sql(input) {
  return execFileSync(
    "docker",
    [
      "exec",
      "-i",
      `supabase_db_${target.id}`,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-Atq",
    ],
    { input, encoding: "utf8" },
  );
}

export function client(accessToken) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(accessToken && { accessToken: async () => accessToken }),
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (headers.get("Authorization") === `Bearer ${key}`)
          headers.delete("Authorization");
        return fetch(input, { ...init, headers });
      },
    },
  });
}

/** The counts of a seeded post nobody has commented on, shared or played (docs/feed.md). */
export const quiet = { comments: 0, shares: 0, plays: 0 };

export function ok(result) {
  assert.equal(result.error, null, result.error?.message);
  return result.data;
}

async function findMail(address) {
  const query = new URLSearchParams({ query: `to:${address}` });
  const response = await fetch(`${mailpit}/api/v1/search?${query}`, {
    signal: AbortSignal.timeout(3000),
  });
  assert.ok(response.ok, "Mailpit search failed");
  const { messages } = await response.json();
  return messages?.find(
    (message) =>
      message.Subject === "BeatHUB sign-in code" &&
      message.To.some(({ Address }) => Address.toLowerCase() === address),
  );
}

export async function latestMail(address) {
  return (await findMail(address))?.ID;
}

async function messageCode(messageId) {
  const detail = await fetch(
    `${mailpit}/api/v1/message/${encodeURIComponent(messageId)}`,
    {
      signal: AbortSignal.timeout(3000),
    },
  );
  assert.ok(detail.ok, "Mailpit message read failed");
  const token = (await detail.json()).HTML?.match(
    /<strong[^>]*>(\d{6})<\/strong>/,
  )?.[1];
  assert.ok(token, "Email must include a six-digit OTP");
  return token;
}

export async function mailboxCode(address) {
  const message = await findMail(address);
  if (!message || !(Date.now() - Date.parse(message.Created) < 600_000))
    return null;
  return messageCode(message.ID);
}

export async function deleteMail(messageId) {
  const response = await fetch(`${mailpit}/api/v1/messages`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ IDs: [messageId] }),
    signal: AbortSignal.timeout(3000),
  });
  assert.ok(response.ok, "Could not clear the internal seed email");
}

async function readCode(address, previousMessage) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const messageId = await latestMail(address);
    if (messageId && messageId !== previousMessage) {
      return { messageId, token: await messageCode(messageId) };
    }
    await setTimeout(250);
  }
  assert.fail("Mailpit did not receive an OTP");
}

export async function requestCode(sb, address, previousMessage) {
  ok(await sb.auth.signInWithOtp({ email: address }));
  return readCode(address, previousMessage);
}

export function redeem(sb, address, token) {
  return sb.auth.verifyOtp({ email: address, token, type: "email" });
}
