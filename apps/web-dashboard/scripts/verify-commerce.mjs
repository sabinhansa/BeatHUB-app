// Exercises docs/payments.md: the database through PostgREST with separate sessions, and the payments
// function against a Stripe stand-in on this machine. No request leaves this computer.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { servePayments, StripeStub } from "./payments-local.mjs";
import {
  client,
  key,
  ok,
  redeem,
  requestCode,
  sql,
  url,
} from "./sandbox-local.mjs";

const secretKey = process.env.BEATHUB_LOCAL_SECRET_KEY;
assert.ok(secretKey, "Set the disposable stack's secret key");
const one = (query) => sql(query).trim();
const signedOut = client();

// Messages and media arrive with other migrations. Where one is missing, a stand-in takes its place.
sql(`
  create table if not exists private.verify_notices (recipient uuid, kind text, order_id uuid);
  create table if not exists private.verify_offers (id uuid primary key, buyer uuid, listing_id uuid,
    option_key text, price_cents integer, used_by uuid);
  create table if not exists private.verify_masters (path text primary key, owner_id uuid, bytes integer);
  insert into storage.buckets (id, name) values ('beat-masters', 'beat-masters') on conflict do nothing;
  do $do$ begin
    if to_regprocedure('private.notify_v1(uuid,text,uuid,text,uuid,text)') is null then
      create function private.notify_v1(recipient uuid, kind text, actor uuid, target_type text, target_id uuid, preview text)
      returns void language sql as 'insert into private.verify_notices values (recipient, kind, target_id)';
    end if;
    if to_regprocedure('private.accepted_offer_v1(uuid,uuid)') is null then
      create function private.accepted_offer_v1(offer uuid, by_buyer uuid)
      returns table(listing_id uuid, option_key text, price_cents integer, currency text) stable language sql as
      'select o.listing_id, o.option_key, o.price_cents, ''usd'' from private.verify_offers o
        where o.id = offer and o.buyer = by_buyer and o.used_by is null';
      create function private.mark_offer_used_v1(offer uuid, by_order uuid) returns boolean language sql as
      'with used as (update private.verify_offers o set used_by = by_order where o.id = offer
        and (o.used_by is null or o.used_by = by_order) returning 1) select exists (select from used)';
    end if;
    if to_regprocedure('public.media_master_v1(text)') is null then
      create function public.media_master_v1(master_path text)
      returns table(owner_id uuid, filename text, content_type text, bytes integer) stable security definer
      language sql as 'select m.owner_id, ''file'', ''audio/wav'', m.bytes from private.verify_masters m where m.path = master_path';
      revoke all on function public.media_master_v1(text) from public, anon, authenticated;
    end if;
  end $do$;
  notify pgrst, 'reload schema';
`);
const standIn = (name) =>
  one(
    `select prosrc like '%verify_%' from pg_proc where proname = '${name}';`,
  ) === "t";

// Fresh accounts, because one of them is deleted along the way.
const suffix = randomBytes(4).toString("hex");
const startingMode = one("select signup_mode from private.account_settings;");
sql("update private.account_settings set signup_mode = 'open';");
async function signUp(name) {
  const email = `${name}.${suffix}@example.com`;
  const sb = client();
  const { token } = await requestCode(sb, email);
  const { session } = ok(await redeem(sb, email, token));
  ok(await sb.rpc("accept_terms_v1", { version: "test-1" }));
  ok(
    await sb.from("profiles").insert({
      handle: `${name}_${suffix}`,
      display_name: name,
      role: "producer",
    }),
  );
  return {
    sb,
    id: session.user.id,
    headers: { authorization: `Bearer ${session.access_token}`, apikey: key },
  };
}
async function fails(request, message, code) {
  const { error } = await request;
  assert.equal(error?.message, message);
  if (code) assert.equal(error.code, code);
}

const [seller, seller2, ana, ben] = await Promise.all(
  ["seller", "leaver", "ana", "ben"].map(signUp),
);
sql(`update private.account_settings set signup_mode = '${startingMode}';`);

const stub = await new StripeStub().start();
const payments = await servePayments({ supabaseUrl: url, secretKey, stub });
const ask = (who, path, payload) => payments.post(path, payload, who.headers);
async function refused(request, status, code) {
  const { status: got, body } = await request;
  assert.deepEqual([got, body.code], [status, code]);
}

// 1. Nobody reaches the tables, and only the payments function reaches its own functions.
const functions = sql(
  "select proname from pg_proc where pronamespace = 'public'::regnamespace and proname like 'commerce\\_%';",
)
  .trim()
  .split("\n");
assert.ok(functions.length >= 15);
for (const role of ["anon", "authenticated"]) {
  assert.equal(
    one(`select count(*) from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.proname like 'commerce\\_%' and p.proname <> 'commerce_page_v1' and has_function_privilege('${role}', p.oid, 'execute');`),
    "0",
  );
  assert.equal(
    one(`select count(*) from pg_class c where c.relnamespace = 'private'::regnamespace and c.relkind = 'r'
      and (c.relname like 'commerce\\_%' or c.relname = 'listing_files')
      and (not c.relrowsecurity or has_table_privilege('${role}', c.oid, 'select, insert, update, delete'));`),
    "0",
  );
}
assert.ok(
  (await ana.sb.rpc("commerce_close_checkout_v1", { order_id: randomUUID() }))
    .error,
);
for (const name of ["list_purchases_v1", "payout_summary_v1"])
  assert.ok((await signedOut.rpc(name)).error, "signed out");
assert.deepEqual(
  (await ana.sb.storage.from("licence-documents").list()).data,
  [],
);

// 2. Listings with files. Only the owner of a master can attach it.
const terms = {
  streams: 50000,
  copies: 2500,
  musicVideos: 1,
  radio: false,
  performances: 0,
  stems: false,
  creditRequired: true,
};
const option = (id, priceCents, files = ["MP3"]) => ({
  id,
  name: `${id} lease`,
  priceCents,
  files,
  terms,
});
async function sell(who, prices, rest = {}) {
  const id = randomUUID();
  const type = rest.type ?? "beat";
  ok(
    await who.sb.rpc("save_listing_v1", {
      listing: {
        id,
        type,
        title: rest.title ?? "Sale check",
        genre: "Trap",
        moods: [],
        tags: [],
        artwork: { color: "#0A84FF", ink: "#FFFFFF", motif: 1 },
        offersEnabled: true,
        bulkDeal: null,
        options: Object.entries(prices).map(([tier, cents]) =>
          type === "service"
            ? {
                id: tier,
                name: tier,
                priceCents: cents,
                deliveryDays: 3,
                revisions: 1,
                includes: ["One song"],
              }
            : type === "beat"
              ? option(tier, cents)
              : { id: tier, name: "Royalty free", priceCents: cents },
        ),
        ...rest,
      },
      publish: true,
    }),
  );
  if (type !== "service")
    for (const kind of type === "beat" ? ["MP3", "Tagged"] : ["Package"])
      sql(`insert into private.listing_files values ('${id}', '${kind}',
        '${who.id}/${id}-${kind}.wav', 'Sale ${kind}.wav', 'audio/wav', 2048);`);
  return id;
}
const beat = await sell(seller, { basic: 2999, exclusive: 79999 });
if (standIn("media_master_v1")) {
  sql(
    `insert into private.verify_masters values ('${seller.id}/new.wav', '${seller.id}', 4096), ('${seller2.id}/x.wav', '${seller2.id}', 1);`,
  );
  const attach = (who, listing, kind, path) =>
    who.sb.rpc("attach_listing_file_v1", {
      listing_id: listing,
      kind,
      master_path: path,
      name: "New.wav",
    });
  const files = ok(await attach(seller, beat, "WAV", `${seller.id}/new.wav`));
  assert.deepEqual(
    files.find(({ kind }) => kind === "WAV"),
    {
      kind: "WAV",
      name: "New.wav",
      bytes: 4096,
    },
  );
  await fails(
    attach(seller, beat, "WAV", `${seller2.id}/x.wav`),
    "invalid_file",
  );
  await fails(
    attach(seller, beat, "Package", `${seller.id}/new.wav`),
    "invalid_file",
  );
  await fails(attach(ana, beat, "WAV", `${seller.id}/new.wav`), "not_found");
}
await fails(
  ana.sb.rpc("list_listing_files_v1", { listing_id: beat }),
  "not_found",
);

// 3. A seller cannot be paid until Stripe has checked them.
const line = (listingId, optionId = "basic", offerId) => ({
  listingId,
  optionId,
  ...(offerId && { offerId }),
});
const quote = async (who, items, platform = "web") =>
  ok(await who.sb.rpc("quote_cart_v1", { items, platform }));
const problem = async (who, items) =>
  (await quote(who, items)).lines[0].problem;
assert.equal(await problem(ana, [line(beat)]), "seller_not_ready");
assert.equal(ok(await seller.sb.rpc("payout_summary_v1")).state, "none");
async function onboard(who) {
  const first = await ask(who, "payout-setup", { returnTo: "beathub://" });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.match(first.body.url, /account_onboarding$/);
  assert.equal((await ask(who, "payout-status", {})).body.state, "incomplete");
  const accountId = one(
    `select stripe_account_id from private.commerce_sellers where profile_id = '${who.id}';`,
  );
  const account = stub.accounts.get(accountId);
  account.ready = true;
  // Stripe says so in a "thin" event, which carries only the account's id.
  const { status } = await payments.event({
    object: "v2.core.event",
    type: "v2.core.account[configuration.recipient].capability_status_updated",
    related_object: { id: accountId, type: "v2.core.account" },
  });
  assert.equal(status, 200);
  assert.equal(ok(await who.sb.rpc("payout_summary_v1")).state, "ready");
  return accountId;
}
await onboard(seller);
await onboard(seller2);
assert.match(
  (await ask(seller, "payout-setup", {})).body.url,
  /account_dashboard$/,
);
await refused(
  ask(seller, "payout-setup", { returnTo: "https://evil.test/" }),
  400,
  "invalid_return",
);
assert.equal(
  stub.requests.filter(({ route }) => route === "POST /v2/core/accounts")
    .length,
  2,
);

// 4. Prices come from the server and match the app's cart.
const deal = { bulkDeal: { buy: 2, free: 1 } };
const mine = [];
for (const cents of [2999, 2999, 1999, 4999, 999, 3999, 2499])
  mine.push({ id: await sell(seller, { basic: cents }, deal), cents, who: 0 });
for (const cents of [5999, 1500, 2500])
  mine.push({
    id: await sell(
      seller2,
      { basic: cents },
      { bulkDeal: { buy: 1, free: 1 } },
    ),
    cents,
    who: 1,
  });
/** The rule of priceCart in frontend/src/data/shopPricing.ts. */
function expected(cart) {
  const free = new Set();
  for (const [who, buy, size] of [
    [0, 2, 3],
    [1, 1, 2],
  ]) {
    const sorted = cart
      .filter((entry) => entry.who === who)
      .sort((a, b) => b.cents - a.cents);
    for (let i = 0; i < Math.floor(sorted.length / size) * size; i++)
      if (i % size >= buy) free.add(sorted[i].id);
  }
  return cart.map(({ id, cents }) => (free.has(id) ? 0 : cents));
}
for (let round = 0; round < 12; round++) {
  const cart = mine.filter((_, i) => ((round * 373 + 91) >> i) & 1);
  if (round % 2) cart.reverse();
  if (!cart.length) continue;
  const priced = await quote(
    ana,
    cart.map(({ id }) => line(id)),
  );
  assert.deepEqual(
    priced.lines.map(({ paidCents }) => paidCents),
    expected(cart),
  );
  assert.equal(
    priced.totalCents,
    expected(cart).reduce((a, b) => a + b, 0),
  );
}
assert.equal(await problem(seller, [line(beat)]), "own_listing");
assert.equal(await problem(ana, [line(beat, "premium")]), "option_unavailable");
assert.equal(await problem(ana, [line(randomUUID())]), "not_found");
for (const items of [[], [line(beat), line(beat)], [{ listingId: "x" }], {}])
  await fails(
    ana.sb.rpc("quote_cart_v1", { items, platform: "web" }),
    "cart_invalid",
    "22023",
  );

// 5. Buying a lease: checkout, webhook, licence and files.
const start = (who, items, expectedCents, rest = {}) =>
  ask(who, "checkout", {
    items,
    expectedCents,
    clientKey: randomUUID(),
    platform: "web",
    licensee: "Ștefan Țăndărică",
    returnTo: "https://app.test/",
    ...rest,
  });
await refused(start(ana, [line(beat)], 100), 409, "price_changed");
await refused(
  payments.post("checkout", { items: [line(beat)] }),
  401,
  "forbidden",
);
const clientKey = randomUUID();
stub.failNext(/checkout\/sessions$/, "after");
await refused(
  start(ana, [line(beat)], 2999, { clientKey }),
  502,
  "unavailable",
);
const opened = await start(ana, [line(beat)], 2999, { clientKey });
assert.equal(opened.status, 200, JSON.stringify(opened.body));
assert.deepEqual(
  (await start(ana, [line(beat)], 2999, { clientKey })).body,
  opened.body,
  "a repeated tap opens the same checkout",
);
assert.equal(stub.sessions.size, 1);
const { orderId } = opened.body;
const session = [...stub.sessions.values()][0];
const orderOf = async (who, id) =>
  ok(await who.sb.rpc("get_order_v1", { order_id: id }));
assert.equal((await orderOf(ana, orderId)).status, "pending");
await fails(ben.sb.rpc("get_order_v1", { order_id: orderId }), "not_found");
await refused(ask(ben, "confirm", { orderId }), 404, "not_found");
assert.equal((await ask(ana, "confirm", { orderId })).body.status, "pending");

// Stripe sends people back through https, and only to the app.
const back = await payments.call(session.success_url.split("/payments/")[1]);
assert.equal(back.status, 303);
assert.equal(
  back.headers.get("location"),
  `https://app.test/artist/shop/order/${orderId}?result=paid`,
);
assert.equal(
  (
    await payments.call(
      `back?${new URLSearchParams({ to: "https://evil.test/", path: "payouts", result: "done" })}`,
    )
  ).status,
  400,
);

const completed = (id) => ({
  type: "checkout.session.completed",
  data: { object: { ...stub.sessions.get(id) } },
});
const paid = stub.pay(session.id, 570);
await refused(
  payments.event(completed(session.id), "whsec_wrong"),
  400,
  "invalid_signature",
);
assert.equal((await orderOf(ana, orderId)).status, "pending");
for (let i = 0; i < 3; i++)
  assert.equal((await payments.event(completed(session.id))).status, 200);
const bought = await orderOf(ana, orderId);
assert.deepEqual(
  [bought.status, bought.totalCents, bought.chargedCents],
  ["paid", 2999, 3569],
);
const [purchase] = bought.items;
assert.deepEqual(
  purchase.files.map(({ kind }) => kind),
  ["MP3"],
);
assert.equal(purchase.canCancel, true);
assert.equal(purchase.seller.id, seller.id);
assert.equal(
  one(
    `select count(*) from private.commerce_transfers where item_id = '${purchase.id}';`,
  ),
  "1",
);
if (standIn("notify_v1"))
  assert.equal(
    one(
      `select string_agg(kind, ',' order by kind) from private.verify_notices where order_id = '${orderId}';`,
    ),
    "order_paid,sale",
  );

const upload = (path) =>
  fetch(`${url}/storage/v1/object/beat-masters/${path}`, {
    method: "POST",
    headers: {
      apikey: secretKey,
      authorization: `Bearer ${secretKey}`,
      "content-type": "audio/wav",
      "x-upsert": "true",
    },
    body: Buffer.alloc(2048, 7),
  });
const uploaded = await upload(`${seller.id}/${beat}-MP3.wav`);
assert.ok(uploaded.ok, await uploaded.text());
const licence = { itemId: purchase.id, licence: true };
await refused(ask(ben, "download", licence), 404, "not_found");
const links = await Promise.all([
  ask(ana, "download", licence),
  ask(ana, "download", licence),
]);
const documents = await Promise.all(
  links.map(async ({ body }) => {
    const response = await fetch(url + body.path);
    assert.equal(response.headers.get("content-type"), "application/pdf");
    assert.match(response.headers.get("content-disposition"), /attachment/);
    return Buffer.from(await response.arrayBuffer());
  }),
);
assert.equal(documents[0].subarray(0, 5).toString(), "%PDF-");
assert.ok(documents[0].equals(documents[1]));
assert.equal(
  (await orderOf(ana, orderId)).items[0].canCancel,
  true,
  "reading the licence is not a download",
);
const mp3 = { itemId: purchase.id, fileId: purchase.files[0].id };
await refused(ask(ben, "download", mp3), 404, "not_found");
await refused(
  ask(ana, "download", { ...mp3, fileId: randomUUID() }),
  404,
  "not_found",
);
const link = await ask(ana, "download", mp3);
assert.equal(link.status, 200, JSON.stringify(link.body));
const file = await fetch(url + link.body.path);
assert.equal((await file.arrayBuffer()).byteLength, 2048);
assert.ok(
  !(await fetch(url + link.body.path.replace(/token=[^&]+/, "token=x"))).ok,
);
await fails(
  ana.sb.rpc("cancel_purchase_v1", { item_id: purchase.id }),
  "not_cancelable",
);
await fails(
  ana.sb.rpc("refund_sale_v1", { item_id: purchase.id }),
  "not_found",
);

// The buyer never sees the fee, and the seller never sees the files.
const sales = ok(await seller.sb.rpc("list_sales_v1", { page_limit: 1 })).items;
assert.deepEqual(
  [sales[0].feeCents, sales[0].shareCents, sales[0].payout],
  [300, 2699, "pending"],
);
assert.ok(!("files" in sales[0]) && !("feeCents" in purchase));
assert.deepEqual(ok(await ben.sb.rpc("list_purchases_v1")).items, []);

// 6. The seller is paid once, after the hold, in the currency the charge settled in.
const run = async () => {
  const { status, body } = await payments.run();
  assert.equal(status, 200, JSON.stringify(body));
  return body;
};
await refused(
  payments.post("run", {}, { "x-run-secret": "no" }),
  401,
  "forbidden",
);
await run();
assert.equal(stub.transfers.length, 0, "nothing moves during the hold");
const due = (item) =>
  sql(`update private.commerce_transfers set due_at = now() - interval '1 second', leased_until = null where item_id = '${item}';
    update private.commerce_refunds set leased_until = null where item_id = '${item}';`);
paid.charge.balance_transaction = {
  id: "txn_eur",
  amount: Math.round(3569 * 0.9),
  currency: "eur",
};
due(purchase.id);
stub.failNext(/POST \/v1\/transfers$/, "after");
assert.equal((await run()).failed, 1);
due(purchase.id);
await run();
await run();
assert.equal(stub.transfers.length, 1, "a lost answer never pays twice");
assert.deepEqual(
  [stub.transfers[0].amount, stub.transfers[0].currency],
  [Math.floor((2699 * 3212) / 3569), "eur"],
);
assert.equal(ok(await seller.sb.rpc("payout_summary_v1")).sentCents, 2699);

// 7. A refund by the seller returns the tax too, ends the licence and takes the payout back.
ok(await seller.sb.rpc("refund_sale_v1", { item_id: purchase.id }));
ok(await seller.sb.rpc("refund_sale_v1", { item_id: purchase.id }));
await refused(ask(ana, "download", mp3), 404, "not_found");
stub.failNext(/POST \/v1\/refunds/, "after");
await run();
due(purchase.id);
await run();
due(purchase.id);
await run();
assert.deepEqual(
  stub.refunds.map(({ amount }) => amount),
  [3569],
);
assert.equal(stub.transfers[0].reversals.data.length, 1);
const refunded = (await orderOf(ana, orderId)).items[0];
assert.deepEqual(
  [refunded.status, refunded.refundReason, refunded.licence.voided],
  ["refunded", "seller_refunded", true],
);

// Buys and pays in one step.
async function buy(who, items, tax = 0) {
  const { totalCents } = await quote(who, items);
  const { status, body } = await start(who, items, totalCents);
  assert.equal(status, 200, JSON.stringify(body));
  const sessionId = one(
    `select stripe_session_id from private.commerce_orders where id = '${body.orderId}';`,
  );
  const payment = stub.pay(sessionId, tax);
  const confirmed = await ask(who, "confirm", { orderId: body.orderId });
  assert.equal(confirmed.body.status, "paid", JSON.stringify(confirmed.body));
  return { ...payment, order: confirmed.body };
}
const total = (list) => list.reduce((sum, { amount }) => sum + amount, 0);

// Three refunds of one order add up to the charge, whatever the rounding.
const uneven = await buy(
  ana,
  [mine[2], mine[4], mine[8]].map(({ id }) => line(id)),
  851,
);
const refundsOf = ({ intent }) =>
  stub.refunds.filter(({ payment_intent }) => payment_intent === intent);
for (const [i, item] of uneven.order.items.entries()) {
  ok(await ana.sb.rpc("cancel_purchase_v1", { item_id: item.id }));
  await run();
  assert.equal(refundsOf(uneven).length, i + 1);
}
assert.equal(total(refundsOf(uneven)), uneven.charge.amount);
assert.equal(
  one(`select count(*) from private.commerce_transfers t join private.commerce_items i on i.id = t.item_id
    where i.order_id = '${uneven.order.id}' and t.status <> 'canceled';`),
  "0",
);

// 8. An exclusive sells once.
const rare = await sell(seller, { basic: 2999, exclusive: 50000 });
const reserved = await start(ana, [line(rare, "exclusive")], 50000);
assert.equal(reserved.status, 200);
assert.equal(await problem(ben, [line(rare, "exclusive")]), "listing_reserved");
assert.equal(await problem(ben, [line(rare)]), "listing_reserved");
await refused(start(ben, [line(rare)], 2999), 409, "listing_reserved");
const left = await ask(ana, "confirm", {
  orderId: reserved.body.orderId,
  leave: true,
});
assert.equal(left.body.status, "canceled");
assert.equal([...stub.sessions.values()].at(-1).status, "expired");
assert.equal(await problem(ben, [line(rare, "exclusive")]), null);

const lease = await buy(ben, [line(rare)]);
const contested = await start(ana, [line(rare, "exclusive")], 50000);
const [loser] = [...stub.sessions.values()].slice(-1);
// Ana's reservation runs out while Stripe still has the payment page open, and Ben buys it.
sql(
  `update private.commerce_orders set expires_at = now() - interval '1 second' where id = '${contested.body.orderId}';`,
);
await buy(ben, [line(rare, "exclusive")]);
assert.equal(await problem(ana, [line(rare)]), "listing_sold");
const late = stub.pay(loser.id);
assert.equal((await payments.event(completed(loser.id))).status, 200);
const lost = await orderOf(ana, contested.body.orderId);
assert.deepEqual(
  [lost.items[0].status, lost.items[0].refundReason, lost.items[0].licence],
  ["refunding", "sold_out", null],
);
await run();
assert.equal(total(refundsOf(late)), 50000);
assert.equal(
  (await orderOf(ben, lease.order.id)).items[0].status,
  "paid",
  "an earlier lease stays valid",
);

// Two buyers at the same moment: one gets the reservation.
const contest = await sell(seller, { exclusive: 60000 });
const both = await Promise.all(
  [ana, ben].map((who) => start(who, [line(contest, "exclusive")], 60000)),
);
assert.deepEqual(both.map(({ status }) => status).sort(), [200, 409]);

// 9. Offers have their own price and work once.
if (standIn("accepted_offer_v1")) {
  const offer = randomUUID();
  sql(
    `insert into private.verify_offers values ('${offer}', '${ana.id}', '${beat}', 'basic', 1500);`,
  );
  assert.equal(
    await problem(ben, [line(beat, "basic", offer)]),
    "offer_invalid",
  );
  const deal = await buy(ana, [line(beat, "basic", offer)]);
  assert.equal(deal.order.totalCents, 1500);
  assert.equal(
    await problem(ana, [line(beat, "basic", offer)]),
    "offer_invalid",
  );
}

// 10. Free items need no payment, and taking one again opens the first copy.
const gift = await sell(seller, { basic: 2999 }, { freeDownload: true });
const sessions = stub.sessions.size;
const free = await start(ana, [line(gift, "free")], 0);
assert.equal(free.body.url, null, JSON.stringify(free.body));
assert.deepEqual((await start(ana, [line(gift, "free")], 0)).body, free.body);
assert.equal(stub.sessions.size, sessions);
const [copy] = (await orderOf(ana, free.body.orderId)).items;
assert.equal(copy.files[0].kind, "Tagged");
assert.equal(copy.canCancel, false);

// 11. Services: delivery, acceptance, payout, and a refund when the seller is late.
const mix = await sell(seller, { basic: 9900 }, { type: "service" });
const job = await buy(ana, [line(mix)]);
const [task] = job.order.items;
assert.equal(task.licence, null);
assert.equal(task.canCancel, false);
await fails(
  ana.sb.rpc("accept_delivery_v1", { item_id: task.id }),
  "not_found",
);
await fails(
  seller.sb.rpc("deliver_service_v1", { item_id: task.id, note: " " }),
  "invalid_note",
);
await fails(
  ana.sb.rpc("deliver_service_v1", { item_id: task.id, note: "x" }),
  "not_found",
);
ok(
  await seller.sb.rpc("deliver_service_v1", { item_id: task.id, note: "Done" }),
);
await run();
const before = stub.transfers.length;
ok(await ana.sb.rpc("accept_delivery_v1", { item_id: task.id }));
await run();
assert.equal(stub.transfers.length, before + 1);
assert.equal(stub.transfers.at(-1).amount, 8910);
const overdue = await buy(ana, [line(mix)]);
const lateItem = overdue.order.items[0].id;
sql(
  `update private.commerce_items set service_due_at = now() - interval '1 hour' where id = '${lateItem}';`,
);
assert.equal(
  ok(await ana.sb.rpc("cancel_purchase_v1", { item_id: lateItem }))
    .refundReason,
  "service_overdue",
);
const silent = await buy(ben, [line(mix)]);
const silentItem = silent.order.items[0].id;
ok(
  await seller.sb.rpc("deliver_service_v1", {
    item_id: silentItem,
    note: "Done",
  }),
);
sql(
  `update private.commerce_items set service_delivered_at = now() - interval '8 days' where id = '${silentItem}';`,
);
await run();
await run();
assert.equal(stub.transfers.at(-1).metadata.item_id, silentItem);

// 12. A dispute stops the payout, and a lost one takes the sale back without a second refund.
const disputed = await buy(ben, [line(mine[0].id)]);
const disputedItem = disputed.order.items[0].id;
const dispute = (type, status) =>
  payments.event({
    type,
    data: {
      object: { id: "dp_1", payment_intent: disputed.intent, status },
    },
  });
await dispute("charge.dispute.created", "needs_response");
due(disputedItem);
const sent = stub.transfers.length;
await run();
assert.equal(stub.transfers.length, sent);
await fails(
  seller.sb.rpc("refund_sale_v1", { item_id: disputedItem }),
  "disputed",
);
await dispute("charge.dispute.closed", "lost");
await dispute("charge.dispute.created", "needs_response");
await run();
const after = (await orderOf(ben, disputed.order.id)).items[0];
assert.deepEqual([after.status, after.refundReason], ["refunded", "dispute"]);
assert.equal(refundsOf(disputed).length, 0);
assert.equal(stub.transfers.length, sent);

// A refund that support makes in Stripe's dashboard.
const manual = await buy(ben, [line(mine[1].id)]);
await payments.event({
  type: "charge.refunded",
  data: { object: { refunded: true, payment_intent: manual.intent } },
});
await run();
assert.equal((await orderOf(ben, manual.order.id)).items[0].status, "refunded");
assert.equal(refundsOf(manual).length, 0);

// 13. The switches: fee, website only, and closing checkout.
const settings = (change) =>
  sql(`update private.commerce_settings set ${change};`);
settings("fee_bps = 500, web_only_platforms = '{ios}'");
assert.equal((await quote(ana, [line(beat)], "ios")).checkout, "web_only");
await refused(
  start(ana, [line(beat)], 2999, { platform: "ios" }),
  409,
  "web_only",
);
const cheaper = await buy(ana, [line(mine[3].id)]);
assert.equal(
  one(
    `select fee_cents from private.commerce_items where order_id = '${cheaper.order.id}';`,
  ),
  "250",
);
settings("checkout_enabled = false");
await refused(start(ana, [line(beat)], 2999), 409, "checkout_closed");
settings("checkout_enabled = true, fee_bps = 1000, web_only_platforms = '{}'");

// 14. Someone who sold and leaves: buyers keep files and licences, open services are refunded.
const open = await buy(ben, [
  line(await sell(seller2, { basic: 5000 }, { type: "service" })),
]);
const kept = await buy(ben, [line(mine[7].id)]);
const keptItem = kept.order.items[0];
assert.ok((await upload(`${seller2.id}/${mine[7].id}-MP3.wav`)).ok);
assert.equal(
  one(
    `select private.account_media_retained_v1('beat-masters', '${seller2.id}/${mine[7].id}-MP3.wav');`,
  ),
  "t",
);
sql(
  "begin; delete from public.profiles where id = '" + seller2.id + "'; commit;",
);
assert.equal(
  (
    await ask(ben, "download", {
      itemId: keptItem.id,
      fileId: keptItem.files[0].id,
    })
  ).status,
  200,
);
assert.equal(
  (await ask(ben, "download", { itemId: keptItem.id, licence: true })).status,
  200,
);
await run();
assert.equal(total(refundsOf(open)), 5000);
due(keptItem.id);
await run();
assert.equal(stub.transfers.at(-1).metadata.item_id, keptItem.id);

// 15. Pages, and the books: nobody got more than was charged.
const pages = [];
for (let cursor = null; ; ) {
  const page = ok(
    await ana.sb.rpc("list_purchases_v1", { cursor, page_limit: 3 }),
  );
  pages.push(...page.items);
  cursor = page.nextCursor;
  if (!cursor) break;
}
assert.equal(new Set(pages.map(({ id }) => id)).size, pages.length);
assert.equal(
  String(pages.length),
  one(`select count(*) from private.commerce_items i join private.commerce_orders o on o.id = i.order_id
    where o.status = 'paid' and o.buyer_id = '${ana.id}';`),
);
for (const charge of stub.charges.values()) {
  const back = total(refundsOf({ intent: charge.payment_intent }));
  const settled = charge.balance_transaction;
  const out = total(
    stub.transfers.filter(
      ({ source_transaction, reversals }) =>
        source_transaction === charge.id && !reversals.data.length,
    ),
  );
  assert.ok(
    (back * settled.amount) / charge.amount + out <= settled.amount,
    "money out is more than money in",
  );
}

stub.stop();
console.log(
  `Payments passed: ${stub.sessions.size} checkouts, ${stub.refunds.length} refunds and ${stub.transfers.length} payouts against the local Stripe stand-in.`,
);
