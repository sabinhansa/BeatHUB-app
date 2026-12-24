// Exercises docs/safety.md through Auth and PostgREST with separate sessions: the text filter,
// reports, takedown notices, decisions, appeals, strikes, rights declarations and the data copy.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { client, ok, redeem, requestCode, sql, url } from "./sandbox-local.mjs";

const suffix = randomBytes(4).toString("hex");
const email = (name) => `${name}.${suffix}@example.com`;

async function fails(request, message, code) {
  const { error } = await request;
  assert.equal(error?.message, message);
  if (code) assert.equal(error.code, code);
}
const invalid = (request, message) => fails(request, message, "22023");
const missing = (request) => fails(request, "not_found", "P0002");
const forbidden = (request) => fails(request, "forbidden", "42501");

async function signUp(name) {
  const sb = client();
  const { token } = await requestCode(sb, email(name));
  const { session } = ok(await redeem(sb, email(name), token));
  ok(await sb.rpc("accept_terms_v1", { version: "test-1" }));
  ok(
    await sb.from("profiles").insert({
      handle: `${name}_${suffix}`,
      display_name: name,
      role: "producer",
    }),
  );
  return { sb, id: session.user.id, session };
}
const call = (who, fn, args) => who.sb.rpc(`${fn}_v1`, args);

const startingMode = sql(
  "select signup_mode from private.account_settings;",
).trim();
sql("update private.account_settings set signup_mode = 'open';");
const people = await Promise.all(["maya", "noah", "omar", "mod"].map(signUp));
const [maya, noah, omar, mod] = people;
sql(
  `insert into public.user_roles (user_id, role) values ('${mod.id}', 'admin');`,
);
const anon = { sb: client() };

// Maya's content: three posts, a listing and a comment.
const posts = [randomUUID(), randomUUID(), randomUUID()];
const listing = randomUUID();
const audio = `${maya.id}/take.wav`;
sql(`
  insert into storage.objects (bucket_id, name, owner_id, version, metadata) values
    ('sandbox-audio', '${audio}', '${maya.id}', '${randomUUID()}', '{"mimetype":"audio/wav","size":100,"cacheControl":"max-age=0"}');
  insert into private.sandbox_media (path, owner_id, bucket, content_type, bytes, duration_sec)
    values ('${audio}', '${maya.id}', 'sandbox-audio', 'audio/wav', 100, 10);
  insert into public.sandbox_posts (id, kind, author_id, title, caption, audio_path, bpm, genre, mood, tags) values
    ${posts.map((id, i) => `('${id}', 'beat', '${maya.id}', 'Maya ${suffix} ${i}', 'Caption ${i}', '${audio}', 90, 'Trap', 'Dark', '{}')`)};
  insert into public.listings (id, seller_id, type, status, published_at, title, art_color, art_ink, audio_path)
    values ('${listing}', '${maya.id}', 'beat', 'published', now(), 'Maya listing', '#000000', '#FFFFFF', '${audio}');
`);
const commentId = randomUUID();
const comment = (who, body, comment_id = randomUUID()) =>
  call(who, "add_comment", { comment_id, post_id: posts[0], body });
ok(await comment(maya, "First!", commentId));

// The text filter ---------------------------------------------------------------------------
const blocked = "objectionable_content";
const updateProfile = (values) =>
  maya.sb.from("profiles").update(values).eq("id", maya.id);
await invalid(updateProfile({ bio: "sieg  heil" }), blocked);
await invalid(updateProfile({ display_name: "Wh1te Power" }), blocked);
await invalid(updateProfile({ handle: `f4ggot_${suffix}` }), blocked);
await invalid(comment(noah, "you f\u200Baggot"), blocked);
ok(await comment(noah, "Snigger. Heil the drums, tranquil and powerful."));
await invalid(
  maya.sb
    .from("sandbox_posts")
    .update({ title: "Child  Porn" })
    .eq("id", posts[0]),
  blocked,
);
const terms = async () => ok(await call(mod, "list_blocked_terms"));
const setTerm = (who, term, anywhere = false, enabled = true) =>
  call(who, "set_blocked_term", { term, anywhere, enabled });
const word = `țest${suffix.replace(/\d/g, "x")}`;
await forbidden(call(noah, "list_blocked_terms"));
await forbidden(setTerm(noah, word));
for (const term of ["", "a.*b", null, "x"])
  await invalid(setTerm(mod, term), "invalid_term");
ok(await setTerm(mod, `  ${word.toUpperCase()} `));
assert.ok((await terms()).some(({ term }) => term === word));
await invalid(comment(noah, `so ${word}!`), blocked);
ok(await setTerm(mod, word, false, false));
ok(await comment(noah, `so ${word}!`));

// Reports -----------------------------------------------------------------------------------
const report = (who, target_type, target_id, reason_code = "spam", note) =>
  call(who, "report_content", { target_type, target_id, reason_code, note });
const targets = [
  ["post", posts[0]],
  ["profile", maya.id],
  ["comment", commentId],
  ["listing", listing],
];
for (const [type, id] of targets) {
  const filed = ok(await report(noah, type, id, "harassment", "  why  "));
  assert.equal(filed.targetType, type);
  assert.equal(filed.targetId, id);
  assert.equal(filed.note, "why");
  assert.equal(ok(await report(noah, type, id)).id, filed.id, "one open");
  await missing(report(maya, type, id));
  await missing(report(noah, type, randomUUID()));
}
await missing(report(noah, "nothing", posts[0]));
await missing(report(noah, "post_v1(uuid,boolean);--", posts[0]));
await missing(report(noah, null, posts[0]));
await forbidden(report(noah, "post", posts[1], "made_up"));
await forbidden(report(noah, "post", posts[1], "spam", "x".repeat(501)));
assert.ok((await report(anon, "post", posts[0])).error);
ok(
  await call(omar, "report_post", {
    post_id: posts[0],
    reason_code: "copyright",
  }),
);
assert.equal(ok(await call(noah, "list_my_reports")).length, 4);
assert.deepEqual(ok(await call(maya, "list_my_reports")), []);
// Reporting is limited per person.
sql(`insert into private.sandbox_reports (post_id, reporter_id, reason_code, status, resolved_at)
  select gen_random_uuid(), '${omar.id}', 'spam', 'dismissed', now() from generate_series(1, 30);`);
await fails(report(omar, "post", posts[1]), "slow_down");
sql(
  `delete from private.sandbox_reports where reporter_id = '${omar.id}' and status = 'dismissed';`,
);

// Takedown notices --------------------------------------------------------------------------
const notice = {
  kind: "copyright",
  name: "Rhea Holder",
  email: email("rhea"),
  capacity: "owner",
  work: "My song",
  location: `@maya_${suffix}, first post`,
  explanation: "That is my song.",
  signature: "Rhea Holder",
  goodFaith: true,
  accurate: true,
};
const submit = (values) =>
  anon.sb.rpc("submit_takedown_notice_v1", {
    notice: { ...notice, ...values },
  });
for (const values of [
  { goodFaith: false },
  { accurate: "true" },
  { kind: "other" },
  { email: "nope" },
  { email: null },
  { work: " " },
  { signature: null },
  { location: "" },
  { explanation: "x".repeat(4001) },
  { name: { a: 1 } },
])
  await invalid(submit(values), "invalid_notice");
await invalid(
  anon.sb.rpc("submit_takedown_notice_v1", { notice: [] }),
  "invalid_notice",
);
const { reference } = ok(await submit({}));
const second = ok(await submit({ kind: "illegal", work: null })).reference;
// Child abuse can be reported without a name.
const quiet = ok(
  await submit({ kind: "child_safety", name: null, email: null }),
).reference;
const status = (ref, address) =>
  anon.sb.rpc("takedown_notice_status_v1", { reference: ref, email: address });
assert.equal(ok(await status(reference, notice.email)).status, "open");
assert.equal(ok(await status(quiet)).status, "open");
await missing(status(reference, "someone@example.com"));
await missing(status(reference));
await missing(status(randomUUID(), notice.email));
for (let i = 0; i < 8; i++) ok(await submit({ explanation: `Copy ${i}` }));
await fails(submit({}), "slow_down");

// The queue is for moderators only ------------------------------------------------------------
const queue = (who, name, rest) =>
  call(who, "moderation_queue", { queue: name, ...rest });
const moderate = (who, target_type, target_id, action, ground, rest) =>
  call(who, "moderate", {
    target_type,
    target_id,
    action,
    ground,
    statement: "It broke the rules.",
    ...rest,
  });
const review = (who, decision_id, reversed) =>
  call(who, "review_decision", { decision_id, reversed, reason: "Looked." });
const reject = (who, notice_id) =>
  call(who, "reject_takedown_notice", { notice_id, reason: "Not yours." });
for (const who of [noah, anon])
  for (const request of [
    queue(who, "reports"),
    moderate(who, "post", posts[0], "remove", "terms"),
    review(who, randomUUID(), true),
    reject(who, reference),
    call(who, "inspect_content", { target_type: "post", target_id: posts[0] }),
    call(who, "find_content", { query: "maya" }),
  ])
    assert.equal((await request).error?.code, "42501");

const open = ok(await queue(mod, "reports", { page_limit: 1 }));
assert.equal(open.items.length, 1);
assert.ok(open.nextCursor);
const next = ok(
  await queue(mod, "reports", { page_limit: 4, cursor: open.nextCursor }),
);
const mine = [...open.items, ...next.items];
assert.equal(new Set(mine.map(({ id }) => id)).size, 5);
const profileReport = mine.find(({ targetType }) => targetType === "profile");
assert.equal(profileReport.content.author.handle, `maya_${suffix}`);
assert.equal(profileReport.reporter.handle, `noah_${suffix}`);
assert.equal(
  mine.find(({ targetType }) => targetType === "comment").excerpt,
  "First!",
);
await missing(queue(mod, "everything"));
await missing(queue(mod, "reports", { cursor: randomUUID() }));
const found = ok(await call(mod, "find_content", { query: `@maya_${suffix}` }));
assert.deepEqual(
  found.map(({ targetType }) => targetType).sort(),
  ["listing", "post", "post", "post", "profile"],
  "a moderator can find what a notice describes",
);
assert.deepEqual(ok(await call(mod, "find_content", { query: "%%" })), []);

// Rights declarations -------------------------------------------------------------------------
const declare = (who, target_id, samples, sample_details = null) =>
  call(who, "declare_rights", {
    target_type: "post",
    target_id,
    samples,
    sample_details,
    terms_version: "test-1",
  });
await invalid(declare(maya, posts[0], "cleared"), "invalid_declaration");
await invalid(declare(maya, posts[0], "stolen"), "invalid_declaration");
assert.ok((await declare(anon, posts[0], "none")).error);
ok(await declare(maya, posts[0], "none"));
ok(await declare(maya, posts[0], "royalty_free", "Pack X"));
ok(await declare(noah, posts[0], "none"));
const inspected = ok(
  await call(mod, "inspect_content", {
    target_type: "post",
    target_id: posts[0],
  }),
);
assert.equal(inspected.openReports, 2);
assert.equal(inspected.rights.samples, "royalty_free", "only the author's");

// Decisions -----------------------------------------------------------------------------------
const visible = async (who, id) =>
  !(await call(who, "get_post", { post_id: id })).error;
await invalid(
  moderate(mod, "post", posts[0], "remove", "taste"),
  "invalid_decision",
);
await invalid(
  moderate(mod, "post", posts[0], "remove", "terms", { statement: " " }),
  "invalid_decision",
);
await invalid(
  moderate(mod, "profile", maya.id, "remove", "terms"),
  "invalid_decision",
);
await missing(moderate(mod, "post", randomUUID(), "remove", "terms"));
await missing(
  moderate(mod, "post", posts[0], "remove", "copyright", {
    notice_id: randomUUID(),
  }),
);
assert.ok(await visible(noah, posts[0]), "refused decisions change nothing");

const taken = ok(
  await moderate(mod, "post", posts[0], "remove", "copyright", {
    notice_id: reference,
  }),
);
assert.equal(taken.strike, true);
assert.equal(taken.strikes, 1);
assert.equal(taken.source, "notice");
assert.ok(!(await visible(noah, posts[0])));
assert.ok(!(await visible(maya, posts[0])));
assert.equal(ok(await status(reference, notice.email)).status, "accepted");
await invalid(
  moderate(mod, "post", posts[0], "remove", "terms"),
  "already_decided",
);
// Both open reports on that post are answered, and the reporter is told.
assert.ok(
  ok(await call(noah, "list_my_reports")).find(
    ({ targetId }) => targetId === posts[0],
  ).actionTaken,
);
ok(await reject(mod, second));
await missing(reject(mod, second));
assert.equal(
  ok(await status(second, notice.email)).resolution,
  "Not yours.",
  "the claimant can read why",
);

// The person reads the reason and appeals once.
const decisions = async (who) => ok(await call(who, "list_my_decisions"));
const [seen] = (await decisions(maya)).items;
assert.equal(seen.statement, "It broke the rules.");
assert.ok(seen.appealUntil);
assert.ok(!JSON.stringify(seen).includes(mod.id), "the moderator is not named");
assert.deepEqual(await decisions(noah), { strikes: 0, items: [] });
const appeal = (who, message = "It is mine.") =>
  call(who, "appeal_decision", { decision_id: taken.id, message });
await missing(appeal(noah));
await invalid(appeal(maya, " "), "invalid_appeal");
ok(await appeal(maya));
await invalid(appeal(maya), "appeal_closed");
const waiting = ok(await queue(mod, "decisions")).items;
assert.ok(waiting.some(({ id }) => id === taken.id));

// A reversal restores the post and lifts the strike.
assert.ok(ok(await review(mod, taken.id, true)).reversedAt);
assert.ok(await visible(noah, posts[0]));
assert.equal((await decisions(maya)).strikes, 0);
await invalid(review(mod, taken.id, true), "already_decided");

// Comments and listings come down and back the same way.
const listed = async () =>
  !(await call(noah, "get_listing", { listing_id: listing })).error;
const said = async () =>
  ok(await call(noah, "list_comments", { post_id: posts[0] })).items.some(
    ({ id }) => id === commentId,
  );
for (const [type, id, shown] of [
  ["listing", listing, listed],
  ["comment", commentId, said],
]) {
  assert.ok(await shown(), type);
  const { id: decision } = ok(await moderate(mod, type, id, "remove", "terms"));
  assert.ok(!(await shown()), type);
  ok(await review(mod, decision, true));
  assert.ok(await shown(), type);
}
assert.equal((await decisions(maya)).strikes, 0, "only copyright strikes");

// Messages can be reported by the people in the conversation, and a decision sends a notification.
const chat = ok(await call(omar, "open_conversation", { profile_id: noah.id }));
const message = ok(
  await call(omar, "send_message", {
    conversation_id: chat.id,
    client_id: randomUUID(),
    body: "Pay me or else",
  }),
);
await missing(report(maya, "message", message.id));
const filedMessage = ok(
  await report(noah, "message", message.id, "harassment"),
);
assert.equal(filedMessage.targetType, "message");
ok(
  await moderate(mod, "message", message.id, "remove", "terms", {
    statement: "A threat.",
  }),
);
const inbox = ok(await call(omar, "list_notifications"));
const news = inbox.items.find(({ kind }) => kind === "moderation");
assert.equal(news.preview, "A threat.");
assert.equal(news.targetId, null);
const sentCopy = ok(await call(omar, "export_my_data")).messages;
assert.equal(sentCopy.sent.length, 1);
assert.equal(sentCopy.conversations.length, 1);

// Three strikes are flagged. A person decides about the account.
for (const id of posts)
  ok(await moderate(mod, "post", id, "remove", "copyright"));
assert.equal((await decisions(maya)).strikes, 3);
const access = async (who) => ok(await call(who, "sandbox_access"));
assert.equal(await access(maya), null, "strikes alone suspend nobody");
await forbidden(moderate(mod, "profile", mod.id, "suspend", "terms"));
const suspension = ok(
  await moderate(mod, "profile", maya.id, "suspend", "copyright"),
);
assert.equal(await access(maya), "revoked");
await invalid(
  moderate(mod, "listing", listing, "suspend", "terms"),
  "already_decided",
);
await fails(call(maya, "list_my_decisions"), "revoked");
// Upholding is final unless a moderator later takes the decision back.
ok(await review(mod, suspension.id, false));
await invalid(review(mod, suspension.id, false), "already_decided");
ok(await review(mod, suspension.id, true));
assert.equal(await access(maya), "forbidden", "she signs in again");
ok(await moderate(mod, "profile", noah.id, "warn", "terms"));
assert.equal(await access(noah), null);

const audit = sql(`select action, count(*) from private.sandbox_moderation_audit
  where actor_id = '${mod.id}' group by action order by action;`)
  .trim()
  .split("\n");
assert.deepEqual(audit, [
  "accept_notice|1",
  "change_filter|2",
  "reject_notice|1",
  "remove_content|7",
  "reverse_decision|4",
  "suspend_account|1",
  "unsuspend_account|1",
  "uphold_decision|1",
  "warn_account|1",
]);

// Blocked people and the data copy --------------------------------------------------------------
ok(await call(noah, "set_block", { target_id: omar.id, enabled: true }));
ok(await call(noah, "set_mute", { target_id: maya.id, enabled: true }));
assert.deepEqual(
  ok(await call(noah, "list_blocked_people")).map((row) => [
    row.id,
    row.relationship,
  ]),
  [
    [maya.id, "mute"],
    [omar.id, "block"],
  ],
);
await missing(report(omar, "profile", noah.id));
assert.deepEqual(ok(await call(omar, "list_blocked_people")), []);
const copy = ok(await call(noah, "export_my_data"));
assert.equal(copy.account.email, email("noah"));
assert.equal(copy.comments.length, 2);
assert.equal(copy.reportsMade.length, 5);
assert.equal(copy.moderationDecisions.length, 1);
assert.equal(copy.rightsDeclarations.length, 1);
assert.deepEqual(copy.orders, { purchases: [], sales: [] });
const text = JSON.stringify(copy);
for (const other of [maya, omar, mod])
  assert.ok(!text.includes(email("x").replace("x", "mod")) && other.id);
assert.ok(!text.includes(mod.id), "the copy does not name the moderator");
assert.ok((await call(anon, "export_my_data")).error);

// Nobody reaches a table directly, whatever their role --------------------------------------------
assert.equal(
  sql(`select count(*) from unnest(array['anon', 'authenticated', 'service_role']) r,
    unnest(array['blocked_terms', 'takedown_notices', 'moderation_decisions', 'rights_declarations', 'sandbox_reports']) t,
    unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'private.' || t, p);`).trim(),
  "0",
);
assert.equal(
  sql(`select count(*) from pg_class where relnamespace = 'private'::regnamespace and not relrowsecurity
    and relname in ('blocked_terms', 'takedown_notices', 'moderation_decisions', 'rights_declarations');`).trim(),
  "0",
);
// Without an account, only the two notice functions of this contract answer.
assert.deepEqual(
  sql(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
    and has_function_privilege('anon', p.oid, 'execute') and p.prosrc || coalesce(pg_get_function_sqlbody(p.oid), '') ~ 'takedown|moderat|safety|rights|export'
    order by 1;`)
    .trim()
    .split("\n"),
  ["submit_takedown_notice_v1", "takedown_notice_status_v1"],
);

// Deleting an account clears the person out of reports and decisions -------------------------------
for (const person of [noah, omar]) ok(await call(person, "delete_account"));
sql(`delete from auth.users where id = '${maya.id}';`);
for (const { id } of [noah, omar, maya])
  assert.equal(
    sql(`select count(*) from private.sandbox_reports where '${id}' in (post_id, reporter_id, author_id)
      union all select count(*) from private.moderation_decisions where subject_id = '${id}'
      union all select count(*) from private.rights_declarations where profile_id = '${id}';`).trim(),
    "0\n0\n0",
  );

sql(`
  set session_replication_role = replica;
  delete from storage.objects where name = '${audio}';
  delete from private.sandbox_reports where created_at >= now() - interval '1 hour' and reporter_id is null;
  delete from private.takedown_notices where id in ('${reference}', '${second}', '${quiet}') or claimant_email = '${notice.email}';
  delete from private.sandbox_moderation_audit where actor_id = '${mod.id}';
  delete from private.account_deletions where user_id in ('${noah.id}', '${omar.id}', '${maya.id}');
  set session_replication_role = origin;
  delete from auth.users where id = '${mod.id}';
  update private.account_settings set signup_mode = '${startingMode}';
`);
console.log(`Safety passed against ${url}.`);
