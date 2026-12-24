// Checks the permissions of the whole database instead of one feature, so a new table or function
// that forgets its rules fails here even when nobody wrote a test for it.
import assert from "node:assert/strict";
import { sql } from "./sandbox-local.mjs";

const rows = (query) => sql(query).trim().split("\n").filter(Boolean);
const APP = "('public', 'private')";
const FUNCTIONS = `pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ${APP}`;

assert.deepEqual(
  rows(`select c.oid::regclass from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and n.nspname in ${APP} and not c.relrowsecurity;`),
  [],
  "every table needs row level security",
);
assert.deepEqual(
  rows(
    `select p.oid::regprocedure::text from ${FUNCTIONS} and has_function_privilege('anon', p.oid, 'execute') order by 1;`,
  ),
  [
    "submit_demo_signup_v1(text,text,text)",
    "submit_takedown_notice_v1(jsonb)",
    "takedown_notice_status_v1(uuid,text)",
  ],
  "signed-out visitors may only ask to join the demo, send a takedown notice and check it",
);
assert.deepEqual(
  rows(`select p.oid::regprocedure from ${FUNCTIONS} and p.prosecdef
    and not coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%';`),
  [],
  "a function with raised rights must pin its search_path",
);
assert.deepEqual(
  rows(`select c.oid::regclass from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'v' and n.nspname in ${APP}
      and not coalesce(array_to_string(c.reloptions, ','), '') like '%security_invoker=true%';`),
  [],
  "a view must apply the reader's own rules",
);
// Members write to these tables directly, and row rules decide which rows. Everything else goes
// through a function. Signed-out visitors write to no table at all.
const writable = (role) =>
  rows(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'v') and n.nspname in ${APP}
      and (has_table_privilege('${role}', c.oid, 'insert, update, delete')
        or has_any_column_privilege('${role}', c.oid, 'insert, update'))
    order by 1;`);
assert.deepEqual(writable("anon"), []);
assert.deepEqual(writable("authenticated"), [
  "artist_waitlist",
  "beats",
  "beta_invites",
  "demos",
  "producer_waitlist",
  "profiles",
  "sandbox_post_reactions",
  "sandbox_posts",
]);
assert.deepEqual(
  rows("select id from storage.buckets where public order by 1;"),
  ["sandbox-avatars"],
  "only profile photos are public",
);
console.log(
  "Access passed: row security, signed-out visitors, raised rights, direct writes and buckets.",
);
