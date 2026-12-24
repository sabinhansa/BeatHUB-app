// Fills a disposable stack with the offline demo's people, posts and Shop listings, so the app has a
// real catalog to show. Rows come from supabase/seed/catalog.json, which a frontend test keeps equal
// to the fixtures. Running it again adds nothing.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { ok, sql, url } from "./sandbox-local.mjs";
import { createClient } from "@supabase/supabase-js";

const secret = process.env.BEATHUB_LOCAL_SECRET_KEY;
assert.ok(secret, "Set the disposable stack's secret key");
const seed = JSON.parse(
  readFileSync(
    new URL("../supabase/seed/catalog.json", import.meta.url),
    "utf8",
  ),
);
const storage = createClient(url, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
}).storage;

const BITRATES = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320,
];
const RATES = [44100, 48000, 32000];

/** Cuts an MPEG-1 Layer III file at a frame boundary so it fits a preview limit. */
function preview(file, maxSeconds) {
  const source = readFileSync(
    new URL(`../../../frontend/assets/media/audio/${file}`, import.meta.url),
  );
  const start =
    source.toString("latin1", 0, 3) === "ID3"
      ? 10 +
        source
          .subarray(6, 10)
          .reduce((size, byte) => size * 128 + (byte & 127), 0)
      : 0;
  let at = start;
  let seconds = 0;
  while (at + 4 <= source.length) {
    const [a, b, c] = source.subarray(at, at + 3);
    if (a !== 0xff || (b & 0xfe) !== 0xfa) break;
    const rate = RATES[(c >> 2) & 3];
    const size =
      Math.floor((144_000 * BITRATES[c >> 4]) / rate) + ((c >> 1) & 1);
    if (at + size > source.length || seconds + 1152 / rate > maxSeconds) break;
    seconds += 1152 / rate;
    at += size;
  }
  assert.ok(seconds > 1, `${file} is not a readable MP3`);
  return {
    body: source.subarray(start, at),
    durationSec: Number(seconds.toFixed(3)),
  };
}

const literal = (value) => `$seed$${JSON.stringify(value)}$seed$::jsonb`;

const people = seed.profiles.map((profile) => ({
  ...profile,
  email: `${profile.handle}@example.com`,
}));
sql(`begin;
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, raw_app_meta_data, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, now(), '', '', '', '',
    '{"provider":"email","providers":["email"]}', now(), now()
  from jsonb_to_recordset(${literal(people)}) as p(id uuid, email text)
  on conflict (id) do nothing;
  insert into public.beta_invites (id, email, role, status)
  select id, email, role, 'accepted' from jsonb_to_recordset(${literal(people)}) as p(id uuid, email text, role text)
  on conflict do nothing;
  insert into public.profiles (id, handle, display_name, role, bio, location, links)
  select id, handle, "displayName", role, bio, location, links
  from jsonb_to_recordset(${literal(people)})
    as p(id uuid, handle text, "displayName" text, role text, bio text, location text, links jsonb)
  on conflict (id) do nothing;
  commit;`);

// Each person owns a copy of the audio they post or sell, cut to the limit of its use.
const files = new Map();
const use = (owner, file, seconds) => {
  if (!file) return null;
  const name = `${file.replace(/\.mp3$/, "")}-${seconds}.mp3`;
  const path = `${owner}/${name}`;
  files.set(path, { owner, path, file, seconds });
  return path;
};
const listings = seed.listings.map((listing) => ({
  ...listing,
  audioPath: use(listing.sellerId, listing.audioFile, 90),
}));
const posts = seed.posts.map((post) => ({
  ...post,
  audioPath: use(post.authorId, post.audioFile, post.kind === "beat" ? 90 : 60),
}));

const known = new Set(
  sql("select path from private.sandbox_media;").split(/\r?\n/),
);
const missing = [...files.values()].filter(({ path }) => !known.has(path));
const cuts = new Map();
const uploaded = await Promise.all(
  missing.map(async ({ owner, path, file, seconds }) => {
    const id = `${file}:${seconds}`;
    if (!cuts.has(id)) cuts.set(id, preview(file, seconds));
    const { body, durationSec } = cuts.get(id);
    ok(
      await storage.from("sandbox-audio").upload(path, body, {
        contentType: "audio/mpeg",
        cacheControl: "0",
        upsert: true,
      }),
    );
    return {
      path,
      owner,
      bytes: body.length,
      durationSec,
      sha256: createHash("sha256").update(body).digest("hex"),
    };
  }),
);

sql(`begin;
  insert into private.sandbox_media (path, owner_id, bucket, content_type, bytes, duration_sec,
    object_id, object_version, codec, sha256)
  select m.path, m.owner, 'sandbox-audio', 'audio/mpeg', m.bytes, m."durationSec", o.id, o.version, 'mp3', m.sha256
  from jsonb_to_recordset(${literal(uploaded)}) as m(path text, owner uuid, bytes integer, "durationSec" numeric, sha256 text)
  join storage.objects o on o.bucket_id = 'sandbox-audio' and o.name = m.path;

  -- Listings and posts point at each other, so listings gain their post once it exists.
  insert into public.listings (id, seller_id, type, status, title, description, genre, moods, tags, contents, bpm,
    musical_key, art_color, art_ink, art_motif, audio_path, preview_start_sec, preview_length_sec, free_download,
    offers_enabled, bulk_buy, bulk_free, created_at, published_at)
  select id, "sellerId", type, 'published', title, description, genre,
    array(select jsonb_array_elements_text(moods)), array(select jsonb_array_elements_text(tags)),
    array(select jsonb_array_elements_text(contents)), bpm, "musicalKey", artwork ->> 'color', artwork ->> 'ink',
    (artwork ->> 'motif')::smallint, "audioPath", "previewStartSec", "previewLengthSec", "freeDownload",
    "offersEnabled", ("bulkDeal" ->> 'buy')::smallint, ("bulkDeal" ->> 'free')::smallint, "createdAt", "createdAt"
  from jsonb_to_recordset(${literal(listings)}) as l(id uuid, "sellerId" uuid, type text, title text, description text,
    genre text, moods jsonb, tags jsonb, contents jsonb, bpm numeric, "musicalKey" text, artwork jsonb,
    "audioPath" text, "previewStartSec" numeric, "previewLengthSec" numeric, "freeDownload" boolean,
    "offersEnabled" boolean, "bulkDeal" jsonb, "createdAt" timestamptz)
  on conflict (id) do nothing;
  insert into public.listing_options (listing_id, option_key, name, enabled, price_cents, files, terms, delivery_days,
    revisions, includes, position)
  select l.id, o ->> 'id', o ->> 'name', coalesce((o ->> 'enabled')::boolean, true), (o ->> 'priceCents')::integer,
    array(select jsonb_array_elements_text(coalesce(o -> 'files', '[]'))), o -> 'terms',
    (o ->> 'deliveryDays')::smallint, (o ->> 'revisions')::smallint,
    array(select jsonb_array_elements_text(coalesce(o -> 'includes', '[]'))), ordinal
  from jsonb_to_recordset(${literal(listings)}) as l(id uuid, options jsonb),
    jsonb_array_elements(l.options) with ordinality option(o, ordinal)
  on conflict do nothing;
  insert into public.sandbox_posts (id, kind, author_id, title, caption, created_at, audio_path, bpm, musical_key,
    genre, mood, tags, beat_id, listing_id)
  select id, kind, "authorId", title, caption, "createdAt", "audioPath", bpm, "musicalKey", genre, mood,
    case when kind = 'beat' then array(select jsonb_array_elements_text(tags)) end, "beatId", "listingId"
  from jsonb_to_recordset(${literal(posts)}) as p(id uuid, kind text, "authorId" uuid, title text, caption text,
    "createdAt" timestamptz, "audioPath" text, bpm numeric, "musicalKey" text, genre text, mood text, tags jsonb,
    "beatId" uuid, "listingId" uuid)
  order by kind
  on conflict (id) do nothing;
  update public.listings l set post_id = s."postId"
  from jsonb_to_recordset(${literal(listings)}) as s(id uuid, "postId" uuid)
  where s.id = l.id and s."postId" is not null and l.post_id is null;

  -- A fixed scatter of likes and saves between the seeded people.
  insert into private.sandbox_post_reactions (post_id, profile_id, kind, reacted_at)
  select p.id, r.id, k.kind, p.created_at + interval '1 hour'
  from public.sandbox_posts p, public.profiles r, (values ('like', 3), ('save', 7)) k(kind, spread)
  where p.id in (select (value ->> 'id')::uuid from jsonb_array_elements(${literal(posts)}))
    and r.id in (select (value ->> 'id')::uuid from jsonb_array_elements(${literal(people)}))
    and r.id <> p.author_id and (k.kind = 'like' or p.kind = 'beat')
    and abs(hashtext(p.id::text || r.id::text || k.kind)) % k.spread = 0
  on conflict do nothing;
  commit;`);

const total = (table, rows) =>
  Number(
    sql(
      `select count(*) from ${table} where id in (select (value ->> 'id')::uuid from jsonb_array_elements(${literal(rows)}));`,
    ),
  );
assert.equal(total("public.profiles", people), people.length);
assert.equal(total("public.listings", listings), listings.length);
assert.equal(total("public.sandbox_posts", posts), posts.length);
console.log(
  `Demo catalog ready: ${people.length} people, ${posts.length} posts, ${listings.length} listings, ${uploaded.length} new audio files.`,
);
