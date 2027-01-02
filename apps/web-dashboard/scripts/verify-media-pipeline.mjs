// Processed uploads end to end: a full beat with its preview, a recorded take, a video and photos,
// and who can and cannot reach the stored files. Needs FFmpeg on the host for the fixtures.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { playgroundIdentities } from "./playground-fixtures.mjs";
import {
  client,
  ingestUrl,
  key,
  latestMail,
  ok,
  redeem,
  requestCode,
  sql,
  url,
} from "./sandbox-local.mjs";

const [, , seller, buyer] = playgroundIdentities(
  process.env.BEATHUB_PLAYGROUND_TESTERS,
);
const startedAt = sql("select now()").trim();
const directory = mkdtempSync(join(tmpdir(), "beathub-media-"));

function make(name, ...args) {
  const path = join(directory, name);
  execFileSync("ffmpeg", ["-v", "error", "-y", ...args, path]);
  return readFileSync(path);
}
const tone = (hz, seconds) => [
  "-f",
  "lavfi",
  "-i",
  `sine=frequency=${hz}:sample_rate=44100:duration=${seconds}`,
];

async function signIn({ id, email }) {
  sql(
    `update auth.users set recovery_sent_at = now() - interval '61 seconds' where id = '${id}'`,
  );
  const sb = client();
  const { token } = await requestCode(sb, email, await latestMail(email));
  const { session } = ok(await redeem(sb, email, token));
  return { sb, id, token: session.access_token };
}

async function upload(
  who,
  kind,
  filename,
  mime,
  body,
  options,
  id = randomUUID(),
) {
  const query = new URLSearchParams({
    kind,
    filename,
    ...(options && { options: JSON.stringify(options) }),
  });
  const response = await fetch(`${ingestUrl}/media/${id}?${query}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${who.token}`, "content-type": mime },
    body,
    signal: AbortSignal.timeout(120000),
  });
  return { status: response.status, id, ...(await response.json()) };
}

const read = (path, who, headers) =>
  fetch(url + path, {
    headers: {
      apikey: key,
      ...(who && { authorization: `Bearer ${who.token}` }),
      ...headers,
    },
  });
const post = async (who, id) =>
  ok(await who.sb.rpc("get_post_v1", { post_id: id }));

try {
  const [a, b] = await Promise.all([seller, buyer].map(signIn));

  // A full beat: the untouched file is stored, and only a short preview can be attached to a post.
  const full = make("full.wav", ...tone(220, 40), "-ac", "2");
  const beat = await upload(
    a,
    "master",
    "My Beat (final).wav",
    "audio/wav",
    full,
    {
      previewStartSec: 10,
      previewLengthSec: 15,
    },
  );
  assert.equal(beat.status, 200, beat.code);
  const { master, preview } = beat.files;
  assert.ok(preview.durationSec < 15.2 && preview.bytes < full.length / 10);
  assert.equal(
    sql(
      `select concat_ws('|', filename, content_type, bytes, sha256, owner_id) from public.media_master_v1('${master.path}')`,
    ).trim(),
    [
      "My Beat (final).wav",
      "audio/wav",
      full.length,
      createHash("sha256").update(full).digest("hex"),
      a.id,
    ].join("|"),
  );
  // Sending the same upload again returns the same files.
  const repeat = await upload(
    a,
    "master",
    "My Beat (final).wav",
    "audio/wav",
    full,
    { previewStartSec: 10, previewLengthSec: 15 },
    beat.id,
  );
  assert.deepEqual(repeat.files, beat.files);
  assert.equal(
    (await upload(a, "master", "other.wav", "audio/wav", full, {}, beat.id))
      .code,
    "invalid_media",
  );

  const beatRow = {
    title: "Pipeline beat",
    bpm: 92,
    genre: "Fixture",
    mood: "Fixture",
    tags: [],
  };
  assert.equal(
    (await a.sb.from("beats").insert({ ...beatRow, audio_path: master.path }))
      .error?.code,
    "23514",
  );
  assert.equal(
    (await b.sb.from("beats").insert({ ...beatRow, audio_path: preview.path }))
      .error?.code,
    "23514",
  );
  const beatId = randomUUID();
  const newBeat = { ...beatRow, id: beatId, audio_path: preview.path };
  ok(await a.sb.from("beats").insert(newBeat));
  assert.equal((await a.sb.from("beats").insert(newBeat)).error?.code, "23505");

  // Nobody with an app token can read the full file, the owner included.
  for (const who of [a, b, null]) {
    for (const scope of ["authenticated", "public", "sign"])
      assert.ok(
        !(
          await read(
            `/storage/v1/object/${scope}/beat-masters/${master.path}`,
            who,
          )
        ).ok,
      );
  }
  const ticket = (await post(b, beatId)).audio.url;
  assert.equal((await read(ticket, b, { range: "bytes=0-99" })).status, 206);
  assert.ok(
    !(
      await read(
        ticket
          .replace("sandbox-audio", "beat-masters")
          .replace(preview.path, master.path),
        b,
      )
    ).ok,
  );
  for (const who of [a, b]) {
    assert.ok(
      (
        await who.sb.storage
          .from("beat-masters")
          .createSignedUrl(master.path, 60)
      ).error,
    );
    assert.deepEqual(
      ok(await who.sb.storage.from("beat-masters").list(a.id)),
      [],
    );
    assert.ok(
      (
        await who.sb.storage
          .from("beat-masters")
          .upload(`${who.id}/x.wav`, full)
      ).error,
    );
    ok(await who.sb.storage.from("beat-masters").remove([master.path]));
    assert.ok(
      (await who.sb.rpc("media_master_v1", { master_path: master.path })).error,
    );
    assert.ok(
      (
        await who.sb.rpc("claim_media_job_v1", {
          actor: a.id,
          upload_id: beat.id,
          attempt_id: randomUUID(),
        })
      ).error,
    );
  }
  assert.equal(
    sql(`select count(*) from public.media_master_v1('${master.path}')`).trim(),
    "1",
  );

  // A take over that beat, posted as a demo and played by somebody else.
  const voice = make("voice.m4a", ...tone(900, 6));
  const take = await upload(b, "take", "take.m4a", "audio/mp4", voice, {
    beatId,
    leadMs: 400,
    withBeat: true,
  });
  assert.equal(take.status, 200, take.code);
  assert.ok(Math.abs(take.files.audio.durationSec - 5.6) < 0.2);
  const demoId = ok(
    await b.sb
      .from("demos")
      .insert({
        title: "Take",
        beat_id: beatId,
        audio_path: take.files.audio.path,
      })
      .select("id")
      .single(),
  ).id;
  const demo = await post(a, demoId);
  const heard = await read(demo.audio.url, a);
  assert.equal(heard.status, 200);
  assert.equal((await heard.arrayBuffer()).byteLength, take.files.audio.bytes);
  assert.equal(
    (
      await upload(b, "take", "take.m4a", "audio/mp4", voice, {
        beatId: randomUUID(),
      })
    ).code,
    "beat_unavailable",
  );
  assert.equal(
    (
      await upload(b, "take", "take.m4a", "audio/mp4", voice, {
        beatId,
        extra: 1,
      })
    ).code,
    "invalid_media",
  );

  // A video post streams with ranges and has a poster. Its sound is the post's audio.
  const film = make(
    "film.mov",
    "-f",
    "lavfi",
    "-i",
    "testsrc=s=720x1280:d=3",
    ...tone(440, 3),
    "-pix_fmt",
    "yuv420p",
    "-preset",
    "ultrafast",
  );
  const clip = await upload(b, "video", "IMG_1.MOV", "video/quicktime", film);
  assert.equal(clip.status, 200, clip.code);
  const { video, poster, audio } = clip.files;
  assert.equal(
    (
      await b.sb.from("demos").insert({
        title: "Half",
        beat_id: beatId,
        audio_path: audio.path,
        video_path: video.path,
      })
    ).error?.code,
    "23514",
  );
  assert.equal(
    (
      await a.sb.from("beats").insert({
        ...beatRow,
        audio_path: preview.path,
        video_path: video.path,
        poster_path: poster.path,
      })
    ).error?.code,
    "23514",
  );
  const videoId = ok(
    await b.sb
      .from("demos")
      .insert({
        title: "Clip",
        beat_id: beatId,
        audio_path: audio.path,
        video_path: video.path,
        poster_path: poster.path,
      })
      .select("id")
      .single(),
  ).id;
  const shown = await post(a, videoId);
  assert.deepEqual([shown.video.width, shown.video.height], [720, 1280]);
  const range = await read(shown.video.url, a, { range: "bytes=0-1023" });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get("content-type"), "video/mp4");
  assert.equal((await read(shown.poster.url, a)).status, 200);
  assert.ok(
    !(await read(shown.video.url, b)).ok,
    "a ticket works only in the session it was issued to",
  );
  assert.equal(demo.video, undefined);
  // A takedown applies to a ticket that is already out.
  sql(
    `update public.sandbox_posts set removed_at = now() where id = '${videoId}'`,
  );
  assert.ok(!(await read(shown.video.url, a)).ok);

  // A video with the beat mixed in: it is cut, carries text, and can only be posted on that beat.
  const mixed = await upload(b, "video", "IMG_2.MOV", "video/quicktime", film, {
    startSec: 1,
    lengthSec: 2,
    coverSec: 2,
    beatId,
    beatStartSec: 3,
    voiceVolume: 0,
    beatVolume: 0.8,
  });
  assert.equal(mixed.status, 200, mixed.code);
  assert.ok(Math.abs(mixed.files.video.durationSec - 2) < 0.2);
  const clipRow = (files) => ({
    title: "Cook up",
    audio_path: files.audio.path,
    video_path: files.video.path,
    poster_path: files.poster.path,
  });
  assert.equal(
    (await b.sb.from("demos").insert(clipRow(mixed.files))).error?.code,
    "23514",
    "a video that contains a beat names it",
  );
  const overlays = [
    { text: "Out now", x: 0.5, y: 0.3, ink: "white", filled: true },
  ];
  const mixedId = randomUUID();
  ok(
    await b.sb.from("demos").insert({
      ...clipRow(mixed.files),
      id: mixedId,
      beat_id: beatId,
      overlays,
    }),
  );
  assert.deepEqual((await post(a, mixedId)).overlays, overlays);
  for (const bad of [
    [],
    [{ ...overlays[0], ink: "#fff" }],
    [{ ...overlays[0], ink: null }],
    [{ ...overlays[0], x: 2 }],
    [{ ...overlays[0], text: " " }],
    [{ ...overlays[0], extra: 1 }],
    Array(4).fill(overlays[0]),
  ])
    assert.equal(
      (
        await b.sb.from("demos").insert({
          ...clipRow(mixed.files),
          beat_id: beatId,
          overlays: bad,
        })
      ).error?.code,
      "23514",
    );
  for (const options of [
    { beatId, voiceVolume: 2 },
    { beatVolume: 1 },
    { startSec: "1" },
    { beatId, extra: 1 },
  ])
    assert.equal(
      (await upload(b, "video", "IMG_3.MOV", "video/quicktime", film, options))
        .code,
      "invalid_media",
    );
  assert.equal(
    (
      await upload(b, "video", "IMG_4.MOV", "video/quicktime", film, {
        beatId: randomUUID(),
      })
    ).code,
    "beat_unavailable",
  );

  // A promo video needs no beat. A recording without a picture still does.
  const promo = await upload(b, "video", "promo.mov", "video/quicktime", film);
  const promoId = randomUUID();
  ok(await b.sb.from("demos").insert({ ...clipRow(promo.files), id: promoId }));
  assert.equal((await post(a, promoId)).beatId, null);
  ok(await a.sb.rpc("list_posts_v1", { lane: "demos" }));
  assert.equal(
    (
      await b.sb
        .from("demos")
        .insert({ title: "Loose", audio_path: take.files.audio.path })
    ).error?.code,
    "23514",
  );

  // A profile photo is public once it is verified, and only its owner can use it.
  const face = make(
    "face.jpg",
    "-f",
    "lavfi",
    "-i",
    "testsrc=s=900x1200",
    "-frames:v",
    "1",
  );
  const photo = await upload(a, "avatar", "me.jpg", "image/jpeg", face);
  assert.equal(photo.status, 200, photo.code);
  const { avatar } = photo.files;
  const saved = ok(
    await a.sb
      .from("profiles")
      .update({ avatar })
      .eq("id", a.id)
      .select("avatar")
      .single(),
  ).avatar;
  const photoResponse = await fetch(url + saved.url);
  assert.equal(photoResponse.status, 200);
  assert.match(photoResponse.headers.get("cache-control"), /max-age=31536000/);
  assert.equal((await post(b, beatId)).author.avatar.url, saved.url);
  assert.equal(
    (await b.sb.from("profiles").update({ avatar }).eq("id", b.id)).error
      ?.message,
    "invalid_avatar",
  );
  ok(
    await a.sb
      .from("profiles")
      .update({ avatar: { ...avatar, bytes: 1, contentType: "text/html" } })
      .eq("id", a.id),
  );
  assert.deepEqual(
    ok(await a.sb.from("profiles").select("avatar").eq("id", a.id).single())
      .avatar,
    saved,
  );
  const cover = await upload(
    a,
    "cover",
    "art.png",
    "image/png",
    make(
      "art.png",
      "-f",
      "lavfi",
      "-i",
      "testsrc=s=3000x3000",
      "-frames:v",
      "1",
    ),
  );
  assert.equal(cover.status, 200, cover.code);
  ok(
    await a.sb.from("beats").insert({
      ...beatRow,
      audio_path: preview.path,
      cover_path: cover.files.cover.path,
    }),
  );

  // Wrong files, budgets and cleanup.
  assert.equal(
    (await upload(b, "video", "x.mov", "video/quicktime", full)).status,
    422,
  );
  assert.equal(
    (await upload(b, "video", "x.exe", "application/octet-stream", full))
      .status,
    415,
  );
  assert.equal(
    (await upload({ token: "bad" }, "cover", "x.png", "image/png", face))
      .status,
    403,
  );
  sql("update private.sandbox_ingest_config set jobs_per_hour = 1");
  const limited = await upload(b, "cover", "x.jpg", "image/jpeg", face);
  assert.equal(limited.status, 429);
  assert.ok(limited.retry_after > 0);
  sql("update private.sandbox_ingest_config set jobs_per_hour = default");

  // A replaced photo is listed for removal. The current photo, previews and full files never are.
  const second = await upload(a, "avatar", "me2.jpg", "image/jpeg", face);
  ok(
    await a.sb
      .from("profiles")
      .update({ avatar: second.files.avatar })
      .eq("id", a.id),
  );
  assert.equal(
    sql(`begin; update private.media_jobs set expires_at = now() - interval '1 second';
      select path from public.sweep_media_jobs_v1(); rollback;`).trim(),
    avatar.path,
  );
  console.log(
    "Processed uploads, paid file privacy, video streaming and profile photos passed.",
  );
} finally {
  sql(`update private.sandbox_ingest_config set jobs_per_hour = default;
    delete from public.sandbox_posts where created_at >= '${startedAt}';
    update public.profiles set avatar = null where id = '${seller.id}'`);
  rmSync(directory, { recursive: true, force: true });
}
