import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { ok, quiet, sql } from "./sandbox-local.mjs";
import { seedBeat, seedDemo, seedOlderBeat } from "./seed-sandbox-media.mjs";

const writeRpcs = [
  "like_post_v1",
  "unlike_post_v1",
  "save_beat_v1",
  "unsave_beat_v1",
];
const write = (sb, rpc, id = seedBeat) => sb.rpc(rpc, { post_id: id });
const read = (sb, id = seedBeat) => sb.rpc("get_post_v1", { post_id: id });
const saved = (sb, options) => sb.rpc("list_saved_beats_v1", options);
const ids = ({ items }) => items.map(({ id }) => id);

async function denied(request, message, code = "42501") {
  const { error } = await request;
  assert.equal(error?.code, code);
  assert.equal(error?.message, message);
}

export async function verifyReactionDenial(sb, message) {
  for (const rpc of writeRpcs) await denied(write(sb, rpc), message);
  await denied(saved(sb), message);
}

export async function verifySandboxReactions({
  alice,
  aliceId,
  aliceToken,
  bob,
  bobId,
  owner,
  stranger,
  legacyId,
  legacyEmail,
}) {
  await verifyReactionDenial(owner, "not_invited");
  for (const rpc of writeRpcs) {
    assert.equal((await write(stranger, rpc)).error?.code, "42501");
    await denied(write(alice, rpc, randomUUID()), "not_found", "P0002");
  }
  assert.equal((await saved(stranger)).error?.code, "42501");
  for (const page_limit of [0, 51, null])
    await denied(saved(alice, { page_limit }), "not_found", "P0002");
  await denied(saved(alice, { cursor: "invalid" }), "not_found", "P0002");

  const like = ok(await write(alice, "like_post_v1"));
  assert.deepEqual(like.counts, { likes: 2, saves: 1, demos: 1, ...quiet });
  assert.deepEqual(like.viewer, { liked: true, saved: false });
  const repeatedLike = ok(await write(alice, "like_post_v1"));
  assert.deepEqual(repeatedLike.counts, like.counts);
  assert.deepEqual(repeatedLike.viewer, like.viewer);
  for (let retry = 0; retry < 2; retry++) {
    const unlike = ok(await write(alice, "unlike_post_v1"));
    assert.equal(unlike.counts.likes, 1);
    assert.equal(unlike.viewer.liked, false);
  }

  // The same unique key may race alongside a distinct tester's key.
  const parallelLikes = await Promise.all([
    write(alice, "like_post_v1", seedDemo),
    write(alice, "like_post_v1", seedDemo),
    write(bob, "like_post_v1", seedDemo),
  ]);
  for (const result of parallelLikes)
    assert.equal(ok(result).viewer.liked, true);
  assert.equal(ok(await read(alice, seedDemo)).counts.likes, 2);
  const parallelUnlikes = await Promise.all([
    write(alice, "unlike_post_v1", seedDemo),
    write(alice, "unlike_post_v1", seedDemo),
    write(bob, "unlike_post_v1", seedDemo),
  ]);
  for (const result of parallelUnlikes)
    assert.equal(ok(result).viewer.liked, false);
  assert.equal(ok(await read(bob, seedDemo)).counts.likes, 0);
  ok(await write(alice, "like_post_v1", seedDemo));
  const [removed, added] = await Promise.all([
    write(alice, "unlike_post_v1", seedDemo),
    write(bob, "like_post_v1", seedDemo),
  ]);
  assert.equal(ok(removed).viewer.liked, false);
  assert.equal(ok(added).viewer.liked, true);
  assert.equal(ok(await read(bob, seedDemo)).counts.likes, 1);
  ok(await write(bob, "unlike_post_v1", seedDemo));

  assert.equal(
    ok(await write(alice, "save_beat_v1", seedOlderBeat)).id,
    seedOlderBeat,
  );
  const saveFromDemo = ok(await write(alice, "save_beat_v1", seedDemo));
  assert.equal(saveFromDemo.id, seedBeat);
  assert.deepEqual(saveFromDemo.counts, {
    likes: 1,
    saves: 2,
    demos: 1,
    ...quiet,
  });
  assert.equal(saveFromDemo.viewer.saved, true);
  const demo = ok(await read(alice, seedDemo));
  assert.equal(demo.viewer.saved, true);
  assert.equal(demo.counts.saves, 0);
  assert.equal(ok(await read(bob, seedDemo)).viewer.saved, false);
  assert.deepEqual(ok(await saved(bob)), { items: [], nextCursor: null });

  const first = ok(await saved(alice, { page_limit: 1 }));
  assert.deepEqual(ids(first), [seedBeat]);
  assert.ok(first.nextCursor);
  assert.deepEqual(
    ok(await write(alice, "save_beat_v1")).counts,
    saveFromDemo.counts,
  );
  assert.equal(
    ok(await saved(alice, { page_limit: 1 })).nextCursor,
    first.nextCursor,
  );
  const next = (cursor) => saved(alice, { cursor, page_limit: 1 });
  const second = ok(await next(first.nextCursor));
  assert.deepEqual(ids(second), [seedOlderBeat]);
  assert.equal(second.nextCursor, null);

  for (let retry = 0; retry < 2; retry++) {
    const unsave = ok(await write(alice, "unsave_beat_v1", seedDemo));
    assert.equal(unsave.id, seedBeat);
    assert.equal(unsave.counts.saves, 1);
    assert.equal(unsave.viewer.saved, false);
  }
  assert.equal(ok(await read(alice, seedDemo)).viewer.saved, false);
  assert.deepEqual(ids(ok(await next(first.nextCursor))), [seedOlderBeat]);
  ok(await write(alice, "save_beat_v1"));
  assert.deepEqual(ids(ok(await next(first.nextCursor))), [seedOlderBeat]);

  sql(`update private.sandbox_post_reactions set reacted_at = '2026-01-01 00:00:00Z'
    where profile_id = '${aliceId}' and kind = 'save';`);
  const tied = ok(await saved(alice, { page_limit: 1 }));
  assert.deepEqual(ids(tied), [seedOlderBeat]);
  assert.deepEqual(ids(ok(await next(tied.nextCursor))), [seedBeat]);
  assert.equal(ok(await saved(alice, { page_limit: 50 })).nextCursor, null);

  // Exercise own-row RLS under the actual tester's claims in the private schema.
  const claims = JSON.parse(Buffer.from(aliceToken.split(".")[1], "base64url"));
  const claimSetting = Buffer.from(
    JSON.stringify({
      sub: aliceId,
      session_id: claims.session_id,
      sandbox_invite_id: claims.sandbox_invite_id,
    }),
  ).toString("base64");
  assert.equal(
    (await alice.schema("private").from("sandbox_post_reactions").select())
      .error?.code,
    "PGRST106",
  );
  ok(await write(bob, "save_beat_v1", seedOlderBeat));
  const visible = sql(`begin;
    set local role authenticated;
    select set_config('request.jwt.claims', convert_from(decode('${claimSetting}', 'base64'), 'utf8'), true) is not null;
    select count(*) from private.sandbox_post_reactions where profile_id <> '${aliceId}';
    with removed as (
      delete from private.sandbox_post_reactions where profile_id = '${bobId}' returning 1
    ) select count(*) from removed;
    do $$ begin
      insert into private.sandbox_post_reactions (post_id, profile_id, kind)
        values ('${seedBeat}', '${bobId}', 'like');
      raise exception 'cross-user insert was permitted';
    exception when insufficient_privilege then null;
    end $$;
    do $$ begin
      insert into private.sandbox_post_reactions (post_id, profile_id, kind)
        values ('${seedDemo}', '${aliceId}', 'save');
      raise exception 'demo save row was permitted';
    exception when foreign_key_violation then null;
    end $$;
    rollback;`)
    .trim()
    .split(/\r?\n/);
  assert.deepEqual(visible, ["t", "0", "0"]);
  assert.deepEqual(ids(ok(await saved(bob))), [seedOlderBeat]);

  // Exercise the invite and profile cascade paths with the disposable legacy user.
  sql(`insert into public.beta_invites (email, role) values ('${legacyEmail}', 'artist');
    insert into public.profiles (id, handle, display_name, role)
      values ('${legacyId}', 'rx_${legacyId.slice(0, 8)}', 'Reactions fixture', 'artist');
    insert into private.sandbox_post_reactions (post_id, profile_id, kind)
      values ('${seedBeat}', '${legacyId}', 'like');`);
  assert.equal(ok(await read(bob)).counts.likes, 2);
  sql(`delete from public.beta_invites where email = '${legacyEmail}';`);
  assert.equal(ok(await read(bob)).counts.likes, 1);
  sql(`insert into public.beta_invites (email, role) values ('${legacyEmail}', 'artist');
    insert into private.sandbox_post_reactions (post_id, profile_id, kind)
      values ('${seedBeat}', '${legacyId}', 'like');
    delete from auth.users where id = '${legacyId}';`);
  assert.equal(ok(await read(bob)).counts.likes, 1);
  assert.equal(
    sql(`select count(*) from private.sandbox_post_reactions
    where profile_id = '${legacyId}';`).trim(),
    "0",
  );

  // Keep rows for the identity verifier's live revocation and suspension checks.
  ok(await write(alice, "like_post_v1"));
  assert.equal(ok(await read(bob)).counts.likes, 2);
}
