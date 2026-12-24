// Exercises docs/core-catalog.md through PostgREST with separate sessions: profile details,
// listings and their options, who can read and write them, and signed listing previews.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  client,
  latestMail,
  ok,
  redeem,
  requestCode,
  sql,
} from "./sandbox-local.mjs";
import {
  seedArtist,
  seedBeat,
  seedDemo,
  seedProducer,
} from "./seed-sandbox-media.mjs";
import { playgroundIdentities } from "./playground-fixtures.mjs";
import { download } from "./verify-sandbox-media.mjs";

async function signIn(handle) {
  const email = `${handle}@example.com`;
  const sb = client();
  sql(
    `update auth.users set recovery_sent_at = now() - interval '61 seconds' where email = '${email}';`,
  );
  const { token } = await requestCode(sb, email, await latestMail(email));
  const { session } = ok(await redeem(sb, email, token));
  return { sb, token: session.access_token };
}

async function fails(request, message, code) {
  const { error } = await request;
  assert.equal(error?.message, message);
  if (code) assert.equal(error.code, code);
}

const terms = {
  streams: 50000,
  copies: 2500,
  musicVideos: 1,
  radio: false,
  performances: 0,
  stems: false,
  creditRequired: true,
};
const tier = (id, priceCents, rest = {}) => ({
  id,
  name: `${id} lease`,
  priceCents,
  files: ["MP3"],
  terms,
  ...rest,
});
const beat = (rest = {}) => ({
  id: randomUUID(),
  type: "beat",
  title: "Catalog check",
  genre: "Trap",
  moods: ["Dark"],
  tags: ["808s"],
  bpm: 140,
  musicalKey: "F# minor",
  artwork: { color: "#0A84FF", ink: "#FFFFFF", motif: 1 },
  audioPath: `${seedProducer}/paper-kick.wav`,
  coverPath: `${seedProducer}/paper-kick.png`,
  previewStartSec: 2,
  previewLengthSec: 15,
  postId: seedBeat,
  offersEnabled: true,
  bulkDeal: { buy: 2, free: 1 },
  options: [
    tier("basic", 2999),
    tier("exclusive", 79999, { terms: { ...terms, streams: null } }),
  ],
  ...rest,
});

const [producer, artist, bystander] = await Promise.all(
  ["paper_kick", "velvet_meter", "playground_003"].map(signIn),
);
const anon = client();
const save = (who, listing, publish = true) =>
  who.sb.rpc("save_listing_v1", { listing, publish });
const get = (who, id) => who.sb.rpc("get_listing_v1", { listing_id: id });
const setStatus = (who, id, status) =>
  who.sb.rpc("set_listing_status_v1", { listing_id: id, status });

// Drafts belong to their seller. Publishing makes them public.
const input = beat();
const draft = ok(await save(producer, input, false));
assert.equal(draft.status, "draft");
assert.equal(ok(await get(producer, input.id)).id, input.id);
await fails(get(artist, input.id), "not_found", "P0002");
assert.deepEqual(
  ok(await artist.sb.from("listings").select().eq("id", input.id)),
  [],
);
assert.deepEqual(
  ok(
    await artist.sb.from("listing_options").select().eq("listing_id", input.id),
  ),
  [],
);

const published = ok(await save(producer, input));
assert.equal(published.status, "published");
assert.equal(published.seller.handle, "paper_kick");
assert.deepEqual(published.bulkDeal, { buy: 2, free: 1 });
assert.deepEqual(published.artwork, input.artwork);
assert.equal(published.exclusiveAvailable, true);
assert.equal(published.offersEnabled, true);
assert.equal(published.options[1].terms.streams, null);
const again = ok(await save(producer, input));
assert.equal(
  again.createdAt,
  published.createdAt,
  "a repeated save keeps its place",
);

// A disabled tier is visible to the seller only, in the function and in the table.
ok(
  await save(producer, {
    ...input,
    options: [
      tier("basic", 2999),
      tier("exclusive", 79999, { enabled: false }),
    ],
  }),
);
const optionIds = async (who) =>
  ok(await get(who, input.id)).options.map(({ id }) => id);
assert.deepEqual(await optionIds(producer), ["basic", "exclusive"]);
assert.deepEqual(await optionIds(artist), ["basic"]);
assert.equal(ok(await get(artist, input.id)).exclusiveAvailable, false);
assert.equal(ok(await get(artist, input.id)).offersEnabled, false);
assert.equal(
  ok(
    await artist.sb.from("listing_options").select().eq("listing_id", input.id),
  ).length,
  1,
);

// Nobody writes the tables directly, and nobody edits someone else's listing.
for (const { sb } of [producer, artist]) {
  for (const request of [
    sb.from("listings").update({ status: "sold" }).eq("id", input.id),
    sb.from("listings").delete().eq("id", input.id),
    sb
      .from("listing_options")
      .update({ price_cents: 0 })
      .eq("listing_id", input.id),
    sb.from("listing_options").delete().eq("listing_id", input.id),
  ])
    assert.equal((await request).error?.code, "42501");
}
await fails(
  save(
    artist,
    beat({ id: input.id, audioPath: null, coverPath: null, postId: null }),
  ),
  "not_found",
  "P0002",
);
await fails(setStatus(artist, input.id, "archived"), "not_found", "P0002");

// Anonymous callers reach nothing.
assert.equal((await anon.from("listings").select()).error?.code, "42501");
for (const [rpc, args] of [
  ["list_listings_v1", {}],
  ["list_my_listings_v1", {}],
  ["get_listing_v1", { listing_id: input.id }],
  ["get_profile_v1", { profile_id: seedProducer }],
  ["list_profile_posts_v1", { profile_id: seedProducer }],
  ["save_listing_v1", { listing: input, publish: true }],
  ["set_listing_status_v1", { listing_id: input.id, status: "draft" }],
])
  assert.equal((await anon.rpc(rpc, args)).error?.code, "42501", rpc);

// Invalid input names what is wrong and changes nothing.
const bad = async (rest, message, who = producer) => {
  const listing = beat({
    audioPath: null,
    coverPath: null,
    postId: null,
    ...rest,
  });
  await fails(save(who, listing), message, "22023");
  await fails(get(who, listing.id), "not_found");
};
await bad({ title: "  " }, "invalid_listing");
await bad({ bpm: "fast" }, "invalid_listing");
await bad({ type: "car" }, "invalid_listing");
await bad({ artwork: { color: "red", ink: "#FFFFFF" } }, "invalid_listing");
await bad({ options: [] }, "missing_option");
await bad(
  { options: [tier("basic", 2999, { enabled: false })] },
  "missing_option",
);
await bad({ options: [tier("basic", 0)] }, "invalid_price");
await bad({ options: [tier("basic", 49)] }, "invalid_listing");
await bad({ options: [tier("basic", -100)] }, "invalid_listing");
await bad(
  { options: [tier("basic", 2999), tier("basic", 3999)] },
  "invalid_listing",
);
await bad({ options: [tier("standard", 2999)] }, "invalid_option");
await bad(
  { options: [tier("basic", 2999, { terms: { streams: 5 } })] },
  "invalid_listing",
);
await bad(
  { options: [tier("basic", 2999, { files: ["EXE"] })] },
  "invalid_listing",
);
await bad(
  { audioPath: `${seedProducer}/paper-kick.wav` },
  "invalid_media",
  artist,
);
await bad({ audioPath: `${seedProducer}/missing.wav` }, "invalid_media");
await bad({ postId: seedDemo }, "invalid_post", artist);
await bad({ postId: seedBeat }, "invalid_post", artist);

// Other listing types.
const standard = (priceCents) => [
  { id: "standard", name: "Royalty free license", priceCents },
];
const kit = (rest) =>
  beat({
    type: "drum_kit",
    audioPath: null,
    coverPath: null,
    postId: null,
    bpm: null,
    ...rest,
  });
const free = ok(
  await save(producer, kit({ freeDownload: true, options: standard(0) })),
);
assert.equal(free.freeDownload, true);
await fails(
  save(producer, kit({ freeDownload: true, options: standard(1999) })),
  "invalid_price",
);
await fails(save(producer, kit({ options: standard(0) })), "invalid_price");
const service = ok(
  await save(
    artist,
    kit({
      type: "service",
      options: [
        {
          id: "basic",
          name: "Basic",
          priceCents: 4900,
          deliveryDays: 5,
          revisions: 1,
          includes: ["One song"],
        },
      ],
    }),
  ),
);
assert.equal(service.options[0].deliveryDays, 5);

// Paging, filters and profile counts.
const list = async (who, args) =>
  ok(await who.sb.rpc("list_listings_v1", args));
const first = await list(artist, { page_limit: 1 });
const second = await list(artist, { page_limit: 1, cursor: first.nextCursor });
assert.notEqual(first.items[0].id, second.items[0].id);
assert.deepEqual(
  (await list(artist, { seller_id: seedArtist })).items.map(({ id }) => id),
  [service.id],
);
assert.deepEqual(
  (
    await list(artist, { listing_type: "drum_kit", seller_id: seedProducer })
  ).items.map(({ id }) => id),
  [free.id],
);
await fails(artist.sb.rpc("list_listings_v1", { cursor: "nope" }), "not_found");
await fails(artist.sb.rpc("list_listings_v1", { page_limit: 51 }), "not_found");
const card = ok(
  await artist.sb.rpc("get_profile_v1", { profile_id: seedProducer }),
);
assert.deepEqual(card.counts, {
  posts: 2,
  listings: 2,
  plays: 0,
  followers: 0,
  following: 0,
});
assert.equal(
  ok(await artist.sb.rpc("list_profile_posts_v1", { profile_id: seedProducer }))
    .items.length,
  2,
);

// Profile details: own row only, with checked links.
const profiles = (who) => who.sb.from("profiles");
const details = {
  bio: "Beats.",
  location: "Cluj",
  links: { soundcloud: "https://soundcloud.com/paper-kick" },
};
ok(await profiles(producer).update(details).eq("id", seedProducer));
assert.deepEqual(
  ok(await profiles(artist).update(details).eq("id", seedProducer).select()),
  [],
);
const shown = ok(
  await artist.sb.rpc("get_profile_v1", { profile_id: seedProducer }),
);
assert.deepEqual(
  { bio: shown.bio, location: shown.location, links: shown.links },
  details,
);
for (const links of [
  { soundcloud: "https://evil.example/soundcloud.com/" },
  { soundcloud: "javascript:alert(1)" },
  { myspace: "https://myspace.com/x" },
  ["x"],
])
  assert.equal(
    (await profiles(producer).update({ links }).eq("id", seedProducer)).error
      ?.code,
    "23514",
  );
assert.equal(
  (
    await profiles(producer)
      .update({ bio: "x".repeat(161) })
      .eq("id", seedProducer)
  ).error?.code,
  "23514",
);
ok(
  await profiles(producer)
    .update({ bio: "", location: "", links: {} })
    .eq("id", seedProducer),
);

// A listing's media ticket works for the session it was issued to, for that listing only.
const listing = ok(await get(artist, input.id));
assert.equal(listing.preview.contentType, "audio/wav");
for (const media of [listing.preview, listing.cover]) {
  const response = await download(media.url, artist.token);
  assert.equal(response.status, 200);
  assert.equal((await response.arrayBuffer()).byteLength, media.bytes);
  assert.ok(!(await download(media.url, bystander.token)).ok);
  assert.ok(
    !(await download(media.url.replace(input.id, seedBeat), artist.token)).ok,
  );
  assert.ok(
    !(await download(media.url.replace(input.id, free.id), artist.token)).ok,
  );
}

// Posts promote a published listing.
const post = async (id = seedDemo) =>
  ok(await artist.sb.rpc("get_post_v1", { post_id: id }));
assert.equal((await post()).productId, null);
ok(
  await artist.sb
    .from("demos")
    .update({ listing_id: input.id })
    .eq("id", seedDemo),
);
assert.equal((await post()).productId, input.id);
ok(await setStatus(producer, input.id, "archived"));
assert.equal((await post()).productId, null);
await fails(get(artist, input.id), "not_found");
assert.ok(
  !(await download(listing.preview.url, artist.token)).ok,
  "archiving voids tickets",
);
await fails(
  artist.sb.from("demos").update({ listing_id: input.id }).eq("id", seedDemo),
  "invalid_listing",
);
ok(await setStatus(producer, input.id, "published"));

// Blocks work both ways and cover the Shop.
const block = (enabled) =>
  artist.sb.rpc("set_block_v1", { target_id: seedProducer, enabled });
ok(await block(true));
await fails(get(artist, input.id), "not_found");
await fails(
  artist.sb.rpc("get_profile_v1", { profile_id: seedProducer }),
  "not_found",
);
assert.deepEqual((await list(artist, { seller_id: seedProducer })).items, []);
await fails(get(producer, service.id), "not_found");
assert.ok(!(await download(listing.preview.url, artist.token)).ok);
ok(await block(false));

// A takedown hides the listing from its seller too and cannot be undone by republishing.
sql(
  `update public.listings set removed_at = now(), media_revision = media_revision + 1 where id = '${free.id}';`,
);
for (const who of [producer, artist])
  await fails(get(who, free.id), "not_found");
await fails(setStatus(producer, free.id, "published"), "not_found");
await fails(
  save(
    producer,
    kit({ id: free.id, freeDownload: true, options: standard(0) }),
  ),
  "not_found",
);

// Sold listings stay visible, leave the catalog and are frozen for the seller.
await fails(setStatus(producer, input.id, "sold"), "invalid_listing");
sql(`update public.listings set status = 'sold' where id = '${input.id}';`);
assert.equal(ok(await get(artist, input.id)).status, "sold");
assert.deepEqual((await list(artist, { seller_id: seedProducer })).items, []);
await fails(save(producer, input), "listing_sold");
await fails(setStatus(producer, input.id, "published"), "listing_sold");
assert.ok(
  ok(await producer.sb.rpc("list_my_listings_v1")).items.some(
    ({ id }) => id === input.id,
  ),
);

// Losing access closes every read and write at once, with the old token too.
const invite = playgroundIdentities(6).find(
  ({ handle }) => handle === "playground_003",
).id;
sql(
  `update public.beta_invites set status = 'suspended' where id = '${invite}';`,
);
await fails(get(bystander, input.id), "revoked", "42501");
await fails(
  save(bystander, kit({ options: standard(500) })),
  "revoked",
  "42501",
);
assert.deepEqual(ok(await bystander.sb.from("listings").select()), []);
sql(`update public.beta_invites set status = 'pending' where id = '${invite}';
  delete from public.listings;`);
assert.equal(sql("select count(*) from public.listing_options;").trim(), "0");
await Promise.all(
  [producer, artist, bystander].map(({ sb }) => sb.auth.signOut()),
);

console.log(
  "Core catalog passed: profile details, listing shape, options, drafts, RLS, validation, paging, tickets, blocks, takedown and sold state.",
);
