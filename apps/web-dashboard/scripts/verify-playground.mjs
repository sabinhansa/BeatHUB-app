import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { playgroundIdentities, testerCount } from "./playground-fixtures.mjs";
import {
  client,
  latestMail,
  mailboxCode,
  ok,
  redeem,
  requestCode,
  sql,
} from "./sandbox-local.mjs";
import { seedBeat } from "./seed-sandbox-media.mjs";
import { download } from "./verify-sandbox-media.mjs";
import { verifySandboxModeration } from "./verify-sandbox-moderation.mjs";

const count = testerCount(process.env.BEATHUB_PLAYGROUND_TESTERS);
const identities = playgroundIdentities(count);
const [producer, artist] = identities;
// The seeded testers are invited, and these checks cover the invite-only mode.
sql("update private.account_settings set signup_mode = 'invite';");
const owner = identities.at(-3);
const revoked = identities.at(-2);
const outside = identities.at(-1);

// A freshly seeded stack has no verifier users, no orphaned media or Auth
// sessions, and no surviving mail from seed sign-ins or the previous run.
const totals = sql(`
  select count(*) from auth.users;
  select count(*) from auth.sessions;
  select count(*) from public.profiles;
  select count(*) from public.beta_invites;
  select count(*) from public.user_roles;
  select count(*) from public.sandbox_posts;
  select count(*) from storage.objects;
  select count(*) from private.sandbox_post_reactions;
  select count(*) from private.sandbox_reports;
  select count(*) from private.sandbox_blocks;
  select count(*) from private.sandbox_mutes;
  select count(*) from private.sandbox_moderation_audit;
`)
  .trim()
  .split(/\r?\n/)
  .map(Number);
assert.deepEqual(totals, [
  count + 2,
  0,
  count + 2,
  count + 2,
  1,
  3,
  4,
  2,
  2,
  1,
  1,
  0,
]);
const fixtureRows = sql(`
  select u.id, u.email, i.id, i.status, p.handle, p.role
  from auth.users u
  join public.beta_invites i on i.email = u.email
  join public.profiles p on p.id = u.id
  order by u.email;
  select user_id, role from public.user_roles order by user_id;
  select id, author_id, kind, title, created_at, beat_id, audio_path, cover_path
  from public.sandbox_posts order by id;
  select bucket_id, name, metadata->>'eTag' from storage.objects order by name;
  select path, owner_id, codec, bytes, duration_sec, width, height, sha256
  from private.sandbox_media order by path;
  select post_id, profile_id, kind, reacted_at from private.sandbox_post_reactions
  order by post_id, profile_id, kind;
  select * from private.sandbox_reports order by id;
  select * from private.sandbox_blocks order by actor_id, target_id;
  select * from private.sandbox_mutes order by actor_id, target_id;
`);
for (const { id, email, handle, role, access } of identities) {
  assert.equal(await latestMail(email), undefined, "Reset should clear mail");
  if (id) {
    const status = access === "revoked" ? access : "pending";
    assert.ok(
      fixtureRows.includes(
        `${id}|${email}|${id}|${status}|${handle}|${role}\n`,
      ),
      `Unexpected seeded identity: ${handle}`,
    );
  }
}
assert.ok(fixtureRows.includes(`${owner.id}|admin\n`));

async function signIn(identity) {
  const sb = client();
  const { token } = await requestCode(sb, identity.email);
  assert.ok(
    (await mailboxCode(identity.email)) === token,
    "Operator code lookup failed.",
  );
  const session = ok(await redeem(sb, identity.email, token)).session;
  assert.equal(session.user.id, identity.id);
  assert.equal(ok(await sb.rpc("sandbox_access_v1")), null);
  return { sb, token: session.access_token, id: identity.id };
}

const [a, b] = await Promise.all([signIn(producer), signIn(artist)]);
const read = ({ sb }) => sb.rpc("get_post_v1", { post_id: seedBeat });
const postA = ok(await read(a));
const postB = ok(await read(b));
const shared = ({ viewer, audio, cover, ...post }) => ({
  ...post,
  audio: { ...audio, url: null },
  cover: { ...cover, url: null },
});
assert.deepEqual(shared(postA), shared(postB));
assert.deepEqual(postA.viewer, { liked: false, saved: true });
assert.deepEqual(postB.viewer, { liked: true, saved: false });
assert.notEqual(
  postA.audio.url,
  postB.audio.url,
  "Media grants must be session-specific.",
);
assert.equal(postA.audio.durationSec, 10);
for (const [session, post] of [
  [a, postA],
  [b, postB],
]) {
  const audio = await download(post.audio.url, session.token, {
    Range: "bytes=0-3",
  });
  assert.equal(audio.status, 206);
  assert.equal(await audio.text(), "RIFF");
  const cover = await download(post.cover.url, session.token);
  assert.equal(cover.headers.get("content-type"), "image/png");
  assert.equal((await cover.arrayBuffer()).byteLength, post.cover.bytes);
}
assert.ok(!(await download(postA.audio.url, b.token)).ok);

const denied = client();
const code = await requestCode(denied, revoked.email);
assert.equal(
  (await redeem(denied, revoked.email, code.token)).error?.message,
  "revoked",
);
assert.equal(
  (await denied.auth.signInWithOtp({ email: outside.email })).error?.message,
  "not_invited",
);
assert.equal(await latestMail(outside.email), undefined);
const operator = await signIn(owner);
assert.equal(
  ok(await operator.sb.from("beta_invites").select("id")).length,
  count + 2,
);

await verifySandboxModeration({
  a,
  b,
  owner: operator,
  c: await signIn(identities[2]),
  revoked,
});
console.log(createHash("sha256").update(fixtureRows).digest("hex"));
