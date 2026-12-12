import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";
import {
  playgroundIdentities,
  seedArtist,
  seedProducer,
  seedProfiles,
} from "./playground-fixtures.mjs";
import {
  client,
  deleteMail,
  latestMail,
  ok,
  redeem,
  requestCode,
  sql,
} from "./sandbox-local.mjs";
import { trustedUpload } from "./sandbox-upload-local.mjs";

export { seedArtist, seedProducer };
export const seedBeat = "18000000-0000-4000-8000-000000000101";
export const seedDemo = "18000000-0000-4000-8000-000000000102";
export const seedOlderBeat = "18000000-0000-4000-8000-000000000103";
export const seedBeatReport = "18000000-0000-4000-8000-000000000201";
export const seedDemoReport = "18000000-0000-4000-8000-000000000202";

// At 8 kHz this gives a deterministic, quiet square wave in 16-bit mono PCM.
export function wave(seconds = 0.05, period = 40) {
  return pcm(seconds, 8_000, (i) => (i % period < period / 2 ? 800 : -800));
}

function pcm(seconds, rate, sample) {
  const samples = Math.round(seconds * rate);
  const dataBytes = samples * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples; i++) wav.writeInt16LE(sample(i), 44 + i * 2);
  return wav;
}

const legacyMedia = [
  [seedProducer, "sandbox-audio", "paper-kick.wav", "audio/wav", wave(), 0.05],
  [
    seedArtist,
    "sandbox-audio",
    "velvet-meter.wav",
    "audio/wav",
    wave(0.05, 32),
    0.05,
  ],
  [
    seedProducer,
    "sandbox-covers",
    "paper-kick.png",
    "image/png",
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQsPQFAAELAJ+J4dBUAAAAAElFTkSuQmCC",
      "base64",
    ),
    null,
  ],
];

const rate = 22_050;
const beatLength = 60 / 92;
const previewSeconds = 10;
const notes = [110, 130.81, 164.81, 146.83, 110, 130.81, 196, 164.81];

function preview(melody) {
  return pcm(previewSeconds, rate, (i) => {
    const t = i / rate;
    const beat = t / beatLength;
    const pulse = t % beatLength;
    const step = Math.floor(beat * 2) % notes.length;
    const note = pulse % (beatLength / 2);
    const tone = Math.sin(2 * Math.PI * notes[step] * (melody ? 3 : 1) * note);
    const kick = Math.sin(
      2 * Math.PI * (50 * pulse + 1 - Math.exp(-65 * pulse)),
    );
    const fade = Math.min(t * 100, (previewSeconds - t) * 5, 1);
    return Math.round(
      fade *
        (tone * Math.min(note * 160, 1) * Math.exp(-9 * note) * 4700 +
          kick * Math.min(pulse * 250, 1) * Math.exp(-25 * pulse) * 6500),
    );
  });
}

function pngChunk(name, data) {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const payload = Buffer.concat([Buffer.from(name), data]);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(~crc >>> 0);
  return Buffer.concat([size, payload, checksum]);
}

function cover(palette) {
  const size = 256;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  const row = 1 + size * 3;
  const pixels = Buffer.alloc(size * row);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const band =
        Math.floor(Math.hypot(x - 125, y - 111) / 17) % palette.length;
      pixels.set(palette[band], y * row + 1 + x * 3);
    }
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export function mediaFixtures(playable) {
  if (!playable) return legacyMedia;
  return [
    [
      seedProducer,
      "sandbox-audio",
      "paper-kick.wav",
      "audio/wav",
      preview(false),
      previewSeconds,
    ],
    [
      seedArtist,
      "sandbox-audio",
      "velvet-meter.wav",
      "audio/wav",
      preview(true),
      previewSeconds,
    ],
    [
      seedProducer,
      "sandbox-covers",
      "paper-kick.png",
      "image/png",
      cover([
        [23, 12, 38],
        [181, 237, 38],
        [98, 71, 140],
      ]),
      null,
    ],
    [
      seedArtist,
      "sandbox-covers",
      "velvet-meter.png",
      "image/png",
      cover([
        [35, 15, 55],
        [232, 144, 223],
        [77, 88, 172],
      ]),
      null,
    ],
  ];
}

export async function seedSandboxMedia(count) {
  const playable = count !== undefined;
  const profiles = playable
    ? playgroundIdentities(count).filter(({ id }) => id)
    : seedProfiles.map((profile) => ({
        ...profile,
        email: `${profile.handle}@example.com`,
      }));
  const fixtures = mediaFixtures(playable);
  const owner = profiles.find(({ access }) => access === "owner");
  const lastTester = profiles.findLast(({ access }) => access === "admitted");
  for (const { id, handle, name, role, email, access } of profiles) {
    const status = access === "revoked" ? "revoked" : "pending";
    sql(`
      begin;
      insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at,
        confirmation_token, recovery_token, email_change_token_new, email_change, raw_app_meta_data, created_at, updated_at)
      values ('00000000-0000-0000-0000-000000000000', '${id}', 'authenticated', 'authenticated',
        '${email}', now(), '', '', '', '', '{"provider":"email","providers":["email"]}', now(), now())
      on conflict (id) do nothing;
      insert into public.beta_invites (id, email, role, status)
        values ('${id}', '${email}', '${role}', '${status}') on conflict do nothing;
      insert into public.profiles (id, handle, display_name, role) values ('${id}', '${handle}', '${name}', '${role}')
      on conflict (id) do nothing;
      ${
        access === "owner"
          ? `insert into public.user_roles (user_id, role)
        values ('${id}', 'admin') on conflict do nothing;`
          : ""
      }
      commit;
    `);

    const missing = fixtures.filter(([owner, bucket, filename, mime, body]) => {
      if (owner !== id) return false;
      const object =
        sql(`select concat_ws('|', metadata ->> 'size', metadata ->> 'mimetype',
        trim(both '"' from metadata ->> 'eTag')) from storage.objects
        where bucket_id = '${bucket}' and name = '${id}/${filename}';`).trim();
      if (!object) return true;
      const digest = createHash("md5").update(body).digest("hex");
      assert.equal(
        object,
        `${body.length}|${mime}|${digest}`,
        `Fixture object differs: ${filename}`,
      );
      return (
        sql(
          `select count(*) from private.sandbox_media where path = '${id}/${filename}' and owner_id = '${id}'`,
        ).trim() !== "1"
      );
    });
    if (missing.length) {
      const sb = client();
      const previous = await latestMail(email);
      // A retry after an interrupted seed can request a fresh local code.
      sql(
        `update auth.users set recovery_sent_at = now() - interval '61 seconds' where id = '${id}';`,
      );
      const { token, messageId } = await requestCode(sb, email, previous);
      ok(await redeem(sb, email, token));
      for (const [, , filename, contentType, body, durationSec] of missing) {
        const result = await trustedUpload(
          sb,
          filename,
          contentType,
          body,
          id === seedArtist ? "demo" : "beat",
        );
        assert.equal(
          result.status,
          200,
          `Seed ingest failed for ${filename}: ${result.code}`,
        );
        assert.equal(result.media.path, `${id}/${filename}`);
        assert.equal(result.media.durationSec, durationSec);
      }
      ok(await sb.auth.signOut());
      // Seed sign-ins consume their codes. Keep these out of the operator's inbox.
      if (playable) {
        await deleteMail(messageId);
        sql(
          `update auth.users set recovery_sent_at = now() - interval '61 seconds' where id = '${id}';`,
        );
      }
    }
  }

  sql(`
    begin;
    insert into public.sandbox_posts (id, kind, author_id, title, caption, created_at,
      audio_path, cover_path, bpm, musical_key, genre, mood, tags)
    values
      ('${seedBeat}', 'beat', '${seedProducer}', 'Paper Lantern', 'A synthetic preview.', '2026-01-02 12:00:00Z',
        '${seedProducer}/paper-kick.wav', '${seedProducer}/paper-kick.png', 92, 'Am', 'Lo-fi', 'Warm', array['synthetic']),
      ('${seedOlderBeat}', 'beat', '${seedProducer}', 'Quiet Meter', null, '2026-01-01 12:00:00Z',
        '${seedProducer}/paper-kick.wav', ${playable ? `'${seedProducer}/paper-kick.png'` : "null"}, 110, null, 'Electronic', 'Calm', array[]::text[])
    on conflict (id) do nothing;
    insert into public.sandbox_posts (id, kind, author_id, title, created_at, audio_path, beat_id, cover_path)
    values ('${seedDemo}', 'demo', '${seedArtist}', 'Velvet Count', '2026-01-02 12:00:00Z',
      '${seedArtist}/velvet-meter.wav', '${seedBeat}', ${playable ? `'${seedArtist}/velvet-meter.png'` : "null"})
    on conflict (id) do nothing;
    insert into private.sandbox_post_reactions (post_id, profile_id, kind, reacted_at)
    select '${seedBeat}'::uuid, u.id, fixture.kind, '2026-01-02 12:30:00Z'::timestamptz
    from (values ('${seedProducer}'::uuid, 'save'), ('${seedArtist}'::uuid, 'like')) fixture(profile_id, kind)
    join auth.users u on u.id = fixture.profile_id
    join public.beta_invites i on lower(btrim(i.email)) = lower(u.email)
    where i.status in ('pending', 'sent', 'accepted')
    on conflict do nothing;
    ${
      playable
        ? `
    insert into private.sandbox_reports (id, post_id, reporter_id, reason_code, note, status, created_at, resolved_at)
    values ('${seedBeatReport}', '${seedBeat}', '${seedArtist}', 'spam', 'Synthetic fixture report.', 'open',
        '2026-01-02 12:31:00Z', null),
      ('${seedDemoReport}', '${seedDemo}', '${seedProducer}', 'other', null, 'dismissed',
        '2026-01-02 12:32:00Z', '2026-01-02 12:33:00Z')
    on conflict do nothing;
    insert into private.sandbox_blocks values ('${lastTester.id}', '${owner.id}')
    on conflict do nothing;
    insert into private.sandbox_mutes values ('${lastTester.id}', '${count > 2 ? seedProducer : owner.id}')
    on conflict do nothing;
    `
        : ""
    }
    commit;
  `);
  assert.equal(
    sql(`select count(*) from public.sandbox_posts where id in
    ('${seedBeat}', '${seedDemo}', '${seedOlderBeat}');`).trim(),
    "3",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await seedSandboxMedia(process.env.BEATHUB_PLAYGROUND_TESTERS);
  console.log("Sandbox media seeded.");
}
