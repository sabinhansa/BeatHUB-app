// Exercises docs/demo-signups.md through Auth and PostgREST: signing up without an account, who can
// read and decide, what a decision does to the invite list, the data copy and account deletion.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { client, ok, redeem, requestCode, sql, url } from "./sandbox-local.mjs";

const suffix = randomBytes(4).toString("hex");
const address = (name) => `${name}.${suffix}@example.com`;
async function fails(request, message, code) {
  const { error } = await request;
  assert.equal(error?.message, message);
  assert.equal(error.code, code);
}
const forbidden = (request) => fails(request, "forbidden", "42501");
const denied = async (request) =>
  assert.equal((await request).error?.code, "42501");

async function signUp(name) {
  const sb = client();
  const { token } = await requestCode(sb, address(name));
  const { session } = ok(await redeem(sb, address(name), token));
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
const [ana, boss] = await Promise.all(["ana", "boss"].map(signUp));
sql(
  `insert into public.user_roles (user_id, role) values ('${boss.id}', 'admin');`,
);
const visitor = { sb: client() };
const submit = (who, name, email, link) =>
  who.sb.rpc("submit_demo_signup_v1", { name, email, link });
const list = (who, args = {}) => who.sb.rpc("list_demo_signups_v1", args);
const decide = (who, signup_id, status) =>
  who.sb.rpc("decide_demo_signup_v1", { signup_id, status });
const remove = (who, signup_id) =>
  who.sb.rpc("delete_demo_signup_v1", { signup_id });
const mine = (page) => page.items.filter(({ email }) => email.includes(suffix));
const invites = (name) =>
  sql(
    `select status from public.beta_invites where email = '${address(name)}';`,
  ).trim();

// Signing up needs no account, and a second try tells nothing and changes nothing
ok(await submit(visitor, "  Mia\n", ` MIA.${suffix}@Example.com `, " a.b/c "));
ok(await submit(visitor, "Somebody else", address("mia"), "other.link"));
ok(await submit(visitor, "Leo", address("leo"), ""));
ok(await submit(ana, "Ana", address("ana")));
const invalid = (request) => fails(request, "invalid_signup", "22023");
for (const name of ["", " \n ", null, "x".repeat(81)])
  await invalid(submit(visitor, name, address("bad")));
for (const email of [
  "",
  null,
  "nope",
  "a@b",
  "a b@c.de",
  `${"x".repeat(250)}@c.de`,
])
  await invalid(submit(visitor, "Bad", email));
await invalid(submit(visitor, "Bad", address("bad"), "x".repeat(301)));

// Only the owner reads and decides
const all = mine(ok(await list(boss)));
assert.deepEqual(
  all.map(({ name }) => name),
  ["Ana", "Leo", "Mia"],
  "newest first",
);
const [, leo, mia] = all;
assert.ok(Date.parse(mia.createdAt));
assert.deepEqual(mia, {
  id: mia.id,
  name: "Mia",
  email: address("mia"),
  link: "a.b/c",
  status: "new",
  createdAt: mia.createdAt,
  decidedAt: null,
});
assert.equal(leo.link, null);
await forbidden(list(ana));
await forbidden(decide(ana, mia.id, "accepted"));
await forbidden(remove(ana, mia.id));
await denied(list(visitor));
await denied(decide(visitor, mia.id, "accepted"));
await denied(remove(visitor, mia.id));
for (const who of [ana, boss, visitor]) {
  assert.ok(
    (await who.sb.schema("private").from("demo_signups").select()).error,
  );
  for (const table of ["artist_waitlist", "producer_waitlist"])
    await denied(who.sb.from(table).insert({ name: "x", email: "x@y.zz" }));
}

// Accepting invites the address, and taking it back removes that invite
const { counts } = ok(await list(boss));
ok(await decide(boss, mia.id, "accepted"));
ok(await decide(boss, mia.id, "accepted"));
assert.equal(invites("mia"), "pending");
const accepted = ok(await list(boss, { status: "accepted" }));
assert.deepEqual(accepted.counts, {
  ...counts,
  new: counts.new - 1,
  accepted: counts.accepted + 1,
});
assert.ok(mine(accepted)[0].decidedAt);
assert.equal(mine(ok(await list(boss, { status: "new" }))).length, 2);
ok(await decide(boss, mia.id, "denied"));
assert.equal(invites("mia"), "");
ok(await decide(boss, mia.id, "new"));
assert.equal(mine(ok(await list(boss))).at(-1).decidedAt, null);

// An invite that was there before is left alone
sql(
  `insert into public.beta_invites (email, role, status) values ('${address("leo")}', 'producer', 'sent');`,
);
ok(await decide(boss, leo.id, "accepted"));
ok(await decide(boss, leo.id, "denied"));
assert.equal(invites("leo"), "sent");

await fails(decide(boss, mia.id, "maybe"), "invalid_status", "22023");
await fails(decide(boss, randomUUID(), "denied"), "not_found", "P0002");
await fails(remove(boss, randomUUID()), "not_found", "P0002");

// Pages
const pages = [];
for (let cursor = null; ; ) {
  const page = ok(await list(boss, { page_limit: 1, cursor }));
  pages.push(...page.items.map(({ id }) => id));
  cursor = page.nextCursor;
  if (!cursor) break;
}
assert.deepEqual(
  pages,
  ok(await list(boss)).items.map(({ id }) => id),
);

// Forgetting somebody takes their invite along
ok(await decide(boss, mia.id, "accepted"));
ok(await remove(boss, mia.id));
assert.equal(invites("mia"), "");
assert.equal(mine(ok(await list(boss))).length, 2);

// The data copy holds the person's own signup, and deleting the account removes it
assert.deepEqual(
  ok(await ana.sb.rpc("export_my_data_v1")).demo_signup.map(({ name }) => name),
  ["Ana"],
);
ok(await ana.sb.rpc("delete_account_v1"));
assert.deepEqual(
  mine(ok(await list(boss))).map(({ name }) => name),
  ["Leo"],
);

// At most 500 an hour from everybody together
sql(`insert into private.demo_signups (name, email)
  select 'Flood', 'flood' || n || '.${suffix}@example.com' from generate_series(1, 500) n;`);
await fails(submit(visitor, "Late", address("late")), "slow_down", "54000");

sql(`delete from private.demo_signups where email like '%.${suffix}@example.com';
  delete from public.beta_invites where email like '%.${suffix}@example.com';
  delete from auth.users where id = '${boss.id}';
  update private.account_settings set signup_mode = '${startingMode}';`);
console.log(`Demo signups passed against ${url}.`);
