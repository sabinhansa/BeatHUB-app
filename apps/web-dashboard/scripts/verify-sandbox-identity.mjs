import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import {
  client,
  key,
  ok,
  quiet,
  redeem,
  requestCode,
  sql,
  url,
} from "./sandbox-local.mjs";
import { seedBeat } from "./seed-sandbox-media.mjs";
import {
  verifyRevokedMedia,
  verifySandboxMedia,
} from "./verify-sandbox-media.mjs";
import {
  verifyReactionDenial,
  verifySandboxReactions,
} from "./verify-sandbox-reactions.mjs";

const suffix = randomBytes(4).toString("hex");
const email = (name) => `${name}.${suffix}@example.com`;
const fixturePassword = randomUUID();

async function directAuth(path, body, status, code) {
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  assert.equal(
    response.status,
    status,
    `${path}: ${result.error_code ?? result.code ?? "unexpected response"}`,
  );
  assert.ok(
    result.error_code === code ||
      result.msg === code ||
      result.message === code,
    `${path}: expected ${code}`,
  );
}

// These checks cover the invite-only mode. Open sign-up is checked by verify-accounts.mjs.
sql("update private.account_settings set signup_mode = 'invite';");

const ownerId = randomUUID();
const legacyId = randomUUID();
sql(`
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, raw_app_meta_data, created_at, updated_at)
  values
    ('00000000-0000-0000-0000-000000000000', '${ownerId}', 'authenticated', 'authenticated', '${email("owner")}',
      extensions.crypt('${fixturePassword}', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}', now(), now()),
    ('00000000-0000-0000-0000-000000000000', '${legacyId}', 'authenticated', 'authenticated', '${email("legacy")}',
      extensions.crypt('${fixturePassword}', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}', now(), now());
  insert into public.user_roles (user_id, role) values ('${ownerId}', 'admin');
`);

const owner = client();
ok(
  await owner.auth.signInWithPassword({
    email: email("owner"),
    password: fixturePassword,
  }),
);
assert.equal(ok(await owner.rpc("sandbox_access_v1")), "not_invited");
assert.deepEqual(ok(await owner.from("profiles").select()), []);

const stranger = client();
assert.equal(
  (await stranger.auth.signInWithOtp({ email: email("stranger") })).error
    ?.message,
  "not_invited",
);
await directAuth(
  "otp",
  { email: email("direct"), create_user: true },
  403,
  "not_invited",
);
await directAuth(
  "signup",
  { email: email("signup"), password: fixturePassword },
  403,
  "not_invited",
);
await directAuth(
  "token?grant_type=password",
  { email: email("legacy"), password: fixturePassword },
  403,
  "not_invited",
);
assert.ok((await stranger.from("profiles").select()).error);

async function invite(name) {
  return ok(
    await owner
      .from("beta_invites")
      .insert({ email: email(name).toUpperCase(), role: "artist" })
      .select()
      .single(),
  );
}

async function setStatus(id, status) {
  ok(
    await owner
      .from("beta_invites")
      .update({ status })
      .eq("id", id)
      .select("id")
      .single(),
  );
}

const inviteAlice = await invite("alice");
assert.equal(
  (
    await owner
      .from("beta_invites")
      .insert({ email: email("alice"), role: "producer" })
  ).error?.code,
  "23505",
);
const inviteBob = await invite("bob");
await invite("expired");
const expired = client();
const expiredCode = await requestCode(expired, email("expired"));
// Age the fixture server-side so the test does not depend on a ten-minute sleep.
sql(
  `update auth.users set confirmation_sent_at = now() - interval '11 minutes' where email = '${email("expired")}';`,
);
assert.equal(
  (await redeem(expired, email("expired"), expiredCode.token)).error?.code,
  "otp_expired",
);

const alice = client();
const aliceCode = await requestCode(alice, email("alice"));
const aliceSession = ok(
  await redeem(alice, email("alice"), aliceCode.token),
).session;
assert.equal(
  (await redeem(client(), email("alice"), aliceCode.token)).error?.code,
  "otp_expired",
);
assert.equal(ok(await alice.rpc("sandbox_access_v1")), null);
const aliceId = aliceSession.user.id;
const aliceProfile = {
  handle: `alice_${suffix}`,
  display_name: "Alice Fixture",
  role: "artist",
};
ok(await alice.from("profiles").insert(aliceProfile).select().single());
const newHandle = `fixture_${suffix}`;
const avatar = {
  path: `${aliceId}/fixture.png`,
  url: null,
  contentType: "image/png",
  bytes: 32,
  durationSec: null,
};
// A photo counts only once the upload worker has stored it.
assert.equal(
  (await alice.from("profiles").update({ avatar }).eq("id", aliceId)).error
    ?.message,
  "invalid_avatar",
);
const updated = ok(
  await alice
    .from("profiles")
    .update({
      handle: newHandle,
      display_name: "Alice Updated",
      role: "producer",
    })
    .eq("id", aliceId)
    .select()
    .single(),
);
assert.equal(updated.avatar, null);
assert.equal(updated.handle, newHandle);
assert.equal(updated.role, "producer");
assert.equal(updated.display_name, "Alice Updated");
assert.equal(
  (await alice.from("profiles").update({ role: "admin" }).eq("id", aliceId))
    .error?.code,
  "23514",
);
assert.equal(
  (await alice.from("profiles").update({ handle: "UPPER" }).eq("id", aliceId))
    .error?.code,
  "23514",
);
assert.equal(
  (
    await alice
      .from("profiles")
      .update({ avatar: { ...avatar, path: "other/fixture.png" } })
      .eq("id", aliceId)
  ).error?.message,
  "invalid_avatar",
);
assert.ok(
  (await alice.from("user_roles").insert({ user_id: aliceId, role: "admin" }))
    .error,
);
assert.ok(
  (
    await alice
      .from("beta_invites")
      .insert({ email: email("extra"), role: "artist" })
  ).error,
);
assert.deepEqual(
  ok(
    await alice
      .from("beta_invites")
      .update({ status: "revoked" })
      .eq("id", inviteAlice.id)
      .select(),
  ),
  [],
);

const bob = client();
const bobCode = await requestCode(bob, email("bob"));
const bobSession = ok(await redeem(bob, email("bob"), bobCode.token)).session;
const bobId = bobSession.user.id;
assert.equal(
  (await bob.from("profiles").insert({ ...aliceProfile, handle: newHandle }))
    .error?.code,
  "23505",
);
assert.equal(
  (
    await alice
      .from("profiles")
      .insert({ ...aliceProfile, id: bobId, handle: `fake_${suffix}` })
  ).error?.code,
  "42501",
);
ok(
  await bob
    .from("profiles")
    .insert({ ...aliceProfile, handle: `bob_${suffix}` }),
);
assert.deepEqual(
  ok(
    await alice
      .from("profiles")
      .update({ role: "producer" })
      .eq("id", bobId)
      .select(),
  ),
  [],
);
assert.equal(
  ok(await alice.from("profiles").select("id").eq("id", bobId).single()).id,
  bobId,
);

await verifySandboxMedia({
  alice,
  aliceId,
  aliceToken: aliceSession.access_token,
  bob,
  bobId,
  bobToken: bobSession.access_token,
  owner,
  stranger,
});
await verifySandboxReactions({
  alice,
  aliceId,
  aliceToken: aliceSession.access_token,
  bob,
  bobId,
  owner,
  stranger,
  legacyId,
  legacyEmail: email("legacy"),
});

const refreshed = ok(await alice.auth.refreshSession()).session;
assert.equal(
  ok(await client(refreshed.access_token).rpc("sandbox_access_v1")),
  null,
);
const oldAlice = client(refreshed.access_token);
const signedBeforeRevoke = ok(
  await oldAlice.rpc("get_post_v1", { post_id: seedBeat }),
).audio.url;
await setStatus(inviteAlice.id, "revoked");
await verifyReactionDenial(oldAlice, "revoked");
assert.deepEqual(
  ok(await bob.rpc("get_post_v1", { post_id: seedBeat })).counts,
  {
    likes: 1,
    saves: 1,
    demos: 1,
    ...quiet,
  },
);
assert.equal(
  sql(`select count(*) from private.sandbox_post_reactions
  where profile_id = '${aliceId}';`).trim(),
  "0",
);
await verifyRevokedMedia(
  oldAlice,
  aliceId,
  refreshed.access_token,
  signedBeforeRevoke,
);
assert.equal(ok(await oldAlice.rpc("sandbox_access_v1")), "revoked");
assert.deepEqual(ok(await oldAlice.from("profiles").select()), []);
assert.deepEqual(
  ok(
    await oldAlice
      .from("profiles")
      .update({ role: "artist" })
      .eq("id", aliceId)
      .select(),
  ),
  [],
);

const reentry = client();
const deniedCode = await requestCode(
  reentry,
  email("alice"),
  aliceCode.messageId,
);
assert.equal(
  (await redeem(reentry, email("alice"), deniedCode.token)).error?.message,
  "revoked",
);
await setStatus(inviteBob.id, "suspended");
await verifyReactionDenial(client(bobSession.access_token), "revoked");
assert.equal(
  sql(`select count(*) from private.sandbox_post_reactions
  where profile_id = '${bobId}';`).trim(),
  "0",
);
assert.equal(
  ok(await client(bobSession.access_token).rpc("sandbox_access_v1")),
  "revoked",
);
assert.equal((await bob.auth.refreshSession()).error?.message, "revoked");

await setStatus(inviteAlice.id, "pending");
assert.equal(ok(await oldAlice.rpc("sandbox_access_v1")), "forbidden");
await verifyReactionDenial(oldAlice, "forbidden");
assert.equal((await alice.auth.refreshSession()).error?.message, "forbidden");
sql(
  `update auth.users set recovery_sent_at = now() - interval '61 seconds' where email = '${email("alice")}';`,
);
const restoredCode = await requestCode(
  reentry,
  email("alice"),
  deniedCode.messageId,
);
ok(await redeem(reentry, email("alice"), restoredCode.token));
assert.equal(ok(await reentry.rpc("sandbox_access_v1")), null);
assert.deepEqual(ok(await reentry.rpc("list_saved_beats_v1")), {
  items: [],
  nextCursor: null,
});

console.log(
  "Sandbox reactions passed: idempotency, concurrency, parent saves, private paging, replay and reaction cleanup.",
);
console.log(
  "Sandbox identity passed: OTP, expiry, replay, direct Auth, profile RLS, owner invites, revocation, suspension and restore.",
);
