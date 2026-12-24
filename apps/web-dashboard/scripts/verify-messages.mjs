// Exercises docs/messages.md through Auth, PostgREST and Realtime with separate accounts:
// conversations, offers, notifications, blocks, who can read what, and the push queue.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { client, ok, redeem, requestCode, sql } from "./sandbox-local.mjs";

const suffix = randomBytes(4).toString("hex");

async function signUp(name) {
  const sb = client();
  const email = `${name}.${suffix}@example.com`;
  const { token } = await requestCode(sb, email);
  const { session } = ok(await redeem(sb, email, token));
  ok(
    await sb.from("profiles").insert({
      handle: `${name}_${suffix}`,
      display_name: `${name} ${suffix}`,
      role: "producer",
    }),
  );
  const call = async (fn, args) => ok(await sb.rpc(fn, args));
  const refused = async (fn, args, message, code) => {
    const { error } = await sb.rpc(fn, args);
    assert.equal(error?.message, message, `${fn} as ${name}`);
    if (code) assert.equal(error.code, code);
  };
  return { sb, email, id: session.user.id, session, call, refused };
}

const mode = sql("select signup_mode from private.account_settings;").trim();
sql("update private.account_settings set signup_mode = 'open';");
const [ana, ben, cleo] = await Promise.all(["ana", "ben", "cleo"].map(signUp));
const value = (query) => sql(query).trim();
const say = (from, conversation, body, attachment, id = randomUUID()) =>
  from.call("send_message_v1", {
    conversation_id: conversation,
    client_id: id,
    body,
    attachment,
  });
const listen = async (person, topic, events, wanted = "SUBSCRIBED") => {
  await person.sb.realtime.setAuth(person.session.access_token);
  const channel = person.sb.channel(topic, { config: { private: true } });
  channel.on("broadcast", { event: "*" }, ({ event, payload }) =>
    events.push({ event, payload }),
  );
  const status = await new Promise((resolve) =>
    channel.subscribe((state) => state !== "CLOSED" && resolve(state)),
  );
  assert.equal(status, wanted, topic);
  return channel;
};
const until = async (check, what) => {
  for (let i = 0; i < 40; i++) {
    if (await check()) return;
    await setTimeout(100);
  }
  assert.fail(`Timed out waiting for ${what}`);
};

// Tables are out of reach of every client role, and internal functions cannot be called.
for (const role of ["anon", "authenticated", "service_role"])
  assert.equal(
    value(`select count(*) from pg_tables t where schemaname = 'private'
      and tablename in ('conversations', 'conversation_members', 'messages', 'offers', 'notifications', 'notification_actors',
        'notification_preferences', 'push_tokens', 'push_outbox', 'push_receipts')
      and (not rowsecurity or has_table_privilege('${role}', format('private.%I', tablename), 'select, insert, update, delete, truncate'));`),
    "0",
  );
for (const role of ["anon", "authenticated", "service_role"])
  assert.equal(
    value(`select count(*) from pg_proc where pronamespace = 'private'::regnamespace
      and proname in ('notify_v1', 'unnotify_v1', 'accepted_offer_v1', 'mark_offer_used_v1', 'safety_target_message_v1',
        'safety_remove_message_v1', 'hint_v1', 'queue_push_v1') and has_function_privilege('${role}', oid, 'execute');`),
    "0",
  );
assert.ok((await client().rpc("list_conversations_v1")).error);
assert.ok((await client().rpc("inbox_counts_v1")).error);
for (const fn of ["claim_push_v1", "claim_push_receipts_v1"])
  assert.equal((await ana.sb.rpc(fn)).error?.code, "42501");

// One conversation per pair, whoever opens it and however often.
const opened = await Promise.all(
  [ana, ben, ana, ben].map((who) =>
    who.call("open_conversation_v1", {
      profile_id: who === ana ? ben.id : ana.id,
    }),
  ),
);
const chat = opened[0].id;
assert.deepEqual(new Set(opened.map(({ id }) => id)), new Set([chat]));
assert.equal(opened[0].peer.id, ben.id);
assert.deepEqual(
  (await ben.call("list_conversations_v1")).items,
  [],
  "an empty chat stays out of the inbox",
);
for (const target of [ana.id, randomUUID()])
  await ana.refused(
    "open_conversation_v1",
    { profile_id: target },
    "not_found",
  );

// Live events reach the two people and nobody else.
const [benHears, typed, stolen] = [[], [], []];
await listen(ben, `inbox:${ben.id}`, benHears);
await listen(ben, `conversation:${chat}`, typed);
const anaTyping = await listen(ana, `conversation:${chat}`, []);
await listen(cleo, `inbox:${cleo.id}`, stolen);
await listen(cleo, `inbox:${ben.id}`, stolen, "CHANNEL_ERROR");
await listen(cleo, `conversation:${chat}`, stolen, "CHANNEL_ERROR");
await anaTyping.send({ type: "broadcast", event: "typing", payload: {} });
await until(() => typed.length, "the typing event");

// Sending: ordered, repeat-safe and trimmed.
const id = randomUUID();
const [first, again] = await Promise.all([
  say(ana, chat, "  hello ben \n", undefined, id),
  say(ana, chat, "  hello ben \n", undefined, id),
]);
assert.deepEqual(first, again);
assert.equal(first.text, "hello ben");
assert.equal(first.clientId, id);
await until(
  () => benHears.some(({ event }) => event === "message"),
  "the message event",
);
const { id: _eventId, ...hint } = benHears.find(
  ({ event }) => event === "message",
).payload;
assert.deepEqual(
  hint,
  { conversationId: chat, seq: 1 },
  "no message text in the event",
);
await Promise.all(
  Array.from({ length: 6 }, (_, i) =>
    say(i % 2 ? ana : ben, chat, `burst ${i}`),
  ),
);
const history = await ben.call("list_messages_v1", { conversation_id: chat });
assert.deepEqual(
  history.items.map(({ seq }) => seq),
  [1, 2, 3, 4, 5, 6, 7],
);
assert.equal(
  history.items.find(({ senderId }) => senderId === ana.id).clientId,
  null,
);
const older = await ben.call("list_messages_v1", {
  conversation_id: chat,
  before_seq: 5,
  page_limit: 2,
});
assert.deepEqual(
  [older.items.map(({ seq }) => seq), older.more],
  [[3, 4], true],
);
const newer = await ben.call("list_messages_v1", {
  conversation_id: chat,
  after_seq: 5,
});
assert.deepEqual(
  [newer.items.map(({ seq }) => seq), newer.more],
  [[6, 7], false],
);
const send = (body, attachment) => ({
  conversation_id: chat,
  client_id: randomUUID(),
  body,
  attachment,
});
await ana.refused("send_message_v1", send("   "), "invalid_message");
await ana.refused(
  "send_message_v1",
  send("x".repeat(1001)),
  "message_too_long",
);
await ana.refused(
  "send_message_v1",
  send("hi", { kind: "beat", id: "nope" }),
  "invalid_attachment",
);
await ana.refused(
  "send_message_v1",
  send("hi", { kind: "wat" }),
  "invalid_attachment",
);

// An outsider gets the same answer as for a chat that does not exist.
for (const [fn, args] of [
  ["get_conversation_v1", {}],
  ["list_messages_v1", {}],
  ["send_message_v1", { client_id: randomUUID(), body: "hi" }],
  ["mark_conversation_v1", { up_to: 1 }],
  ["set_conversation_muted_v1", { muted: true }],
  ["clear_conversation_v1", {}],
])
  for (const target of [chat, randomUUID()])
    await cleo.refused(
      fn,
      { conversation_id: target, ...args },
      "not_found",
      "P0002",
    );
assert.deepEqual((await cleo.call("list_conversations_v1")).items, []);

// Unread, delivered and read.
const row = async (who) =>
  (await who.call("list_conversations_v1")).items.find(
    (item) => item.id === chat,
  );
const lastBySender = history.items.at(-1).senderId;
const [writer, reader] = lastBySender === ana.id ? [ana, ben] : [ben, ana];
await say(writer, chat, "read me");
assert.ok((await row(reader)).unread >= 1);
assert.equal(
  (await reader.call("inbox_counts_v1")).messages,
  (await row(reader)).unread,
);
await reader.call("mark_conversation_v1", {
  conversation_id: chat,
  up_to: 8,
  opened: false,
});
let seen = await row(writer);
assert.deepEqual([seen.peerDeliveredSeq, seen.peerReadSeq < 8], [8, true]);
await reader.call("mark_conversation_v1", {
  conversation_id: chat,
  up_to: 999,
});
seen = await row(writer);
assert.equal(seen.peerReadSeq, 8, "never past the newest message");
assert.equal((await row(reader)).unread, 0);
await reader.call("mark_conversation_v1", { conversation_id: chat, up_to: 2 });
assert.equal((await row(writer)).peerReadSeq, 8, "never backwards");

// Offers. The server reads the owner, the title and the list price from the catalog.
const terms = {
  streams: 1,
  copies: 1,
  musicVideos: 1,
  radio: false,
  performances: 1,
  stems: false,
  creditRequired: true,
};
const publish = (type, options, extra = {}) =>
  ana.call("save_listing_v1", {
    publish: true,
    listing: {
      id: randomUUID(),
      type,
      title: `${type} ${suffix}`,
      genre: "Trap",
      artwork: { color: "#112233", ink: "#ffffff", motif: 1 },
      options,
      ...extra,
    },
  });
const beat = await publish(
  "beat",
  [
    {
      id: "basic",
      name: "Basic lease",
      priceCents: 2999,
      enabled: true,
      files: ["MP3"],
      terms,
    },
    {
      id: "exclusive",
      name: "Exclusive rights",
      priceCents: 50000,
      enabled: true,
      files: ["WAV"],
      terms,
    },
  ],
  { offersEnabled: true },
);
const closed = await publish("beat", [
  {
    id: "basic",
    name: "Basic lease",
    priceCents: 2999,
    enabled: true,
    files: ["MP3"],
    terms,
  },
]);
const service = await publish("service", [
  {
    id: "standard",
    name: "Standard",
    priceCents: 9000,
    enabled: true,
    deliveryDays: 5,
    revisions: 2,
  },
]);
const offer = (listing, optionKey, priceCents) => ({
  kind: "offer",
  listingId: listing.id,
  optionKey,
  priceCents,
});

const made = await say(ben, chat, "deal?", {
  ...offer(beat, "exclusive", 40000),
  title: "forged",
  listCents: 1,
});
assert.deepEqual(
  [
    made.attachment.title,
    made.attachment.listCents,
    made.attachment.priceCents,
    made.attachment.state,
    made.attachment.buyerId,
    made.attachment.sellerId,
  ],
  [`beat ${suffix}`, 50000, 40000, "pending", ben.id, ana.id],
);
await ben.refused(
  "send_message_v1",
  send("x", offer(closed, "basic", 2000)),
  "invalid_offer",
);
await ben.refused(
  "send_message_v1",
  send("x", offer(beat, "premium", 2000)),
  "invalid_offer",
);
for (const cents of [49, -5, 1.5, 99999999, "1e4", null])
  await ben.refused(
    "send_message_v1",
    send("x", offer(beat, "basic", cents)),
    "invalid_offer",
  );
const other = await cleo.call("open_conversation_v1", { profile_id: ben.id });
await cleo.refused(
  "send_message_v1",
  { ...send("x", offer(beat, "basic", 2000)), conversation_id: other.id },
  "invalid_offer",
);

const deal = made.attachment.offerId;
const answer = (who, answerText, offerId = deal) =>
  who.call("respond_to_offer_v1", { offer_id: offerId, answer: answerText });
await ben.refused(
  "respond_to_offer_v1",
  { offer_id: deal, answer: "accepted" },
  "invalid_answer",
);
await ana.refused(
  "respond_to_offer_v1",
  { offer_id: deal, answer: "withdrawn" },
  "invalid_answer",
);
await cleo.refused(
  "respond_to_offer_v1",
  { offer_id: deal, answer: "accepted" },
  "not_found",
);
const agreed = (buyer = ben.id) =>
  value(
    `select option_key || ':' || price_cents from private.accepted_offer_v1('${deal}', '${buyer}');`,
  );
assert.equal(agreed(), "", "a pending offer is no price");
assert.equal((await answer(ana, "accepted")).attachment.state, "accepted");
assert.equal(
  (await answer(ana, "accepted")).attachment.state,
  "accepted",
  "a repeat is harmless",
);
await ana.refused(
  "respond_to_offer_v1",
  { offer_id: deal, answer: "declined" },
  "offer_closed",
);
assert.equal(agreed(), "exclusive:40000");
assert.equal(agreed(ana.id), "", "only for its buyer");
sql(
  `update private.offers set expires_at = now() - interval '1 second' where id = '${deal}';`,
);
assert.equal(agreed(), "", "not after it ran out");
const stateOf = async (seq) =>
  (
    await ben.call("list_messages_v1", {
      conversation_id: chat,
      after_seq: seq - 1,
      page_limit: 1,
    })
  ).items[0].attachment.state;
assert.equal(await stateOf(made.seq), "expired");
const [order, orderTwo] = [randomUUID(), randomUUID()];
const use = (orderId) =>
  value(`select private.mark_offer_used_v1('${deal}', '${orderId}');`);
assert.deepEqual([use(order), use(order), use(orderTwo)], ["t", "t", "f"]);
assert.equal(await stateOf(made.seq), "paid");

const withdrawn = await say(ana, chat, undefined, offer(closed, "basic", 1500));
assert.equal(
  (await answer(ana, "withdrawn", withdrawn.attachment.offerId)).attachment
    .state,
  "withdrawn",
);
await ben.refused(
  "respond_to_offer_v1",
  { offer_id: withdrawn.attachment.offerId, answer: "accepted" },
  "offer_closed",
);
const request = await say(ben, chat, undefined, {
  kind: "service_request",
  listingId: service.id,
  optionKey: "standard",
  priceCents: 1,
});
assert.deepEqual(
  [request.attachment.priceCents, request.attachment.deliveryDays],
  [9000, 5],
);
await ana.refused(
  "send_message_v1",
  send("x", {
    kind: "service_request",
    listingId: service.id,
    optionKey: "standard",
  }),
  "invalid_offer",
);

// Notifications: right person, grouped, and silent for repeats.
const notes = async (who) => (await who.call("list_notifications_v1")).items;
const kinds = async (who) => (await notes(who)).map(({ kind }) => kind);
assert.deepEqual(await kinds(ana), ["service_request", "offer_received"]);
assert.deepEqual(await kinds(ben), ["offer_received", "offer_accepted"]);
assert.equal((await notes(ana))[1].preview, `$400 for beat ${suffix}`);
const note = (recipient, kind, actor, type, target, preview = "") =>
  sql(
    `select private.notify_v1('${recipient}', '${kind}', ${actor ? `'${actor}'` : "null"}, ${type ? `'${type}', '${target}'` : "null, null"}, '${preview}');`,
  );
const post = randomUUID();
note(ana.id, "like", ben.id, "post", post, "My beat");
note(ana.id, "like", cleo.id, "post", post, "My beat");
note(ana.id, "like", ana.id, "post", post, "My beat");
let like = (await notes(ana)).find(({ kind }) => kind === "like");
assert.deepEqual(
  [like.actorCount, like.actor.id, like.preview],
  [2, cleo.id, "My beat"],
);
sql(
  `select private.unnotify_v1('${ana.id}', 'like', '${cleo.id}', 'post', '${post}');`,
);
like = (await notes(ana)).find(({ kind }) => kind === "like");
assert.deepEqual([like.actorCount, like.actor.id], [1, ben.id]);
sql(
  `select private.unnotify_v1('${ana.id}', 'like', '${ben.id}', 'post', '${post}');`,
);
assert.ok(!(await kinds(ana)).includes("like"));

// The real thing: a like through the API and a posted demo each tell the beat's owner.
const audio = `${ana.id}/verify-${suffix}.wav`;
const demoAudio = `${ben.id}/verify-${suffix}.wav`;
const [realBeat, realDemo] = [randomUUID(), randomUUID()];
for (const [path, owner] of [
  [audio, ana.id],
  [demoAudio, ben.id],
])
  sql(`
    insert into storage.objects (bucket_id, name, owner_id, version, metadata)
    values ('sandbox-audio', '${path}', '${owner}', '${randomUUID()}', '{"mimetype":"audio/wav","size":100,"cacheControl":"max-age=0"}');
    insert into private.sandbox_media (path, owner_id, bucket, content_type, bytes, duration_sec)
    values ('${path}', '${owner}', 'sandbox-audio', 'audio/wav', 100, 10);
  `);
sql(`insert into public.sandbox_posts (id, kind, author_id, title, audio_path, bpm, genre, mood, tags)
  values ('${realBeat}', 'beat', '${ana.id}', 'Night Drive', '${audio}', 90, 'Trap', 'Dark', '{}');`);
await ben.call("like_post_v1", { post_id: realBeat });
await ana.call("like_post_v1", { post_id: realBeat });
like = (await notes(ana)).find(({ kind }) => kind === "like");
assert.deepEqual(
  [
    like.actor.id,
    like.actorCount,
    like.targetType,
    like.targetId,
    like.preview,
  ],
  [ben.id, 1, "post", realBeat, "Night Drive"],
);
await ben.call("unlike_post_v1", { post_id: realBeat });
assert.ok(!(await kinds(ana)).includes("like"));

// The real follow and comment calls notify too, and unfollowing takes the notice back.
await ben.call("follow_profile_v1", { profile_id: ana.id });
const follow = (await notes(ana)).find(({ kind }) => kind === "follow");
assert.deepEqual(
  [follow.actor.id, follow.targetType, follow.targetId],
  [ben.id, "profile", ben.id],
);
await ben.call("unfollow_profile_v1", { profile_id: ana.id });
assert.ok(!(await kinds(ana)).includes("follow"));
await ben.call("add_comment_v1", {
  comment_id: randomUUID(),
  post_id: realBeat,
  body: "The drums are great",
});
const comment = (await notes(ana)).find(({ kind }) => kind === "comment");
assert.deepEqual(
  [comment.actor.id, comment.targetId, comment.preview],
  [ben.id, realBeat, "The drums are great"],
);
const postDemo = (claims) =>
  `begin; select set_config('request.jwt.claims', '${claims}', true);
  insert into public.sandbox_posts (id, kind, author_id, title, audio_path, beat_id)
  values ('${realDemo}', 'demo', '${ben.id}', 'My take', '${demoAudio}', '${realBeat}'); commit;`;
sql(postDemo(JSON.stringify({ sub: ben.id, role: "authenticated" })));
const demo = (await notes(ana)).find(({ kind }) => kind === "demo");
assert.deepEqual(
  [demo.actor.id, demo.targetId, demo.preview],
  [ben.id, realDemo, "Night Drive"],
);
await ana.call("mark_notifications_read_v1", { up_to: demo.createdAt });

note(ana.id, "moderation", null, null, null, "Welcome back");
assert.equal((await notes(ana))[0].actor, null);
note(randomUUID(), "follow", ben.id, "profile", ben.id);
const paged = await ana.call("list_notifications_v1", { page_limit: 1 });
assert.equal(
  (
    await ana.call("list_notifications_v1", {
      page_limit: 1,
      cursor: paged.nextCursor,
    })
  ).items[0].kind,
  "demo",
);
const before = (await notes(ana))[0].createdAt;
note(ana.id, "comment", ben.id, "post", post, "late one");
await ana.call("mark_notifications_read_v1", { up_to: before });
assert.equal(
  (await ana.call("inbox_counts_v1")).notifications,
  1,
  "a later arrival stays unread",
);
assert.equal(
  (await ben.call("inbox_counts_v1")).notifications,
  2,
  "only your own are marked",
);

// Push: queued for signed-in phones, and dropped when it no longer matters.
const waiting = (who) =>
  Number(
    value(
      `select count(*) from private.push_outbox where recipient_id = '${who.id}';`,
    ),
  );
const token = `ExponentPushToken[${suffix}ben0]`;
const claimed = () =>
  JSON.parse(value("select public.claim_push_v1(100);")).filter(({ tokens }) =>
    tokens.includes(token),
  );
const release = () =>
  sql("update private.push_outbox set available_at = now();");
await say(ana, chat, "nobody has a phone yet");
assert.equal(waiting(ben), 0);
await ben.refused(
  "register_push_token_v1",
  { token: "junk", platform: "ios" },
  "invalid_token",
);
await cleo.call("register_push_token_v1", { token, platform: "ios" });
await ben.call("register_push_token_v1", { token, platform: "ios" });
assert.equal(
  value(`select profile_id from private.push_tokens where token = '${token}';`),
  ben.id,
  "a phone follows its last sign-in",
);
await say(ana, chat, "ping");
const [push] = claimed();
assert.deepEqual(
  [push.title, push.body, push.data],
  [`ana ${suffix}`, "ping", { type: "message", conversationId: chat }],
);
assert.ok(push.badge >= 1);
assert.deepEqual(claimed(), [], "one worker at a time");
release();
await ben.call("mark_conversation_v1", { conversation_id: chat, up_to: 999 });
assert.deepEqual(claimed(), [], "already read");
await ben.call("set_conversation_muted_v1", {
  conversation_id: chat,
  muted: true,
});
await say(ana, chat, "muted");
assert.deepEqual(claimed(), []);
await ben.call("set_conversation_muted_v1", {
  conversation_id: chat,
  muted: false,
});
assert.equal(
  (await ben.call("set_notification_preferences_v1", { messages: false }))
    .messages,
  false,
);
assert.equal((await ben.call("notification_preferences_v1")).activity, true);
await say(ana, chat, "switched off");
assert.deepEqual(claimed(), []);
await ben.call("set_notification_preferences_v1", { messages: true });
note(ben.id, "follow", ana.id, "profile", ana.id);
sql(
  `select private.unnotify_v1('${ben.id}', 'follow', '${ana.id}', 'profile', '${ana.id}');`,
);
note(ben.id, "follow", ana.id, "profile", ana.id);
assert.equal(waiting(ben), 1, "following again does not buzz twice");
const [{ id: outboxId }] = claimed();
sql(
  `select public.finish_push_v1(array[${outboxId}]::bigint[], '[{"id": "t-${suffix}", "token": "${token}"}]', null);`,
);
assert.equal(waiting(ben), 0);
sql(
  `update private.push_receipts set created_at = now() - interval '20 minutes' where id = 't-${suffix}';`,
);
assert.ok(value("select public.claim_push_receipts_v1();").includes(token));
sql(
  `select public.finish_push_receipts_v1(array['t-${suffix}'], array['${token}']);`,
);
assert.equal(
  value(`select count(*) from private.push_tokens where token = '${token}';`),
  "0",
);

// Signing out stops push for that phone without a word from the app.
await cleo.call("register_push_token_v1", { token, platform: "ios" });
await say(
  ben,
  (await ben.call("open_conversation_v1", { profile_id: cleo.id })).id,
  "cleo?",
);
assert.equal(waiting(cleo), 1);
await cleo.sb.auth.signOut({ scope: "local" });
assert.deepEqual(claimed(), []);
assert.equal(
  value(`select count(*) from private.push_tokens where token = '${token}';`),
  "0",
);

// Moderation: only the reported message, only for someone in the chat.
const target = first.id;
assert.deepEqual(
  JSON.parse(
    value(`select private.safety_target_message_v1('${target}', false);`),
  ),
  { authorId: ana.id, text: "hello ben" },
);
assert.equal(
  value(`select private.safety_target_message_v1('${target}', true);`),
  "",
);
assert.equal(
  value(`select private.safety_remove_message_v1('${target}', true);`),
  "t",
);
const gone = (
  await ben.call("list_messages_v1", { conversation_id: chat, before_seq: 2 })
).items[0];
assert.deepEqual(
  [gone.removed, gone.text, gone.attachment],
  [true, null, null],
);
assert.equal(
  value(`select private.safety_remove_message_v1('${target}', false);`),
  "t",
);
assert.equal(
  value(`select private.safety_remove_message_v1('${randomUUID()}', true);`),
  "f",
);

// Finding people.
const people = async (who, search) =>
  (await who.call("list_people_v1", { search })).map((person) => person.id);
assert.deepEqual(await people(ana, `@BEN_${suffix}`), [ben.id]);
assert.deepEqual(await people(ana, `ana_${suffix}`), []);
assert.deepEqual(await people(ana, "%"), []);

// Deleting a chat is one-sided, and a new message brings back only what is new.
await ben.call("clear_conversation_v1", { conversation_id: chat });
assert.equal(await row(ben), undefined);
assert.ok(await row(ana));
await say(ana, chat, "still there?");
assert.deepEqual(
  (await ben.call("list_messages_v1", { conversation_id: chat })).items.map(
    ({ text }) => text,
  ),
  ["still there?"],
);

const commentsBefore = (await kinds(ana)).filter(
  (kind) => kind === "comment",
).length;
// A block closes the chat for both, and lifting it brings the chat back.
await ben.call("set_block_v1", { target_id: ana.id, enabled: true });
for (const who of [ana, ben]) {
  assert.equal(await row(who), undefined);
  await who.refused("send_message_v1", send("hi"), "not_found");
  await who.refused(
    "open_conversation_v1",
    { profile_id: who === ana ? ben.id : ana.id },
    "not_found",
  );
}
note(ana.id, "comment", ben.id, "post", post, "blocked");
await ben.call("set_block_v1", { target_id: ana.id, enabled: false });
assert.ok(await row(ana));
assert.equal(
  (await kinds(ana)).filter((kind) => kind === "comment").length,
  commentsBefore,
  "nothing was sent while blocked",
);

// Too fast.
let limited = null;
for (let i = 0; i < 45 && !limited; i++)
  limited = (await ana.sb.rpc("send_message_v1", send(`fast ${i}`))).error;
assert.deepEqual([limited?.code, limited?.message], ["PT429", "rate_limited"]);

// A suspended account is out at once, and a deleted one takes its chats along.
sql(`select private.set_account_suspended_v1('${ben.id}', true, 'test');`);
await ben.refused("list_conversations_v1", {}, "revoked");
assert.deepEqual(await people(ana, `ben_${suffix}`), []);
sql(`select private.set_account_suspended_v1('${ben.id}', false, 'test');`);
await ana.call("delete_account_v1");
assert.equal(
  value(`select count(*) from private.conversations where id = '${chat}';`),
  "0",
);
assert.equal(
  value(
    `select count(*) from private.messages where conversation_id = '${chat}';`,
  ),
  "0",
);
assert.equal(
  value(
    `select count(*) from private.notifications where actor_id = '${ana.id}';`,
  ),
  "0",
);
assert.deepEqual(stolen, [], "an outsider hears nothing");

await Promise.all([ana, ben, cleo].map(({ sb }) => sb.removeAllChannels()));
sql(`delete from auth.users where email like '%.${suffix}@example.com';
  update private.account_settings set signup_mode = '${mode}';`);
console.log("Conversations, offers, notifications and push queue passed.");
process.exit(0);
