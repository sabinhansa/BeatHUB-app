// Checks that need no database. The full flows are in verify-commerce.mjs.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { renderLicence } from "../supabase/functions/payments/licence.ts";
import { servePayments, StripeStub } from "./payments-local.mjs";

let stub;
before(async () => {
  stub = await new StripeStub().start();
});
after(() => stub.stop());
const serve = (env) =>
  servePayments({
    supabaseUrl: "http://127.0.0.1:9",
    secretKey: "sb_secret_test",
    stub,
    env,
  });

test("live keys are refused until somebody switches them on", async () => {
  for (const key of ["sk_live_x", "rk_live_x", "something"]) {
    const { run } = await serve({ STRIPE_SECRET_KEY: key });
    const { status, body } = await run();
    assert.deepEqual([status, body.code], [503, "live_key_refused"]);
  }
});

test("missing keys turn payments off instead of failing open", async () => {
  for (const env of [
    { STRIPE_SECRET_KEY: "" },
    { PAYMENTS_RUN_SECRET: "" },
    { SUPABASE_URL: "" },
  ])
    assert.equal((await (await serve(env)).run()).body.code, "not_configured");
  const { event } = await serve({ STRIPE_WEBHOOK_SECRETS: "" });
  assert.equal((await event({ type: "x" })).body.code, "not_configured");
});

test("only a signed webhook is read", async () => {
  const { post } = await serve();
  for (const headers of [{}, { "stripe-signature": "t=1,v1=00" }]) {
    const { status, body } = await post("webhook", { type: "x" }, headers);
    assert.deepEqual([status, body.code], [400, "invalid_signature"]);
  }
});

test("a database outage during a webhook makes Stripe try again", async () => {
  const { event } = await serve();
  assert.equal((await event({ type: "x" })).status, 502);
});

test("the way back only leads to the app", async () => {
  const { call } = await serve();
  const back = (to, path = "payouts", result = "done") =>
    call(`back?${new URLSearchParams({ to, path, result })}`);
  assert.equal(
    (await back("beathub://")).headers.get("location"),
    "beathub://payouts?result=done",
  );
  for (const args of [
    ["https://evil.test/"],
    ["beathub://", "../settings"],
    ["beathub://", "payouts", "x&y"],
  ])
    assert.equal((await back(...args)).status, 400);
});

const terms = {
  streams: null,
  copies: 0,
  musicVideos: 1,
  radio: true,
  performances: 10,
  stems: true,
  creditRequired: true,
};
const document = {
  template: "lease-v1",
  number: "BH-2026-000000000000",
  issuedAt: "2026-12-24T10:00:00Z",
  orderId: "order",
  licensor: { name: "Ștefan Țăndărică", handle: "stefan" },
  licensee: "Влад 山田 🎧 " + "x".repeat(200),
  title: "A".repeat(120),
  type: "beat",
  bpm: 140,
  musicalKey: "F♯ minor",
  option: "Premium WAV lease",
  files: ["MP3", "WAV"],
  terms,
  priceCents: 4999,
  currency: "usd",
};

test("every licence renders, with any name, and the same way twice", async () => {
  for (const template of ["lease-v1", "exclusive-v1", "free-v1", "kit-v1"]) {
    const input = {
      ...document,
      template,
      terms: template === "kit-v1" ? null : terms,
    };
    const first = await renderLicence(input, true);
    assert.equal(Buffer.from(first.subarray(0, 5)).toString(), "%PDF-");
    assert.ok(first.length < 200_000);
    const second = await renderLicence(input, true);
    assert.ok(Buffer.from(first).equals(Buffer.from(second)));
  }
});
