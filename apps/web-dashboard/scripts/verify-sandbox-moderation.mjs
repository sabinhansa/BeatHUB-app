import assert from "node:assert/strict";
import {
  client,
  ok,
  quiet,
  redeem,
  requestCode,
  sql,
} from "./sandbox-local.mjs";
import {
  seedBeat,
  seedBeatReport,
  seedDemo,
  seedDemoReport,
  seedOlderBeat,
} from "./seed-sandbox-media.mjs";
import { download } from "./verify-sandbox-media.mjs";

const rpc = (session, name, args) => session.sb.rpc(`${name}_v1`, args);
const get = (session, postId) => rpc(session, "get_post", { post_id: postId });
const ids = async (response) => ok(await response).items.map(({ id }) => id);
const feed = (session, lane = "for_you") =>
  ids(rpc(session, "list_posts", { lane }));
const demos = (session) =>
  rpc(session, "list_demos_for_beat", { beat_id: seedBeat });
const saved = (session) => ids(rpc(session, "list_saved_beats"));
const report = (session, postId, reasonCode, note) =>
  rpc(session, "report_post", {
    post_id: postId,
    reason_code: reasonCode,
    note,
  });
const reportStatus = (session, id) =>
  rpc(session, "get_report", { report_id: id });

async function denied(response, code) {
  const { error } = await response;
  assert.equal(error?.message, code);
  assert.equal(error?.code, code === "not_found" ? "P0002" : "42501");
}

async function profile(session, id, visible) {
  const rows = ok(await session.sb.from("profiles").select("id").eq("id", id));
  assert.deepEqual(rows, visible ? [{ id }] : []);
}

async function relation(session, type, other, enabled) {
  ok(await rpc(session, `set_${type}`, { target_id: other.id, enabled }));
}

export async function verifySandboxModeration({ a, b, c, owner, revoked }) {
  const primary = ok(await reportStatus(b, seedBeatReport));
  assert.equal(primary.status, "open");
  assert.deepEqual(
    ok(await report(b, seedBeat, "copyright", "Repeat.")),
    primary,
  );
  await denied(reportStatus(a, seedBeatReport), "not_found");
  assert.deepEqual(ok(await reportStatus(owner, seedBeatReport)), primary);
  const attempts = await Promise.all([
    report(c, seedDemo, "harassment", "  Synthetic note  "),
    report(c, seedDemo, "harassment", "  Synthetic note  "),
  ]);
  const [created, repeated] = attempts.map(ok);
  assert.deepEqual(created, repeated);
  assert.equal(created.note, "Synthetic note");
  await denied(reportStatus(a, created.id), "not_found");
  await denied(reportStatus(b, created.id), "not_found");
  await denied(report(c, seedDemo, "invalid"), "forbidden");
  await denied(report(c, seedDemo, "other", "a".repeat(501)), "forbidden");

  const queue = (session, args) => rpc(session, "list_reports", args);
  const resolve = (session, reportId, status, reason = "Synthetic decision") =>
    rpc(session, "resolve_report", { report_id: reportId, status, reason });
  const remove = (
    session,
    postId,
    removed,
    reason = "Synthetic post decision",
  ) => rpc(session, "set_post_removed", { post_id: postId, removed, reason });
  const suspend = (session, inviteId, suspended) =>
    rpc(session, "set_account_suspended", {
      invite_id: inviteId,
      suspended,
      reason: "Synthetic access decision",
    });
  const ownerActions = (session) => [
    queue(session),
    resolve(session, created.id, "reviewed"),
    remove(session, seedBeat, true),
    suspend(session, c.id, true),
  ];
  await Promise.all(
    ownerActions(a).map((response) => denied(response, "forbidden")),
  );
  for (const response of await Promise.all(ownerActions({ sb: client() })))
    assert.equal(response.error?.code, "42501");
  const first = ok(
    await queue(owner, { status_filter: "open", page_limit: 1 }),
  );
  assert.deepEqual(
    first.items.map(({ id }) => id),
    [created.id],
  );
  assert.equal(first.nextCursor, created.id);
  assert.deepEqual(
    ok(
      await queue(owner, {
        status_filter: "open",
        cursor: first.nextCursor,
        page_limit: 1,
      }),
    ).items,
    [primary],
  );
  assert.deepEqual(await ids(queue(owner, { status_filter: "dismissed" })), [
    seedDemoReport,
  ]);
  assert.equal(
    ok(await resolve(owner, created.id, "reviewed")).status,
    "reviewed",
  );
  assert.equal(ok(await reportStatus(c, created.id)).status, "reviewed");
  const followup = ok(await report(c, seedDemo, "other"));
  assert.notEqual(followup.id, created.id);
  assert.equal(followup.note, null);
  assert.equal(
    ok(await resolve(owner, followup.id, "dismissed")).status,
    "dismissed",
  );
  assert.deepEqual(await ids(queue(owner, { status_filter: "reviewed" })), [
    created.id,
  ]);
  await denied(queue(owner, { status_filter: "invalid" }), "not_found");
  await denied(remove(owner, seedBeat, true, " "), "forbidden");
  await denied(remove(owner, created.id, true), "not_found");
  await denied(suspend(owner, revoked.id, false), "revoked");

  const like = (session, postId) =>
    rpc(session, "like_post", { post_id: postId });
  const save = (session, postId) =>
    rpc(session, "save_beat", { post_id: postId });
  const beat = ok(await get(b, seedBeat));
  const demo = ok(await get(a, seedDemo));
  ok(await save(b, seedBeat));
  ok(await like(c, seedBeat));
  await relation(b, "block", c, true);
  assert.equal(ok(await get(b, seedBeat)).counts.likes, 1);
  assert.equal(ok(await get(c, seedBeat)).viewer.liked, true);
  await relation(b, "block", c, false);
  assert.equal(ok(await get(b, seedBeat)).counts.likes, 2);
  ok(await rpc(c, "unlike_post", { post_id: seedBeat }));
  for (const enabled of [true, true]) await relation(a, "block", b, enabled);
  await profile(a, b.id, false);
  await profile(b, a.id, false);
  assert.deepEqual(await feed(a), [seedBeat, seedOlderBeat]);
  assert.deepEqual(await feed(b), []);
  assert.deepEqual(await feed(c, "demos"), [seedDemo]);
  assert.deepEqual(await ids(demos(a)), []);
  await denied(demos(b), "not_found");
  await denied(get(a, seedDemo), "not_found");
  await denied(get(b, seedBeat), "not_found");
  await denied(like(b, seedBeat), "not_found");
  await denied(report(b, seedBeat, "spam"), "not_found");
  assert.deepEqual(await saved(b), []);
  assert.deepEqual(await saved(a), [seedBeat]);
  assert.deepEqual(ok(await get(a, seedBeat)).counts, {
    likes: 0,
    saves: 1,
    demos: 0,
    ...quiet,
  });
  assert.deepEqual(ok(await get(c, seedBeat)).counts, {
    likes: 0,
    saves: 1,
    demos: 1,
    ...quiet,
  });
  assert.deepEqual(ok(await b.sb.from("beats").select("id")), []);
  assert.deepEqual(ok(await a.sb.from("demos").select("id")), []);
  assert.equal(
    (
      await b.sb.from("demos").insert({
        title: "Blocked attachment check",
        beat_id: seedBeat,
        audio_path: demo.audio.path,
      })
    ).error?.code,
    "42501",
  );
  assert.ok(!(await download(beat.audio.url, b.token)).ok);
  assert.ok(!(await download(demo.audio.url, a.token)).ok);
  // Reverse requests are independent. Removing one side leaves the other.
  await relation(b, "block", a, true);
  for (const enabled of [false, false]) await relation(a, "block", b, enabled);
  await denied(get(b, seedBeat), "not_found");
  await relation(b, "block", a, false);
  assert.deepEqual(ok(await get(b, seedBeat)).viewer, {
    liked: true,
    saved: true,
  });
  assert.deepEqual(await saved(b), [seedBeat]);

  for (const enabled of [true, true]) await relation(a, "mute", b, enabled);
  await profile(a, b.id, true);
  await profile(b, a.id, true);
  assert.deepEqual(await feed(a, "demos"), []);
  assert.deepEqual(await ids(demos(a)), []);
  await denied(get(a, seedDemo), "not_found");
  assert.equal(ok(await get(a, seedBeat)).counts.likes, 1);
  assert.equal(ok(await get(a, seedBeat)).counts.demos, 0);
  assert.deepEqual(await feed(b), [seedDemo, seedBeat, seedOlderBeat]);
  assert.ok(!(await download(demo.audio.url, a.token)).ok);
  for (const enabled of [false, false]) await relation(a, "mute", b, enabled);
  await relation(b, "mute", a, true);
  assert.deepEqual(await feed(b), [seedDemo]);
  await denied(demos(b), "not_found");
  await denied(get(b, seedBeat), "not_found");
  assert.deepEqual(await saved(b), []);
  assert.equal(ok(await get(b, seedDemo)).viewer.saved, false);
  await relation(b, "mute", a, false);
  ok(await rpc(b, "unsave_beat", { post_id: seedBeat }));

  const before = ok(await get(b, seedBeat));
  const beforeDemo = ok(await get(b, seedDemo));
  const sibling = ok(await get(b, seedOlderBeat));
  const beforeOwner = ok(await get(owner, seedBeat));
  assert.equal(sibling.audio.path, before.audio.path);
  assert.equal((await download(before.audio.url, b.token)).status, 200);
  assert.ok(ok(await remove(owner, seedDemo, true)).removedAt);
  assert.equal(ok(await get(a, seedBeat)).counts.demos, 0);
  await denied(get(a, seedDemo), "not_found");
  assert.ok(!(await download(beforeDemo.cover.url, b.token)).ok);
  assert.equal(ok(await remove(owner, seedDemo, false)).removedAt, null);
  assert.equal(ok(await get(a, seedBeat)).counts.demos, 1);

  const parentDemo = ok(await get(b, seedDemo));
  assert.ok(ok(await remove(owner, seedBeat, true)).removedAt);
  for (const session of [a, b, c]) {
    await denied(get(session, seedBeat), "not_found");
    await denied(get(session, seedDemo), "not_found");
    await denied(demos(session), "not_found");
    assert.deepEqual(await feed(session), [seedOlderBeat]);
  }
  assert.deepEqual(await saved(a), []);
  const inspection = ok(await get(owner, seedBeat));
  assert.equal(inspection.audio.url, null);
  assert.equal(inspection.cover.url, null);
  assert.deepEqual(inspection.counts, {
    likes: 0,
    saves: 0,
    demos: 0,
    ...quiet,
  });
  await denied(like(owner, seedBeat), "not_found");
  assert.ok(!(await download(before.audio.url, b.token)).ok);
  assert.ok(!(await download(before.cover.url, b.token)).ok);
  assert.ok(!(await download(beforeOwner.audio.url, owner.token)).ok);
  assert.ok(!(await download(parentDemo.audio.url, b.token)).ok);
  assert.equal((await download(sibling.audio.url, b.token)).status, 200);
  assert.equal(ok(await remove(owner, seedBeat, false)).removedAt, null);
  assert.equal(
    (await download(ok(await get(b, seedBeat)).audio.url, b.token)).status,
    200,
  );
  assert.ok(!(await download(before.audio.url, b.token)).ok);
  assert.ok(!(await download(parentDemo.audio.url, b.token)).ok);
  assert.deepEqual(await saved(a), [seedBeat]);
  assert.deepEqual(ok(await get(b, seedBeat)).counts, {
    likes: 1,
    saves: 1,
    demos: 1,
    ...quiet,
  });

  const held = ok(await get(c, seedBeat));
  ok(await like(c, seedBeat));
  assert.equal(ok(await get(a, seedBeat)).counts.likes, 2);
  assert.deepEqual(ok(await suspend(owner, c.id, true)), {
    inviteId: c.id,
    status: "suspended",
  });
  await denied(get(c, seedBeat), "revoked");
  await denied(reportStatus(c, created.id), "revoked");
  await Promise.all(
    ownerActions(c).map((response) => denied(response, "revoked")),
  );
  assert.ok(!(await download(held.audio.url, c.token)).ok);
  assert.equal(ok(await get(a, seedBeat)).counts.likes, 1);
  assert.equal(ok(await suspend(owner, c.id, false)).status, "accepted");
  await denied(get(c, seedBeat), "forbidden");
  assert.ok(!(await download(held.audio.url, c.token)).ok);
  // Reauthenticate with the real OTP path after the local resend cooldown.
  const restored = client();
  const restoredEmail = "playground_003@example.com";
  sql(
    `update auth.users set recovery_sent_at = now() - interval '61 seconds' where id = '${c.id}';`,
  );
  const { token } = await requestCode(restored, restoredEmail);
  ok(await redeem(restored, restoredEmail, token));
  assert.equal(ok(await get({ sb: restored }, seedBeat)).viewer.liked, false);

  const audit =
    sql(`select action, target_id, reason from private.sandbox_moderation_audit
    where actor_id = '${owner.id}' and created_at is not null order by created_at;`)
      .trim()
      .split(/\r?\n/);
  assert.deepEqual(audit, [
    `review_report|${created.id}|Synthetic decision`,
    `dismiss_report|${followup.id}|Synthetic decision`,
    `take_down_post|${seedDemo}|Synthetic post decision`,
    `restore_post|${seedDemo}|Synthetic post decision`,
    `take_down_post|${seedBeat}|Synthetic post decision`,
    `restore_post|${seedBeat}|Synthetic post decision`,
    `suspend_account|${c.id}|Synthetic access decision`,
    `unsuspend_account|${c.id}|Synthetic access decision`,
  ]);
  assert.equal(
    sql("select count(*) from private.sandbox_moderation_audit;").trim(),
    "8",
  );
  for (const mutation of [
    "update TABLE set reason = 'edit'",
    "delete from TABLE",
    "truncate TABLE",
  ]) {
    sql(`do $$ begin
      ${mutation.replace("TABLE", "private.sandbox_moderation_audit")};
      raise exception 'audit mutation unexpectedly succeeded';
    exception when insufficient_privilege then null; end $$;`);
  }
  // An authenticated request without an invite or invite claim receives the
  // same denial at the RPC boundary before any target can be resolved.
  sql(`begin;
    set local role authenticated;
    select set_config('request.jwt.claims', '{"sub":"18000000-0000-4000-8000-000000000999"}', true);
    do $$ begin
      perform public.list_reports_v1();
      raise exception 'stranger unexpectedly admitted';
    exception when insufficient_privilege then
      if sqlerrm <> 'not_invited' then raise; end if;
    end $$;
    rollback;`);
}
