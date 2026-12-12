import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { key, ok, sql, url } from "./sandbox-local.mjs";
import { trustedUpload } from "./sandbox-upload-local.mjs";
import {
  seedBeat,
  seedDemo,
  seedOlderBeat,
  seedProducer,
  seedSandboxMedia,
  mediaFixtures,
  wave,
} from "./seed-sandbox-media.mjs";

const migration = new URL(
  "../supabase/migrations/20261130090000_sandbox_media_v1.sql",
  import.meta.url,
);
const reactionsMigration = new URL(
  "../supabase/migrations/20261130100000_sandbox_reactions_v1.sql",
  import.meta.url,
);
const ingestMigration = new URL(
  "../supabase/migrations/20261130110000_sandbox_ingest_v1.sql",
  import.meta.url,
);
const moderationMigration = new URL(
  "../supabase/migrations/20261130120000_sandbox_moderation_v1.sql",
  import.meta.url,
);
const audioBucket = "sandbox-audio";
const coverBucket = "sandbox-covers";

const page = (sb, lane, options) =>
  sb.rpc("list_posts_v1", { lane, ...options });
const get = (sb, id) => sb.rpc("get_post_v1", { post_id: id });
const demos = (sb, id) => sb.rpc("list_demos_for_beat_v1", { beat_id: id });
const ids = ({ items }) => items.map(({ id }) => id);

export function download(path, token, headers = {}) {
  assert.ok(path.startsWith("/storage/v1/object/authenticated/"));
  return fetch(url + path, {
    headers: {
      apikey: key,
      ...(token && { Authorization: `Bearer ${token}` }),
      ...headers,
    },
  });
}

function upload(sb, bucket, path, body, contentType, options) {
  return sb.storage
    .from(bucket)
    .upload(path, body, { contentType, cacheControl: "0", ...options });
}

async function expectDeniedResponse(response) {
  assert.ok(!(await response).ok, "Storage must deny the request");
}

export async function verifySandboxMedia({
  alice,
  aliceId,
  aliceToken,
  bob,
  bobId,
  bobToken,
  owner,
  stranger,
}) {
  const count = process.env.BEATHUB_PLAYGROUND_TESTERS;
  const playable = count !== undefined;
  const [[, , , , preview, duration], , [, , , , artwork]] =
    mediaFixtures(playable);
  await seedSandboxMedia(count);
  const seeded = ok(await page(alice, "for_you"));
  assert.deepEqual(ids(seeded), [seedDemo, seedBeat, seedOlderBeat]);
  // Replay all dependent migrations in order against the populated database.
  const reactions = () =>
    sql(
      "select * from private.sandbox_post_reactions order by post_id, profile_id, kind;",
    );
  const beforeReplay = reactions();
  const moderation = () =>
    sql(`select * from private.sandbox_reports order by id;
      select * from private.sandbox_blocks order by actor_id, target_id;
      select * from private.sandbox_mutes order by actor_id, target_id;
      select * from private.sandbox_moderation_audit order by id;`);
  const beforeModerationReplay = moderation();
  sql(
    `begin;\n${[migration, reactionsMigration, ingestMigration, moderationMigration].map((path) => readFileSync(path, "utf8")).join("\n")}\ncommit;`,
  );
  await seedSandboxMedia(count);
  assert.equal(reactions(), beforeReplay);
  assert.equal(moderation(), beforeModerationReplay);
  const replay = ok(await page(alice, "for_you"));
  const withoutTickets = ({ items, nextCursor }) => ({
    items: items.map((post) => ({
      ...post,
      audio: { ...post.audio, url: null },
      cover: post.cover && { ...post.cover, url: null },
    })),
    nextCursor,
  });
  assert.deepEqual(withoutTickets(replay), withoutTickets(seeded));
  assert.equal(
    sql(
      "select count(*) from storage.objects where name like '18000000-0000-4000-8000-00000000000%';",
    ).trim(),
    playable ? "4" : "3",
  );

  const beat = ok(await get(alice, seedBeat));
  assert.deepEqual(
    {
      ...beat,
      audio: { ...beat.audio, url: null },
      cover: { ...beat.cover, url: null },
    },
    {
      id: seedBeat,
      kind: "beat",
      author: {
        id: seedProducer,
        handle: "paper_kick",
        displayName: "Paper Kick",
        avatar: null,
      },
      title: "Paper Lantern",
      caption: "A synthetic preview.",
      createdAt: "2026-01-02T12:00:00.000000Z",
      audio: {
        path: `${seedProducer}/paper-kick.wav`,
        url: null,
        contentType: "audio/wav",
        bytes: preview.length,
        durationSec: duration,
      },
      cover: {
        path: `${seedProducer}/paper-kick.png`,
        url: null,
        contentType: "image/png",
        bytes: artwork.length,
        durationSec: null,
      },
      counts: { likes: 1, saves: 1, demos: 1 },
      viewer: { liked: false, saved: false },
      bpm: 92,
      musicalKey: "Am",
      genre: "Lo-fi",
      mood: "Warm",
      tags: ["synthetic"],
    },
  );
  assert.deepEqual(ids(ok(await page(alice, "beats"))), [
    seedBeat,
    seedOlderBeat,
  ]);
  assert.deepEqual(ids(ok(await page(alice, "demos"))), [seedDemo]);
  const demo = ok(await demos(alice, seedBeat)).items[0];
  assert.deepEqual(
    Object.keys(demo).sort(),
    [
      "id",
      "kind",
      "author",
      "title",
      "caption",
      "createdAt",
      "audio",
      "cover",
      "counts",
      "viewer",
      "beatId",
    ].sort(),
  );
  assert.equal(demo.beatId, seedBeat);
  assert.equal(demo.cover?.contentType ?? null, playable ? "image/png" : null);
  assert.deepEqual(demo.counts, { likes: 0, saves: 0, demos: 0 });
  assert.deepEqual(ok(await demos(alice, seedOlderBeat)), {
    items: [],
    nextCursor: null,
  });
  assert.equal((await demos(alice, seedDemo)).error?.message, "not_found");
  assert.equal((await get(alice, aliceId)).error?.message, "not_found");
  for (const limit of [0, 51, null]) {
    assert.equal(
      (await page(alice, "for_you", { page_limit: limit })).error?.message,
      "not_found",
    );
  }
  assert.equal((await page(alice, "unknown")).error?.message, "not_found");
  assert.equal(
    (await page(alice, "for_you", { cursor: "bad" })).error?.message,
    "not_found",
  );
  assert.deepEqual(ids(ok(await page(alice, "for_you", { page_limit: 50 }))), [
    seedDemo,
    seedBeat,
    seedOlderBeat,
  ]);

  const audio = await download(beat.audio.url, aliceToken);
  assert.equal(audio.status, 200);
  assert.match(audio.headers.get("cache-control"), /max-age=0/);
  assert.deepEqual(Buffer.from(await audio.arrayBuffer()), preview);
  const partial = await download(beat.audio.url, aliceToken, {
    Range: "bytes=0-3",
  });
  assert.equal(partial.status, 206);
  assert.equal(await partial.text(), "RIFF");
  const cover = await download(beat.cover.url, aliceToken);
  assert.equal(cover.status, 200);
  assert.equal(cover.headers.get("content-type"), "image/png");
  assert.equal((await cover.arrayBuffer()).byteLength, beat.cover.bytes);

  assert.ok((await page(stranger, "for_you")).error);
  assert.ok((await stranger.from("beats").select()).error);
  assert.equal((await page(owner, "for_you")).error?.message, "not_invited");
  assert.deepEqual(ok(await owner.from("beats").select()), []);
  assert.ok(
    (
      await upload(
        stranger,
        coverBucket,
        `${aliceId}/stranger.png`,
        Buffer.alloc(1),
        "image/png",
      )
    ).error,
  );
  await expectDeniedResponse(download(beat.audio.url));
  await expectDeniedResponse(download(beat.audio.url, bobToken));
  await expectDeniedResponse(
    download(beat.audio.url.split("?")[0], aliceToken),
  );
  await expectDeniedResponse(
    download(
      beat.audio.url.replace(beat.audio.path, demo.audio.path),
      aliceToken,
    ),
  );
  assert.ok(
    (
      await alice.storage
        .from(audioBucket)
        .createSignedUrl(beat.audio.path, 86400)
    ).error,
  );
  assert.ok(
    (
      await alice.storage
        .from(audioBucket)
        .createSignedUploadUrl(`${aliceId}/unsigned.wav`)
    ).error,
  );

  // Create a correctly signed but expired URL without waiting on wall-clock time.
  const claims = JSON.parse(
    Buffer.from(aliceToken.split(".")[1], "base64url").toString(),
  );
  const expired = sql(`
    begin;
    set local request.jwt.claims = '{"sub":"${aliceId}","session_id":"${claims.session_id}"}';
    select 'bh_post=' || id || '&bh_exp=1&bh_sig=' || private.sandbox_media_signature_v1(
      '${audioBucket}', private.sandbox_media_ticket_path_v1(id, media_revision, null, audio_path), '1')
    from public.sandbox_posts where id = '${seedBeat}';
    rollback;
  `).trim();
  await expectDeniedResponse(
    download(beat.audio.url.split("?")[0] + "?" + expired, aliceToken),
  );

  assert.ok(
    (
      await upload(
        bob,
        audioBucket,
        `${aliceId}/other.wav`,
        wave(),
        "audio/wav",
      )
    ).error,
  );
  assert.ok(
    (
      await upload(
        alice,
        audioBucket,
        `${aliceId}/nested/file.wav`,
        wave(),
        "audio/wav",
      )
    ).error,
  );
  const wrongMime = await upload(
    alice,
    audioBucket,
    `${aliceId}/wrong.txt`,
    Buffer.from("text"),
    "text/plain",
  );
  assert.match(wrongMime.error?.message, /mime type/i);
  for (const [bucket, suffix, limit, type] of [
    [audioBucket, "wav", 8 * 1024 * 1024, "audio/wav"],
    [coverBucket, "png", 2 * 1024 * 1024, "image/png"],
  ]) {
    const large = await upload(
      alice,
      bucket,
      `${aliceId}/oversize.${suffix}`,
      Buffer.alloc(limit + 1),
      type,
    );
    assert.match(large.error?.message, /maximum allowed size/i);
  }

  const edge = ok(await page(alice, "for_you", { page_limit: 1 }));
  assert.deepEqual(ids(edge), [seedDemo]);
  const ownerAudio = `${aliceId}/owner.wav`;
  const demoAudio = `${bobId}/owner.wav`;
  const draft = {
    title: "Owner fixture",
    audio_path: ownerAudio,
    bpm: 98,
    genre: "Fixture",
    mood: "Fixture",
    tags: [],
  };
  assert.equal((await alice.from("beats").insert(draft)).error?.code, "23514");
  for (const [sb, kind, duration] of [
    [alice, "beat", 90],
    [bob, "demo", 60],
  ]) {
    const result = await trustedUpload(
      sb,
      "owner.wav",
      "audio/wav",
      wave(duration),
      kind,
    );
    assert.equal(result.status, 200, result.code);
    assert.equal(result.media.durationSec, duration);
  }
  assert.equal(
    (
      await alice
        .from("beats")
        .insert({ ...draft, audio_path: beat.audio.path })
    ).error?.code,
    "23514",
  );
  assert.equal(
    (await bob.from("beats").insert({ ...draft, author_id: aliceId })).error
      ?.code,
    "42501",
  );
  const newBeat = ok(
    await alice.from("beats").insert(draft).select("id").single(),
  );
  assert.equal(ok(await get(bob, newBeat.id)).audio.durationSec, 90);
  assert.ok(
    (
      await upload(alice, audioBucket, ownerAudio, wave(), "audio/wav", {
        upsert: true,
      })
    ).error,
  );
  await alice.storage.from(audioBucket).remove([ownerAudio]);
  const intact = ok(await get(alice, newBeat.id)).audio.url;
  assert.equal((await download(intact, aliceToken)).status, 200);
  assert.deepEqual(
    ok(
      await bob
        .from("beats")
        .update({ title: "Unauthorized" })
        .eq("id", newBeat.id)
        .select(),
    ),
    [],
  );
  assert.deepEqual(
    ok(await bob.from("beats").delete().eq("id", newBeat.id).select()),
    [],
  );
  ok(
    await alice
      .from("beats")
      .update({ title: "Owner edit" })
      .eq("id", newBeat.id),
  );
  assert.equal(ok(await get(bob, newBeat.id)).title, "Owner edit");
  assert.equal(
    (
      await alice.from("demos").insert({
        title: "Too long",
        beat_id: seedBeat,
        audio_path: ownerAudio,
      })
    ).error?.code,
    "23514",
  );
  const newDemo = ok(
    await bob
      .from("demos")
      .insert({
        title: "Owner demo",
        beat_id: newBeat.id,
        audio_path: demoAudio,
      })
      .select("id")
      .single(),
  );
  assert.equal(ok(await get(alice, newDemo.id)).audio.durationSec, 60);
  assert.equal(ok(await get(alice, newBeat.id)).counts.demos, 1);
  assert.equal(
    (await alice.from("beats").delete().eq("id", newBeat.id)).error?.code,
    "23503",
  );

  // The new posts appear on fresh pages, while the tie at the old cursor stays stable.
  const afterInsert = ok(
    await page(alice, "for_you", { page_limit: 1, cursor: edge.nextCursor }),
  );
  assert.deepEqual(ids(afterInsert), [seedBeat]);
  const end = ok(
    await page(alice, "for_you", {
      page_limit: 1,
      cursor: afterInsert.nextCursor,
    }),
  );
  assert.deepEqual(ids(end), [seedOlderBeat]);
  assert.equal(end.nextCursor, null);

  sql(`insert into private.sandbox_post_reactions (post_id, profile_id, kind)
    values ('${newBeat.id}', '${aliceId}', 'like'), ('${newBeat.id}', '${bobId}', 'save');`);
  const viewedByAlice = ok(await get(alice, newBeat.id));
  const viewedByBob = ok(await get(bob, newBeat.id));
  assert.deepEqual(viewedByAlice.viewer, { liked: true, saved: false });
  assert.deepEqual(viewedByBob.viewer, { liked: false, saved: true });
  assert.deepEqual(viewedByAlice.counts, { likes: 1, saves: 1, demos: 1 });
  assert.deepEqual(viewedByBob.counts, viewedByAlice.counts);

  ok(await bob.from("demos").delete().eq("id", newDemo.id));
  assert.equal(ok(await get(alice, newBeat.id)).counts.demos, 0);
  ok(await alice.from("beats").delete().eq("id", newBeat.id));
  assert.equal((await get(alice, newBeat.id)).error?.message, "not_found");
  await expectDeniedResponse(download(intact, aliceToken));
}

export async function verifyRevokedMedia(
  sb,
  actorId,
  token,
  signedBeforeRevoke,
) {
  assert.equal((await page(sb, "for_you")).error?.message, "revoked");
  assert.equal((await get(sb, seedBeat)).error?.message, "revoked");
  assert.equal((await demos(sb, seedBeat)).error?.message, "revoked");
  assert.deepEqual(ok(await sb.from("demos").select()), []);
  assert.ok(
    (
      await upload(
        sb,
        audioBucket,
        `${actorId}/revoked.wav`,
        wave(),
        "audio/wav",
      )
    ).error,
  );
  await expectDeniedResponse(download(signedBeforeRevoke, token));
  console.log(
    "Sandbox media passed: shape, paging, counts, viewer isolation, RLS, upload limits, signatures, replay and revocation.",
  );
}
