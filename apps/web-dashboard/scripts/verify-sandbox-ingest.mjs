import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { request } from "node:http";
import { setTimeout } from "node:timers/promises";
import { playgroundIdentities } from "./playground-fixtures.mjs";
import {
  client,
  ingestUrl,
  latestMail,
  ok,
  redeem,
  requestCode,
  sql,
} from "./sandbox-local.mjs";
import { trustedUpload, uploadId } from "./sandbox-upload-local.mjs";
import { mediaFixtures, seedBeat, wave } from "./seed-sandbox-media.mjs";

const container = "beathub-ingest-beathub-playground-verify";
assert.equal(process.env.BEATHUB_LOCAL_STACK, "beathub-playground-verify");
const [
  producer,
  artist,
  retryTester,
  hourlyTester,
  dailyTester,
  concurrentTester,
] = playgroundIdentities(process.env.BEATHUB_PLAYGROUND_TESTERS);
const wav = wave(0.25);
const png = mediaFixtures(true)[2][4];

function encode(body, input, args) {
  return execFileSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "ffmpeg",
      "-v",
      "error",
      "-f",
      input,
      "-i",
      "pipe:0",
      ...args,
      "pipe:1",
    ],
    { input: body },
  );
}
const mp3 = encode(wav, "wav", ["-c:a", "libmp3lame", "-f", "mp3"]);
const m4a = execFileSync(
  "docker",
  [
    "exec",
    "-i",
    container,
    "sh",
    "-ec",
    'dir=$(mktemp -d); trap \'rm -rf "$dir"\' EXIT; ffmpeg -v error -f wav -i pipe:0 -c:a aac "$dir/fixture.m4a"; cat "$dir/fixture.m4a"',
  ],
  { input: wav },
);
const jpeg = encode(png, "png_pipe", ["-frames:v", "1", "-f", "mjpeg"]);

async function signIn({ id, email }) {
  sql(
    `update auth.users set recovery_sent_at = now() - interval '61 seconds' where id = '${id}'`,
  );
  const sb = client();
  const { token } = await requestCode(sb, email, await latestMail(email));
  const session = ok(await redeem(sb, email, token)).session;
  assert.equal(session.user.id, id);
  return { sb, token: session.access_token, id };
}

function reserve({ sb }, filename, size = wav.length) {
  return sb.rpc("reserve_sandbox_upload_v1", {
    upload_id: uploadId(filename),
    filename,
    size_bytes: size,
    mime: "audio/wav",
    post_kind: "beat",
  });
}
const pathOf = (account, filename) => `${account.id}/${filename}`;
const upload = ({ sb }, filename, mime, body, kind, id) =>
  trustedUpload(sb, filename, mime, body, kind, id);
const reserveCount = (account) =>
  Number(
    sql(
      `select count(*) from private.sandbox_uploads where owner_id = '${account.id}'`,
    ),
  );

async function verifyError(resultPromise, code, status) {
  const result = await resultPromise;
  assert.equal(result.code, code);
  assert.equal(result.status, status);
  return result;
}

function verifyRetry(result, maximum, minimum = 1) {
  assert.equal(result.code, "rate_limited");
  assert.ok(Number.isInteger(result.retry_after));
  assert.ok(
    result.retry_after >= minimum && result.retry_after <= maximum,
    "Retry time outside its window",
  );
}

const [a, b, retry, hourly, daily, concurrent] = await Promise.all(
  [
    producer,
    artist,
    retryTester,
    hourlyTester,
    dailyTester,
    concurrentTester,
  ].map(signIn),
);
const fixtures = [
  [a, "probe.wav", "audio/wav", wav, "pcm_s16le"],
  [b, "probe.mp3", "audio/mpeg", mp3, "mp3"],
  [b, "probe.m4a", "audio/mp4", m4a, "aac"],
  [a, "probe.png", "image/png", png, "png"],
  [a, "probe.jpg", "image/jpeg", jpeg, "mjpeg"],
];
for (const [actor, file, mime, body, codec] of fixtures) {
  const result = await upload(actor, file, mime, body);
  assert.equal(result.status, 200, `${file}: ${result.code}`);
  assert.deepEqual(result.media, {
    path: pathOf(actor, file),
    url: null,
    bytes: body.length,
    contentType: mime,
    durationSec: result.media.durationSec,
  });
  if (mime.startsWith("audio/"))
    assert.ok(
      result.media.durationSec >= 0.25 && result.media.durationSec < 0.5,
    );
  else assert.equal(result.media.durationSec, null);
  const sha256 = createHash("sha256").update(body).digest("hex");
  assert.equal(
    sql(`select concat_ws('|', m.codec, m.sha256, m.width, m.height)
    from private.sandbox_media m join storage.objects o on o.id = m.object_id and o.version = m.object_version
    where m.path = '${result.media.path}' and m.owner_id = '${actor.id}'`).trim(),
    `${codec}|${sha256}${mime.startsWith("image/") ? "|256|256" : ""}`,
  );
}

const badImage = Buffer.from(png);
badImage.writeUInt32BE(3000, 16);
const brokenPng = Buffer.from(png);
brokenPng[45] ^= 0xff;
for (const [file, mime, body, code, status, kind] of [
  [
    "bad.txt",
    "text/plain",
    Buffer.from("unrecognized"),
    "unsupported_media",
    415,
  ],
  ["unknown.wav", "audio/wav", Buffer.alloc(48), "unsupported_media", 415],
  ["mismatch.mp3", "audio/mpeg", wav, "invalid_media", 422],
  ["truncated.wav", "audio/wav", wav.subarray(0, -1), "invalid_media", 422],
  ["truncated.mp3", "audio/mpeg", mp3.subarray(0, -1), "invalid_media", 422],
  ["truncated.m4a", "audio/mp4", m4a.subarray(0, -1), "invalid_media", 422],
  ["dimensions.png", "image/png", badImage, "invalid_media", 422],
  ["broken.png", "image/png", brokenPng, "invalid_media", 422],
  [
    "two-images.jpg",
    "image/jpeg",
    Buffer.concat([jpeg, jpeg]),
    "invalid_media",
    422,
  ],
  ["too-long-beat.wav", "audio/wav", wave(90.001), "too_long", 422],
  ["too-long-demo.wav", "audio/wav", wave(60.001), "too_long", 422, "demo"],
]) {
  // Keep failure allowance tests independent of existing seed reservations.
  await verifyError(upload(retry, file, mime, body, kind), code, status);
  assert.equal(
    sql(
      `select count(*) from storage.objects where name = '${pathOf(retry, file)}'`,
    ).trim(),
    "0",
  );
}

assert.equal(
  ok(await reserve(retry, "oversize.wav", 8 * 1024 * 1024 + 1)).code,
  "too_large",
);
sql("update private.sandbox_ingest_config set audio_bytes = 1024");
await verifyError(
  upload(retry, "oversize.wav", "audio/wav", wav),
  "too_large",
  413,
);
assert.equal(
  sql(
    "select file_size_limit from storage.buckets where id = 'sandbox-audio'",
  ).trim(),
  "1024",
);
sql("update private.sandbox_ingest_config set audio_bytes = default");

assert.ok(
  (
    await a.sb.storage.from("sandbox-audio").upload(pathOf(a, "raw.wav"), wav, {
      contentType: "audio/wav",
    })
  ).error,
);
await verifyError(
  upload(a, pathOf(b, "escape.wav"), "audio/wav", wav),
  "invalid_media",
  422,
);
assert.ok(
  (
    await a.sb.rpc("claim_sandbox_upload_v1", {
      actor: b.id,
      upload_id: uploadId("probe.mp3"),
      attempt_id: uploadId("spoof"),
    })
  ).error,
);
const post = {
  title: "Ingest fixture",
  bpm: 90,
  genre: "Fixture",
  mood: "Fixture",
  tags: [],
};
for (const media of [
  { audio_path: pathOf(b, "probe.mp3") },
  {
    audio_path: pathOf(a, "probe.wav"),
    cover_path: pathOf(b, "velvet-meter.png"),
  },
  { audio_path: pathOf(a, "absent.wav") },
]) {
  assert.equal(
    (await a.sb.from("beats").insert({ ...post, ...media })).error?.code,
    "23514",
  );
}
ok(
  await a.sb.from("beats").insert({
    ...post,
    audio_path: pathOf(a, "probe.wav"),
    cover_path: pathOf(a, "probe.jpg"),
  }),
);
ok(
  await b.sb.from("demos").insert({
    title: "Ingest demo",
    beat_id: seedBeat,
    audio_path: pathOf(b, "probe.m4a"),
  }),
);

const beforeRetry = reserveCount(retry);
const interrupted = "interrupted.wav";
await new Promise((resolve, reject) => {
  const route = `${ingestUrl}/uploads/${uploadId(interrupted)}?filename=${interrupted}&kind=beat`;
  const req = request(route, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${retry.token}`,
      expect: "100-continue",
      "content-type": "audio/wav",
      "content-length": wav.length,
    },
  });
  req.on("error", (error) =>
    error.code === "ECONNRESET" ? resolve() : reject(error),
  );
  req.on("response", (response) =>
    reject(new Error(`Unexpected interruption status ${response.statusCode}`)),
  );
  req.on("continue", () => {
    req.write(wav.subarray(0, 20), () => req.destroy());
  });
  req.setTimeout(5000, () =>
    req.destroy(new Error("Did not begin receiving upload")),
  );
  req.flushHeaders();
});
async function eventually(test, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (test()) return;
    await setTimeout(250);
  }
  assert.fail("Timed verification condition did not settle");
}
await eventually(
  () =>
    sql(
      `select attempt is null from private.sandbox_uploads where path = '${pathOf(retry, interrupted)}'`,
    ).trim() === "t",
);
const accepted = await upload(retry, interrupted, "audio/wav", wav);
assert.equal(accepted.status, 200, accepted.code);
assert.deepEqual(await upload(retry, interrupted, "audio/wav", wav), accepted);
assert.equal(reserveCount(retry), beforeRetry + 1);
await verifyError(
  upload(retry, interrupted, "audio/wav", wave(0.5)),
  "invalid_media",
  422,
);

sql("update private.sandbox_ingest_config set uploads_per_hour = 1");
assert.equal(
  (await upload(hourly, "hourly.wav", "audio/wav", wav)).status,
  200,
);
const hourlyLimit = await verifyError(
  upload(hourly, "hourly-2.wav", "audio/wav", wav),
  "rate_limited",
  429,
);
verifyRetry(hourlyLimit, 3600, 3580);
assert.equal(Number(hourlyLimit.retryHeader), hourlyLimit.retry_after);
sql(`update private.sandbox_uploads set reserved_at = now() - interval '1 hour 1 second' where owner_id = '${hourly.id}';
  update private.sandbox_ingest_config set uploads_per_hour = default, bytes_per_day = ${wav.length * 3 - 1}`);
assert.equal(ok(await reserve(hourly, "hourly-2.wav")).owner, hourly.id);
for (const n of [1, 2])
  assert.equal(
    (await upload(daily, `daily-${n}.wav`, "audio/wav", wav)).status,
    200,
  );
sql(
  `update private.sandbox_uploads set reserved_at = now() - interval '12 hours' where path = '${pathOf(daily, "daily-1.wav")}'`,
);
verifyRetry(ok(await reserve(daily, "daily-3.wav")), 43200, 43180);
sql(
  "update private.sandbox_ingest_config set bytes_per_day = default, in_flight = 1",
);

const bookings = await Promise.all(
  ["pending-a.wav", "pending-b.wav"].map(async (file) => [
    file,
    ok(await reserve(concurrent, file)),
  ]),
);
const [pending] = bookings.find(([, result]) => result.owner);
verifyRetry(bookings.find(([, result]) => result.code)?.[1], 600, 580);
assert.equal(ok(await reserve(concurrent, pending)).owner, concurrent.id);
assert.equal(reserveCount(concurrent), 1);

// Simulate a crashed worker that wrote an immutable object before manifest commit.
function storeOrphan(orphanPath) {
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "node",
      "--input-type=module",
      "-e",
      `
  import { readFileSync } from "node:fs";
  const response = await fetch(process.env.SUPABASE_API + "/storage/v1/object/sandbox-audio/${orphanPath}", {
    method: "POST", body: readFileSync(0),
    headers: { apikey: process.env.INGEST_SECRET_KEY, "content-type": "audio/wav", "cache-control": "max-age=0" }
  });
  if (!response.ok) process.exitCode = 1;
`,
    ],
    { input: wav },
  );
}
const orphanPath = pathOf(concurrent, pending);
storeOrphan(orphanPath);
assert.equal(
  sql(
    `select count(*) from storage.objects where name = '${orphanPath}'`,
  ).trim(),
  "1",
);
sql(
  `update private.sandbox_uploads set expires_at = now() - interval '1 second' where path = '${orphanPath}'`,
);
await verifyError(
  upload(concurrent, pending, "audio/wav", wav),
  "upload_expired",
  410,
);
await eventually(
  () =>
    sql(
      `select count(*) from storage.objects where name = '${orphanPath}'`,
    ).trim() === "0",
);
assert.equal(
  sql(
    `select count(*) from private.sandbox_media where path = '${orphanPath}'`,
  ).trim(),
  "0",
);
assert.equal(ok(await reserve(concurrent, "fresh.wav")).owner, concurrent.id);
storeOrphan(pathOf(concurrent, "fresh.wav"));
const recovered = await upload(concurrent, "fresh.wav", "audio/wav", wav);
assert.equal(recovered.status, 200, recovered.code);
sql("update private.sandbox_ingest_config set in_flight = default");

assert.equal(ok(await reserve(b, "pending-revocation.wav")).owner, b.id);
sql(`update public.beta_invites set status = 'revoked' where id = '${b.id}'`);
await verifyError(upload(b, "revoked.wav", "audio/wav", wav), "revoked", 403);
await verifyError(
  upload(b, "pending-revocation.wav", "audio/wav", wav),
  "revoked",
  403,
);
assert.ok(
  (
    await b.sb.storage.from("sandbox-audio").upload(pathOf(b, "raw.wav"), wav, {
      contentType: "audio/wav",
    })
  ).error,
);
const outside = client();
assert.equal(
  (
    await outside.auth.signInWithOtp({
      email: playgroundIdentities().at(-1).email,
    })
  ).error?.message,
  "not_invited",
);
assert.ok((await reserve({ sb: outside }, "anonymous.wav")).error);
const noSession = await fetch(
  `${ingestUrl}/uploads/${uploadId("anonymous")}?filename=anonymous.wav&kind=beat`,
  {
    method: "PUT",
    headers: { "content-type": "audio/wav" },
    body: wav,
  },
);
assert.equal(noSession.status, 403);

console.log(
  "Sandbox ingest passed: five formats, actual metadata, all rejection codes, ownership, quota windows, interrupted retry and timed cleanup.",
);
