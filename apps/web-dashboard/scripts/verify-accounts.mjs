// Exercises docs/accounts.md through Auth, PostgREST and Storage with separate sessions: open
// sign-up, the invite-only switch, suspension, terms, handles and account deletion.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { client, ok, redeem, requestCode, sql, url } from "./sandbox-local.mjs";

const suffix = randomBytes(4).toString("hex");
const email = (name) => `${name}.${suffix}@example.com`;
const handle = (name) => `${name}_${suffix}`;
const access = async (sb) => ok(await sb.rpc("sandbox_access_v1"));
const mode = (value) =>
  sql(`update private.account_settings set signup_mode = '${value}';`);

async function fails(request, message, code) {
  const { error } = await request;
  assert.equal(error?.message, message);
  if (code) assert.equal(error.code, code);
}

async function signIn(name, previous) {
  const sb = client();
  sql(
    `update auth.users set recovery_sent_at = now() - interval '61 seconds' where email = '${email(name)}';`,
  );
  const code = await requestCode(sb, email(name), previous);
  const { session } = ok(await redeem(sb, email(name), code.token));
  return { sb, id: session.user.id, session, messageId: code.messageId };
}

async function signUp(name) {
  const person = await signIn(name);
  ok(await person.sb.rpc("accept_terms_v1", { version: "test-1" }));
  ok(
    await person.sb.from("profiles").insert({
      handle: handle(name),
      display_name: name,
      role: "producer",
    }),
  );
  return person;
}

const startingMode = sql(
  "select signup_mode from private.account_settings;",
).trim();
mode("open");

// Anyone can sign up with an email code, and nobody else.
const anon = client();
assert.ok((await anon.from("profiles").select()).error);
assert.ok((await anon.rpc("handle_available_v1", { candidate: "abc" })).error);
assert.ok((await anon.rpc("delete_account_v1")).error);
const ana = await signUp("ana");
const ben = await signUp("ben");
assert.equal(await access(ana.sb), null);
assert.equal(
  sql(
    `select terms_version from private.accounts where user_id = '${ana.id}';`,
  ).trim(),
  "test-1",
);

// A password never opens the product, even for a confirmed account.
sql(
  `update auth.users set encrypted_password = extensions.crypt('${suffix}-password', extensions.gen_salt('bf')) where id = '${ben.id}';`,
);
await fails(
  client().auth.signInWithPassword({
    email: email("ben"),
    password: `${suffix}-password`,
  }),
  "forbidden",
);

// Apple sessions follow the same rule. The provider itself needs Apple, so this calls the hooks.
const hook = (name, event) =>
  JSON.parse(
    sql(`select private.${name}('${JSON.stringify(event)}'::jsonb);`).trim(),
  );
const sessionId = JSON.parse(
  Buffer.from(ana.session.access_token.split(".")[1], "base64url"),
).session_id;
const tokenEvent = (method, amr) => ({
  user_id: ana.id,
  authentication_method: method,
  claims: { session_id: sessionId, amr: [{ method: amr, timestamp: 1 }] },
});
const minted = (method, amr) =>
  hook("sandbox_access_token_v1", tokenEvent(method, amr));
assert.equal(minted("oauth", "oauth").claims.account_session, true);
assert.equal(minted("token_refresh", "oauth").claims.account_session, true);
assert.equal(minted("token_refresh", "password").error.message, "forbidden");
assert.equal(minted("recovery", "recovery").error.message, "forbidden");
const signupEvent = (provider) => ({
  user: { email: email("new"), app_metadata: { provider } },
});
const admitted = (provider) =>
  hook("sandbox_before_user_created_v1", signupEvent(provider)).error?.message;
assert.equal(admitted("apple"), undefined);
assert.equal(admitted("email"), undefined);
assert.equal(admitted("google"), "not_invited");

// Handles: availability, reserved names and duplicates.
const available = async (candidate) =>
  ok(await ana.sb.rpc("handle_available_v1", { candidate }));
assert.equal(await available(handle("free")), true);
assert.equal(await available(handle("ana")), true, "your own handle");
assert.equal(await available(handle("ben")), false);
for (const name of ["admin", "beathub_help", "ab", "Upper", "", null])
  assert.equal(await available(name), false, `${name} is not available`);
const rename = (person, name) =>
  person.sb.from("profiles").update({ handle: name }).eq("id", person.id);
await fails(rename(ana, "support"), "handle_taken", "23505");
await fails(rename(ana, "beathub"), "handle_taken", "23505");
assert.equal((await rename(ana, handle("ben"))).error?.code, "23505");

// One person can never act as another, and nobody can grant themselves a staff role.
await rename(ben, "stolen").eq("id", ana.id);
ok(
  await ana.sb.from("profiles").update({ display_name: "x" }).eq("id", ben.id),
);
assert.equal(
  ok(await ana.sb.from("profiles").select("display_name").eq("id", ben.id))[0]
    .display_name,
  "ben",
);
assert.ok(
  (await ana.sb.from("user_roles").insert({ user_id: ana.id, role: "admin" }))
    .error,
);
assert.ok(
  (
    await ana.sb.rpc("set_account_suspended_v1", {
      invite_id: ben.id,
      suspended: true,
      reason: "no",
    })
  ).error,
);

// Suspension ends access at once, also for a token that has not expired. Lifting it needs a new sign-in.
const suspend = (value) =>
  sql(
    `select private.set_account_suspended_v1('${ben.id}', ${value}, 'test');`,
  );
suspend(true);
assert.equal(await access(ben.sb), "revoked");
assert.deepEqual((await ben.sb.from("profiles").select()).data ?? [], []);
await fails(ben.sb.auth.refreshSession(), "revoked");
suspend(false);
const benOld = client(ben.session.access_token);
assert.equal(await access(benOld), "forbidden");
const benAgain = await signIn("ben", ben.messageId);
assert.equal(await access(benAgain.sb), null);

// Signing out everywhere ends the other device at once.
const benPhone = await signIn("ben", benAgain.messageId);
ok(await benPhone.sb.auth.signOut({ scope: "global" }));
assert.equal(await access(client(benAgain.session.access_token)), "forbidden");

// Invite-only mode shuts out open accounts and strangers, and reopening restores them.
mode("invite");
try {
  assert.equal(await access(ana.sb), "not_invited");
  await fails(
    client().auth.signInWithOtp({ email: email("stranger") }),
    "not_invited",
  );
} finally {
  mode("open");
}
assert.equal(await access(ana.sb), null);
// An invite added later does not end the session, and revoking it does.
sql(
  `insert into public.beta_invites (email, role) values ('${email("ana")}', 'artist');`,
);
assert.equal(await access(ana.sb), null);
sql(
  `update public.beta_invites set status = 'revoked' where email = '${email("ana")}';`,
);
assert.equal(await access(ana.sb), "revoked");
sql(`delete from public.beta_invites where email = '${email("ana")}';`);

// Deletion. Give Ana content that other people touched: a beat Ben liked, saved and recorded over.
const ids = {
  beat: randomUUID(),
  benDemo: randomUUID(),
  benBeat: randomUUID(),
  anaDemo: randomUUID(),
  listing: randomUUID(),
};
const ben2 = await signIn("ben", benPhone.messageId);
const media = (person) => `${person.id}/take.wav`;
for (const person of [ana, ben]) {
  sql(`
    insert into storage.objects (bucket_id, name, owner_id, version, metadata)
    values ('sandbox-audio', '${media(person)}', '${person.id}', '${randomUUID()}',
      '{"mimetype":"audio/wav","size":100,"cacheControl":"max-age=0"}');
    insert into private.sandbox_media (path, owner_id, bucket, content_type, bytes, duration_sec)
    values ('${media(person)}', '${person.id}', 'sandbox-audio', 'audio/wav', 100, 10);
  `);
}
sql(`
  insert into public.sandbox_posts (id, kind, author_id, title, audio_path, bpm, genre, mood, tags) values
    ('${ids.beat}', 'beat', '${ana.id}', 'Ana beat', '${media(ana)}', 90, 'Trap', 'Dark', '{}'),
    ('${ids.benBeat}', 'beat', '${ben.id}', 'Ben beat', '${media(ben)}', 90, 'Trap', 'Dark', '{}');
  insert into public.sandbox_posts (id, kind, author_id, title, audio_path, beat_id) values
    ('${ids.benDemo}', 'demo', '${ben.id}', 'Ben on Ana', '${media(ben)}', '${ids.beat}'),
    ('${ids.anaDemo}', 'demo', '${ana.id}', 'Ana on Ben', '${media(ana)}', '${ids.benBeat}');
  insert into public.listings (id, seller_id, type, title, art_color, art_ink, audio_path, post_id)
    values ('${ids.listing}', '${ana.id}', 'beat', 'Ana listing', '#000000', '#FFFFFF', '${media(ana)}', '${ids.beat}');
`);
// Open accounts have no invite and can still react.
ok(await ben2.sb.rpc("like_post_v1", { post_id: ids.beat }));
ok(await ben2.sb.rpc("save_beat_v1", { post_id: ids.beat }));
ok(await ana.sb.rpc("like_post_v1", { post_id: ids.benBeat }));
ok(await ana.sb.rpc("set_mute_v1", { target_id: ben.id, enabled: true }));

const age = (minutes) =>
  sql(
    `update auth.sessions set created_at = now() - interval '${minutes} minutes' where user_id = '${ana.id}';`,
  );
age(11);
await fails(ana.sb.rpc("delete_account_v1"), "reauth_required", "P0001");
assert.equal(await access(ana.sb), null, "a refused deletion changes nothing");
age(1);
ok(await ana.sb.rpc("delete_account_v1"));

assert.equal(await access(ana.sb), "forbidden");
assert.deepEqual((await ana.sb.from("profiles").select()).data ?? [], []);
assert.ok((await ana.sb.auth.refreshSession()).error);
// No row anywhere in the app's own tables still names the person, except the sweep list.
const columns = sql(`
  select format('%I.%I.%I', n.nspname, c.relname, a.attname)
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
    and a.atttypid in ('uuid'::regtype, 'text'::regtype, 'jsonb'::regtype);
`)
  .trim()
  .split("\n");
const traces = sql(
  columns
    .map((column) => {
      const [schema, table, name] = column.split(".");
      return `select '${column}' from ${schema}.${table} where ${name}::text like '%${ana.id}%' or ${name}::text ilike '%${email("ana")}%'`;
    })
    .join(" union ") + ";",
)
  .trim()
  .split("\n");
assert.deepEqual(traces, ["private.account_deletions.user_id"]);

// Ben keeps everything of his own except the demo made on the deleted beat.
assert.equal(await access(ben2.sb), null);
const benPosts = ok(
  await ben2.sb.from("sandbox_posts").select("id").eq("author_id", ben.id),
);
assert.deepEqual(
  benPosts.map(({ id }) => id),
  [ids.benBeat],
);

// The worker is told to remove Ana's stored files and nobody else's.
// It sweeps every 15 seconds, so it may have removed them already.
const [swept, stored] = sql(`
  select coalesce((select string_agg(path, ',') from public.sweep_sandbox_uploads_v1()), '');
  select coalesce(string_agg(name, ','), '') from storage.objects
    where name in ('${media(ana)}', '${media(ben)}');`).split("\n");
assert.ok(swept.includes(media(ana)) || !stored.includes(media(ana)));
assert.ok(!swept.includes(media(ben)) && stored.includes(media(ben)));
assert.ok(
  (await ben2.sb.rpc("sweep_sandbox_uploads_v1")).error,
  "only the worker can sweep",
);

// The address is free again, and the new account starts empty.
const anaNew = await signIn("ana", ana.messageId);
assert.notEqual(anaNew.id, ana.id);
assert.deepEqual(
  ok(await anaNew.sb.from("profiles").select().eq("id", anaNew.id)),
  [],
);

// Leave no fixture people behind.
for (const person of [anaNew, ben2])
  ok(await person.sb.rpc("delete_account_v1"));
sql(`
  set session_replication_role = replica;
  delete from storage.objects where name in ('${media(ana)}', '${media(ben)}');
  delete from private.account_deletions where user_id in ('${ana.id}', '${anaNew.id}', '${ben.id}');
`);
mode(startingMode);
console.log(`Accounts passed against ${url}.`);
