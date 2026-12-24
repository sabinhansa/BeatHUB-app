// Exercises docs/feed.md through PostgREST with separate sessions: follows, comments, shares,
// listening events, the Drops order, Following, search and discovery, and who can reach each table.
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

async function signIn(handle) {
  const email = `${handle}@example.com`;
  const sb = client();
  sql(
    `update auth.users set recovery_sent_at = now() - interval '61 seconds' where email = '${email}';`,
  );
  const { token } = await requestCode(sb, email, await latestMail(email));
  const { session } = ok(await redeem(sb, email, token));
  return { sb, id: session.user.id };
}
async function fails(request, message, code) {
  const { error } = await request;
  assert.equal(error?.message, message);
  if (code) assert.equal(error.code, code);
}
const ids = ({ items }) => items.map(({ id }) => id);
const count = (table, where = "true") =>
  Number(sql(`select count(*) from private.${table} where ${where};`));

const [producer, artist, listener, maker] = await Promise.all(
  ["paper_kick", "velvet_meter", "playground_003", "playground_004"].map(
    signIn,
  ),
);
const anon = client();
const call = (who, fn, args) => who.sb.rpc(fn, args);

// Follows -----------------------------------------------------------------------------------
const follow = (who, profile_id) =>
  call(who, "follow_profile_v1", { profile_id });
const unfollow = (who, profile_id) =>
  call(who, "unfollow_profile_v1", { profile_id });
const person = (who, profile_id) => call(who, "get_person_v1", { profile_id });

const followed = ok(await follow(listener, producer.id));
assert.equal(followed.handle, "paper_kick");
assert.equal(followed.counts.followers, 1);
assert.deepEqual(followed.viewer, { following: true, followedBy: false });
assert.equal(ok(await follow(listener, producer.id)).counts.followers, 1);
assert.deepEqual(ok(await person(producer, listener.id)).viewer, {
  following: false,
  followedBy: true,
});
assert.equal(
  ok(await call(artist, "get_profile_v1", { profile_id: producer.id })).counts
    .followers,
  1,
);
ok(await follow(artist, producer.id));
const firstFollower = ok(
  await call(maker, "list_followers_v1", {
    profile_id: producer.id,
    page_limit: 1,
  }),
);
assert.deepEqual(ids(firstFollower), [artist.id]);
const secondFollower = ok(
  await call(maker, "list_followers_v1", {
    profile_id: producer.id,
    page_limit: 1,
    cursor: firstFollower.nextCursor,
  }),
);
assert.deepEqual(ids(secondFollower), [listener.id]);
assert.equal(secondFollower.nextCursor, null);
assert.deepEqual(
  ids(
    ok(
      await call(maker, "list_followed_people_v1", { profile_id: listener.id }),
    ),
  ),
  [producer.id],
);
assert.deepEqual(ok(await call(listener, "list_followed_ids_v1")), [
  producer.id,
]);
await fails(follow(listener, listener.id), "not_found", "P0002");
await fails(follow(listener, randomUUID()), "not_found", "P0002");
await fails(
  call(maker, "list_followers_v1", {
    profile_id: producer.id,
    cursor: "followed-v1|x",
  }),
  "not_found",
  "P0002",
);

// A block ends the follow both ways, hides each from the other and stops a new follow.
ok(await follow(producer, listener.id));
const block = (who, target_id, enabled) =>
  call(who, "set_block_v1", { target_id, enabled });
ok(await block(producer, listener.id, true));
assert.equal(
  count("follows", `'${listener.id}' in (follower_id, followee_id)`),
  0,
);
await fails(follow(listener, producer.id), "not_found", "P0002");
await fails(person(listener, producer.id), "not_found", "P0002");
ok(await block(producer, listener.id, false));
assert.deepEqual(ok(await call(listener, "list_followed_ids_v1")), []);
// Following and blocking at the same moment never leaves a follow behind.
for (let round = 0; round < 5; round++) {
  await Promise.all([
    follow(listener, producer.id),
    block(producer, listener.id, true),
  ]);
  assert.equal(count("follows", `follower_id = '${listener.id}'`), 0);
  ok(await block(producer, listener.id, false));
}

// Comments ----------------------------------------------------------------------------------
const add = (who, body, rest = {}) =>
  call(who, "add_comment_v1", {
    comment_id: randomUUID(),
    post_id: seedBeat,
    body,
    ...rest,
  });
const comments = (who, options = {}) =>
  call(who, "list_comments_v1", { post_id: seedBeat, ...options });
const post = async (who, post_id = seedBeat) =>
  ok(await call(who, "get_post_v1", { post_id }));

const first = ok(await add(listener, "  That kick  "));
assert.equal(first.text, "That kick");
assert.equal(first.author.handle, "playground_003");
assert.deepEqual(first.viewer, { liked: false, canDelete: true });
const retried = { comment_id: first.id };
assert.equal(ok(await add(listener, "That kick", retried)).id, first.id);
await fails(add(artist, "mine now", retried), "invalid_comment", "22023");
const reply = ok(await add(producer, "Thank you", { parent_id: first.id }));
// An answer to an answer joins the same thread.
const deeper = ok(await add(artist, "Same", { parent_id: reply.id }));
assert.equal(deeper.parentId, first.id);
const second = ok(await add(artist, "Second"));
assert.equal((await post(maker)).counts.comments, 4);
const page = ok(await comments(maker, { page_limit: 1 }));
assert.deepEqual(ids(page), [second.id]);
const older = ok(
  await comments(maker, { page_limit: 1, cursor: page.nextCursor }),
);
assert.deepEqual(ids(older), [first.id]);
assert.deepEqual(
  older.items[0].replies.map(({ id }) => id),
  [reply.id, deeper.id],
);
assert.equal(older.nextCursor, null);
for (const body of ["", "   ", "x".repeat(341), null])
  await fails(add(listener, body), "invalid_comment", "22023");
await fails(
  add(listener, "wrong post", { post_id: seedDemo, parent_id: first.id }),
  "invalid_comment",
  "22023",
);
await fails(
  add(listener, "nowhere", { post_id: randomUUID() }),
  "not_found",
  "P0002",
);

const likeComment = (who, comment_id, liked) =>
  call(who, "set_comment_like_v1", { comment_id, liked });
ok(await likeComment(artist, first.id, true));
const liked = ok(await likeComment(artist, first.id, true));
assert.equal(liked.likes, 1);
assert.equal(liked.viewer.liked, true);
assert.equal(ok(await likeComment(artist, first.id, false)).likes, 0);

// Blocked people do not see each other's comments, or answers under them.
ok(await block(artist, listener.id, true));
assert.deepEqual(ids(ok(await comments(artist))), [second.id]);
assert.equal((await post(artist)).counts.comments, 1);
await fails(likeComment(artist, first.id, true), "not_found", "P0002");
ok(await block(artist, listener.id, false));

// Only the author and the post's creator can delete.
await fails(
  call(artist, "delete_comment_v1", { comment_id: first.id }),
  "not_found",
  "P0002",
);
ok(await call(artist, "delete_comment_v1", { comment_id: second.id }));
// Moderation hides a comment with its answers and can bring it back.
const safety = (removed) =>
  sql(`select private.safety_remove_comment_v1('${first.id}', ${removed});`);
assert.equal(safety(true).trim(), "t");
assert.equal((await post(maker)).counts.comments, 0);
safety(false);
assert.equal((await post(maker)).counts.comments, 3);
assert.deepEqual(
  JSON.parse(
    sql(`select private.safety_target_comment_v1('${first.id}', false);`),
  ),
  { authorId: listener.id, text: "That kick" },
);
ok(await call(producer, "delete_comment_v1", { comment_id: first.id }));
assert.equal((await post(maker)).counts.comments, 0);

// Shares ------------------------------------------------------------------------------------
const share = (who, channel) =>
  call(who, "record_share_v1", { post_id: seedBeat, channel });
ok(await share(listener, "chat"));
assert.deepEqual(ok(await share(listener, "chat")), { shares: 1 });
assert.deepEqual(ok(await share(listener, "system")), { shares: 2 });
assert.equal((await post(maker)).counts.shares, 2);
await fails(share(listener, "fax"), "invalid_share", "22023");

// Listening ---------------------------------------------------------------------------------
const play = (postId, playedMs, rest = {}) => ({
  id: randomUUID(),
  postId,
  kind: "play",
  source: "drops",
  playedMs,
  durationMs: 10_000,
  ...rest,
});
const record = (who, events) => call(who, "record_feed_events_v1", { events });
const heard = play(seedBeat, 9_000);
assert.equal(ok(await record(listener, [heard, play(seedBeat, 8_000)])), 2);
assert.equal(ok(await record(listener, [heard])), 0, "a retry is stored once");
assert.equal(
  ok(
    await record(listener, [
      play(seedBeat, 1_000),
      play(randomUUID(), 9_000),
      play(seedBeat, -1),
      play(seedBeat, 5, { source: "billboard" }),
      "noise",
      null,
      {
        id: randomUUID(),
        postId: seedBeat,
        kind: "license_open",
        source: "drops",
      },
    ]),
  ),
  2,
  "bad events are dropped without losing the rest",
);
ok(await record(producer, [play(seedBeat, 9_000)])); // own listening
ok(await record(artist, [play(seedBeat, 2_000)])); // a skip
const plays = (await post(maker)).counts.plays;
assert.equal(
  plays,
  1,
  "one person counts once a day, skips and the author never",
);
assert.equal(ok(await person(maker, producer.id)).counts.plays, 1);
await fails(record(listener, {}), "invalid_events", "22023");
await fails(
  record(
    listener,
    Array.from({ length: 51 }, () => play(seedBeat, 1)),
  ),
  "invalid_events",
  "22023",
);

// Drops -------------------------------------------------------------------------------------
// A small made-up catalog: `maker` floods the feed, `artist` and `producer` post a little.
const made = [];
const insertPosts = (rows) =>
  sql(`set session_replication_role = replica;
    insert into public.sandbox_posts (id, kind, author_id, title, audio_path, bpm, musical_key, genre, mood, tags, created_at)
    values ${rows
      .map(({ id, author, title, bpm = 140, genre = "Trap", hours = 100 }) => {
        made.push(id);
        return `('${id}', 'beat', '${author}', '${title}', '${seedProducer}/paper-kick.wav', ${bpm}, 'F# minor', '${genre}', 'Dark', '{808s}', now() - interval '${hours} hours')`;
      })
      .join(", ")};`);
const at = (author, title, rest = {}) => ({
  id: randomUUID(),
  author,
  title,
  ...rest,
});
const flood = Array.from({ length: 12 }, (_, i) =>
  at(maker.id, `Flood ${i}`, { hours: 80 + i }),
);
const drill = at(artist.id, "Cold Ștrada", {
  genre: "Drill",
  bpm: 144,
  hours: 90,
});
const house = at(artist.id, "Warm Lo-Fi Room", {
  genre: "House",
  bpm: 122,
  hours: 88,
});
const newcomer = at(producer.id, "Newcomer", {
  genre: "Ambient",
  bpm: 70,
  hours: 70,
});
insertPosts([...flood, drill, house, newcomer]);

const drops = (who, options) => call(who, "list_drops_v1", options);
async function allDrops(who, page_limit = 4) {
  const items = [];
  let cursor = null;
  do {
    const next = ok(await drops(who, { cursor, page_limit }));
    items.push(...next.items);
    cursor = next.nextCursor;
  } while (cursor);
  return items;
}
const everything = await allDrops(listener);
assert.equal(new Set(ids({ items: everything })).size, everything.length);
assert.equal(
  everything.length,
  Number(
    sql("select count(*) from public.sandbox_posts where removed_at is null;"),
  ),
);
// Nobody gets three in a row while somebody else still has something to show.
const lastOther = everything.findLastIndex(
  ({ author }) => author.id !== maker.id,
);
for (let i = 2; i < lastOther; i++)
  assert.ok(
    new Set(everything.slice(i - 2, i + 1).map(({ author }) => author.id))
      .size > 1,
    `three posts in a row at ${i}`,
  );
const place = (items, { id }) => items.findIndex((item) => item.id === id);
// The unheard new post is guaranteed an early try.
assert.ok(place(everything, newcomer) <= 4);
// A post heard this week drops behind the same kind of post not heard yet.
ok(await record(listener, [play(drill.id, 10_000)]));
let ranked = await allDrops(listener);
assert.ok(place(ranked, drill) > place(ranked, house));
// Taste: somebody who likes House at 122 sees the House beat before the Drill one.
const taste = at(maker.id, "House taste", {
  genre: "House",
  bpm: 124,
  hours: 95,
});
insertPosts([taste]);
ok(await call(producer, "like_post_v1", { post_id: taste.id }));
ranked = await allDrops(producer);
assert.ok(place(ranked, house) < place(ranked, drill));
// Paging keeps its order while new signals arrive, and a cursor only works for its owner.
const opening = ok(await drops(producer, { page_limit: 3 }));
const planned = sql(
  `select post_ids[4:6] from private.feed_sessions where profile_id = '${producer.id}' order by created_at desc limit 1;`,
).trim();
ok(await call(artist, "like_post_v1", { post_id: flood[11].id }));
const after = ok(
  await drops(producer, { page_limit: 3, cursor: opening.nextCursor }),
);
assert.equal(`{${ids(after).join(",")}}`, planned);
assert.deepEqual(ok(await drops(artist, { cursor: opening.nextCursor })), {
  items: [],
  nextCursor: null,
});
for (const options of [
  { cursor: "nope" },
  { page_limit: 0 },
  { page_limit: 51 },
])
  await fails(drops(producer, options), "not_found", "P0002");
for (let i = 0; i < 7; i++) ok(await drops(producer, { page_limit: 1 }));
assert.equal(count("feed_sessions", `profile_id = '${producer.id}'`), 5);

// Following ---------------------------------------------------------------------------------
ok(await follow(listener, artist.id));
const following = (options) => call(listener, "list_following_v1", options);
const newest = ok(await following({ page_limit: 1 }));
assert.deepEqual(ids(newest), [house.id]);
const rest = ok(await following({ cursor: newest.nextCursor }));
assert.deepEqual(new Set(ids(rest)), new Set([drill.id, seedDemo]));
assert.equal(rest.nextCursor, null);
ok(await unfollow(listener, artist.id));
assert.deepEqual(ok(await following()), { items: [], nextCursor: null });

// Search ------------------------------------------------------------------------------------
const search = async (query, rest = {}) =>
  ids(ok(await call(listener, "search_posts_v1", { query, ...rest })));
assert.deepEqual(await search("strada"), [drill.id], "accents do not matter");
assert.deepEqual(await search("COLD drill"), [drill.id]);
assert.deepEqual(await search("lofi room"), [house.id]);
assert.deepEqual(
  await search("newcomr"),
  [newcomer.id],
  "a typo still finds it",
);
assert.equal(
  (await search("122 bpm"))[0],
  house.id,
  "the exact tempo comes first",
);
assert.ok(!(await search("122bpm")).includes(drill.id));
assert.ok((await search("f# minor #808s")).includes(drill.id));
assert.deepEqual(await search("velvet_meter ambient"), []);
assert.deepEqual(await search("   "), []);
assert.deepEqual(await search("%_"), []);
assert.deepEqual(await search("strada", { post_kind: "demo" }), []);
const floodPage = ok(
  await call(listener, "search_posts_v1", { query: "flood", page_limit: 8 }),
);
const floodRest = ok(
  await call(listener, "search_posts_v1", {
    query: "flood",
    page_limit: 8,
    cursor: floodPage.nextCursor,
  }),
);
assert.equal(new Set([...ids(floodPage), ...ids(floodRest)]).size, 12);
assert.equal(floodRest.nextCursor, null);
await fails(
  call(listener, "search_posts_v1", { query: "a", cursor: "search-v1|-1" }),
  "not_found",
  "P0002",
);
const people = async (query) =>
  ok(await call(listener, "search_people_v1", { query })).map(({ id }) => id);
assert.deepEqual(await people("@velvet"), [artist.id]);
ok(await block(artist, listener.id, true));
assert.deepEqual(await people("velvet"), []);
assert.deepEqual(await search("strada"), []);
assert.ok(!ids({ items: await allDrops(listener, 50) }).includes(drill.id));
ok(await block(artist, listener.id, false));

const discover = ok(await call(listener, "discover_v1"));
assert.ok(discover.trending.length > 0 && discover.trending.length <= 10);
for (const { author } of discover.trending)
  assert.ok(
    discover.trending.filter((p) => p.author.id === author.id).length <= 2,
  );
assert.ok(discover.people.some(({ id }) => id === artist.id));
assert.ok(!discover.people.some(({ id }) => id === listener.id));
assert.deepEqual(discover.genres[0].name, "Trap");

// Access ------------------------------------------------------------------------------------
const tables = [
  "follows",
  "post_comments",
  "comment_likes",
  "post_shares",
  "feed_events",
  "feed_sessions",
];
for (const table of tables) {
  assert.equal(
    sql(
      `select relrowsecurity from pg_class where oid = 'private.${table}'::regclass;`,
    ).trim(),
    "t",
  );
  for (const role of ["anon", "authenticated", "service_role"])
    for (const action of ["select", "insert", "update", "delete"])
      assert.equal(
        sql(
          `select has_table_privilege('${role}', 'private.${table}', '${action}');`,
        ).trim(),
        "f",
        `${role} can ${action} ${table}`,
      );
  assert.ok((await listener.sb.schema("private").from(table).select()).error);
}
const requests = {
  follow_profile_v1: { profile_id: seedArtist },
  unfollow_profile_v1: { profile_id: seedArtist },
  get_person_v1: { profile_id: seedArtist },
  list_followers_v1: { profile_id: seedArtist },
  list_followed_people_v1: { profile_id: seedArtist },
  list_followed_ids_v1: {},
  list_comments_v1: { post_id: seedBeat },
  add_comment_v1: { comment_id: randomUUID(), post_id: seedBeat, body: "hi" },
  delete_comment_v1: { comment_id: first.id },
  set_comment_like_v1: { comment_id: first.id, liked: true },
  record_share_v1: { post_id: seedBeat, channel: "chat" },
  record_feed_events_v1: { events: [] },
  list_drops_v1: {},
  list_following_v1: {},
  search_posts_v1: { query: "a" },
  search_people_v1: { query: "a" },
  discover_v1: {},
};
for (const [fn, args] of Object.entries(requests))
  assert.equal(
    (await anon.rpc(fn, args)).error?.code,
    "42501",
    `signed out: ${fn}`,
  );
// A suspended account loses everything at once.
const invite = `email = 'playground_004@example.com'`;
sql(`update public.beta_invites set status = 'suspended' where ${invite};`);
for (const [fn, args] of Object.entries(requests))
  await fails(call(maker, fn, args), "revoked", "42501");
sql(`update public.beta_invites set status = 'pending' where ${invite};`);

// The 21st comment in a minute waits.
for (let i = 0; i < 20; i++) ok(await add(artist, `Quick ${i}`));
await fails(add(artist, "One more"), "slow_down", "54000");

// Leave the seed as it was.
sql(`delete from public.sandbox_posts where id in (${made.map((id) => `'${id}'`).join(", ")});
  ${tables.map((table) => `truncate private.${table} cascade;`).join("\n")}`);
console.log(
  "Feed passed: follows, comments, signals, Drops, Following, search, access.",
);
