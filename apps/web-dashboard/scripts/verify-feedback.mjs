// Exercises docs/feedback.md through Auth and PostgREST: sending, retries, limits, who can read it,
// the data copy and account deletion.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { client, ok, redeem, requestCode, sql, url } from "./sandbox-local.mjs";

const suffix = randomBytes(4).toString("hex");
async function fails(request, message, code) {
  const { error } = await request;
  assert.equal(error?.message, message);
  assert.equal(error.code, code);
}
const invalid = (request) => fails(request, "invalid_feedback", "22023");
const forbidden = (request) => fails(request, "forbidden", "42501");
const denied = async (request) =>
  assert.equal((await request).error?.code, "42501");

async function signUp(name) {
  const sb = client();
  const email = `${name}.${suffix}@example.com`;
  const { token } = await requestCode(sb, email);
  const { session } = ok(await redeem(sb, email, token));
  ok(await sb.rpc("accept_terms_v1", { version: "test-1" }));
  ok(
    await sb.from("profiles").insert({
      handle: `${name}_${suffix}`,
      display_name: name,
      role: "producer",
    }),
  );
  return { sb, id: session.user.id };
}

const startingMode = sql(
  "select signup_mode from private.account_settings;",
).trim();
sql("update private.account_settings set signup_mode = 'open';");
const [ana, ben, boss] = await Promise.all(["ana", "ben", "boss"].map(signUp));
sql(
  `insert into public.user_roles (user_id, role) values ('${boss.id}', 'admin');`,
);
const send = (who, message, feedback_id = randomUUID(), platform = "ios") =>
  who.sb.rpc("submit_feedback_v1", {
    feedback_id,
    message,
    platform,
    app_version: "1.0.0",
  });
const list = (who, args = {}) => who.sb.rpc("list_feedback_v1", args);
const mark = (who, feedback_id, handled = true) =>
  who.sb.rpc("set_feedback_handled_v1", { feedback_id, handled });
const mine = (page) =>
  page.items.filter(({ sender }) => [ana.id, ben.id].includes(sender.id));

// Sending
const first = randomUUID();
ok(await send(ana, "  Love the feed\n", first));
ok(await send(ana, "A retry changes nothing", first));
await invalid(send(ben, "Somebody else's id", first));
for (const message of ["", "  \n ", null, "x".repeat(2001)])
  await invalid(send(ana, message));
await invalid(send(ana, "Hello", randomUUID(), "windows"));
await invalid(send(ana, "Hello", null));
ok(await send(ana, "x".repeat(2000)));
ok(await send(ben, "The recorder is loud", undefined, "web"));

// Only the owner reads it
await forbidden(list(ana));
await forbidden(mark(ana, first));
const visitor = { sb: client() };
await denied(send(visitor, "Hello"));
await denied(list(visitor));
await denied(mark(visitor, first));
for (const who of [ana, boss, visitor])
  assert.ok((await who.sb.schema("private").from("feedback").select()).error);

const all = mine(ok(await list(boss)));
assert.deepEqual(
  all.map(({ sender }) => sender.handle),
  [`ben_${suffix}`, `ana_${suffix}`, `ana_${suffix}`],
  "newest first",
);
const { createdAt, ...shown } = all[2];
assert.ok(Date.parse(createdAt));
assert.deepEqual(shown, {
  id: first,
  message: "Love the feed",
  platform: "ios",
  appVersion: "1.0.0",
  handledAt: null,
  sender: { id: ana.id, handle: `ana_${suffix}`, displayName: "ana" },
});

// Pages, and marking as handled
const pages = [];
for (let cursor = null; ; ) {
  const page = ok(await list(boss, { page_limit: 1, cursor }));
  pages.push(...page.items.map(({ id }) => id));
  cursor = page.nextCursor;
  if (!cursor) break;
}
assert.deepEqual(
  pages,
  ok(await list(boss, { page_limit: 50 })).items.map(({ id }) => id),
);
const { open } = ok(await list(boss));
ok(await mark(boss, first));
assert.equal(ok(await list(boss)).open, open - 1);
assert.equal(mine(ok(await list(boss))).length, 2);
assert.ok(
  mine(ok(await list(boss, { open_only: false }))).find(
    ({ id }) => id === first,
  ).handledAt,
);
ok(await mark(boss, first, false));
assert.equal(mine(ok(await list(boss))).length, 3);
await fails(mark(boss, randomUUID()), "not_found", "P0002");

// The data copy holds the sender's own messages only
const copy = ok(await ben.sb.rpc("export_my_data_v1")).feedback;
assert.deepEqual(
  copy.map(({ message }) => message),
  ["The recorder is loud"],
);

// At most 20 an hour, and none are left after the account is deleted
for (let sent = 1; sent < 20; sent += 1) ok(await send(ben, `Note ${sent}`));
await fails(send(ben, "One too many"), "slow_down", "54000");
sql(`delete from auth.users where id in ('${ana.id}', '${ben.id}', '${boss.id}');
  update private.account_settings set signup_mode = '${startingMode}';`);
assert.equal(
  sql(
    `select count(*) from private.feedback where profile_id in ('${ana.id}', '${ben.id}');`,
  ).trim(),
  "0",
);
console.log(`Feedback passed against ${url}.`);
