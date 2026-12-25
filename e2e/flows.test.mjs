// Two brand-new people use the real app side by side, from sign-up to receiving bought files.
// See docs/end-to-end-tests.md for how to run it.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import {
  client,
  key,
  ok,
  redeem,
  requestCode,
  sql,
} from "../apps/web-dashboard/scripts/sandbox-local.mjs";
import { launch, Phone, toMp3, toneWav } from "./app.mjs";
import { startServers } from "./server.mjs";

const run = Date.now().toString(36);
const TITLE = `Night Tone ${run}`;
const MASTER = toneWav({ seconds: 20, hertz: 220 });
const MP3 = toMp3(MASTER);
const wav = (name, buffer) => ({ name, mimeType: "audio/wav", buffer });
const mp3 = (name, buffer) => ({ name, mimeType: "audio/mpeg", buffer });

let servers, browser, producer, artist;

before(async () => {
  servers = await startServers({
    webDir: process.env.E2E_WEB_DIR,
    publishableKey: process.env.BEATHUB_LOCAL_PUBLISHABLE_KEY,
    secretKey: process.env.BEATHUB_LOCAL_SECRET_KEY,
  });
  browser = await launch();
  [producer, artist] = await Promise.all([
    Phone.open(browser, "producer"),
    Phone.open(browser, "artist"),
  ]);
  // Stripe's pages, played by the stand-in.
  for (const { context } of [producer, artist])
    await context.route(/^https:\/\/[a-z]+\.stripe\.test\//, async (route) => {
      const { pathname } = new URL(route.request().url());
      const session = pathname.slice(1);
      const next = servers.stub.sessions.has(session)
        ? await servers.pay(session)
        : null;
      if (next)
        await route.fulfill({ status: 303, headers: { location: next } });
      else await route.fulfill({ contentType: "text/html", body: "Stripe" });
    });
});

after(async () => {
  await browser?.close();
  await servers?.stop();
});

/**
 * After a block the server answers "not found" for the chat and the other person's posts, which
 * PostgREST sends as a 500. A phone that still has the chat open may ask for it again at any moment,
 * and a purchase asks for its beat to offer recording over it.
 */
const REFUSED_AFTER_BLOCK =
  /^500 .*\/rpc\/(send_message|list_messages|get_conversation|mark_conversation|get_post)_v1$/;
let blocked = false;
const problemsOf = (phone) =>
  phone.problems.filter((line) => !(blocked && REFUSED_AFTER_BLOCK.test(line)));

/** Stops at the first broken step: the later ones need it. */
let broken = null;
function step(name, body) {
  test(name, async (t) => {
    if (broken) return t.skip(`needs "${broken}"`);
    try {
      await body(t);
      for (const phone of [producer, artist])
        assert.deepEqual(problemsOf(phone), [], `${phone.name} saw errors`);
    } catch (error) {
      broken = name;
      for (const phone of [producer, artist]) {
        await phone.shot("failed").catch(() => undefined);
        console.error(phone.name, phone.page.url(), phone.problems);
      }
      throw error;
    }
  });
}

step("both sign up with an emailed code", async () => {
  await Promise.all([
    producer.signUp({
      email: `producer.${run}@example.com`,
      handle: `prod_${run}`,
      displayName: "Test Producer",
    }),
    artist.signUp({
      email: `artist.${run}@example.com`,
      handle: `art_${run}`,
      displayName: "Test Artist",
    }),
  ]);
});

step("the producer posts a beat and puts it in the Shop", async () => {
  await producer.tap("tab-create");
  await producer.tap("create-beat");
  await producer.fill("editor-title", TITLE);
  await producer.fill("editor-bpm", "140");
  await producer.fill("editor-key", "F minor");
  await producer.tap("editor-genre-Trap");
  await producer.fill("editor-mood", "Dark");
  await producer.fill("editor-tags", "endtoend");
  await producer.shot("editor");
  await producer.pickFile("post-file", wav("night-tone.wav", MASTER));
  // Reading the sound adds this above the switch, which would move away under the tap.
  await producer.see("editor-preview-window");
  await producer.tap("editor-sell");
  // Stems would need a ZIP. Two licenses are enough to sell different files.
  await producer.tap("license-editor-trackout-toggle");
  await producer.tap("license-editor-unlimited-toggle");
  await producer.tap("editor-rights");
  await producer.tap("editor-rights-none");
  await producer.shot("editor-filled");
  await producer.tap("editor-post");
  await producer.see("beat-detail", { timeout: 60_000 });
  await producer.read(TITLE);
});

step("the producer adds the files buyers get", async () => {
  await producer.tap("beat-license");
  await producer.see("listing-files");
  await producer.pickFile("listing-file-MP3", mp3("full.mp3", MP3));
  await producer.read(/full\.mp3/);
  await producer.pickFile("listing-file-WAV", wav("full.wav", MASTER));
  await producer.read(/full\.wav/);
  await producer.shot("listing-files");
});

step("the producer sets up payouts", async () => {
  await producer.tap("listing-own-payouts");
  const [stripe] = await Promise.all([
    producer.context.waitForEvent("page"),
    producer.tap("payouts-setup"),
  ]);
  await stripe.waitForURL(/stripe\.test/);
  const accounts = [...servers.stub.accounts.keys()];
  assert.equal(accounts.length, 1);
  await servers.approveSeller(accounts[0]);
  await stripe.close();
  await producer.page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await producer.see("payouts");
  await producer.page.waitForTimeout(1500);
  await producer.shot("payouts");
});

step(
  "the artist finds the beat by searching and follows its producer",
  async () => {
    await artist.tap("feed-search");
    await artist.fill("search-field", TITLE);
    await artist.shot("search");
    await artist.tapText(TITLE);
    await artist.see("beat-detail");
    await artist.tap("detail-creator");
    await artist.see("public-profile");
    await artist.read(`@${producer.handle}`);
    await artist.tap("profile-follow");
    await artist.read("Following");
    await artist.shot("profile");
  },
);

step("they message each other and both see it live", async () => {
  await artist.tap("profile-message");
  await artist.fill("composer-input", `Love this one ${run}`);
  await artist.tap("composer-send");
  await artist.read(`Love this one ${run}`);

  // The payouts, the listing and the new beat lie on top of the tabs, in that order.
  await producer.tap("app-header-back");
  await producer.tap("listing-back");
  await producer.see("beat-detail");
  await producer.tap("app-header-back");
  await producer.tap("tab-messages");
  await producer.tapText(`Love this one ${run}`);
  await producer.see("conversation");
  await producer.fill("composer-input", `Thank you ${run}`);
  await producer.tap("composer-send");
  await artist.read(`Thank you ${run}`);
  await artist.shot("chat");
  await producer.tap("conversation-back");
});

step("the artist likes and comments, and the producer is told", async () => {
  await artist.tap("conversation-back");
  await artist.tap("tab-home");
  await artist.tap("feed-lane-following");
  await artist.read(TITLE);
  await artist.shot("following");
  await artist.tapStart("feed-like-");
  await artist.tapStart("feed-comments-");
  await artist.fill("comments-input", `Hard drums ${run}`);
  await artist.tap("comments-send");
  await artist.page.locator('[data-testid^="comment-like-"]').first().waitFor();
  await artist.shot("comments");
  await artist.tap("comments-close");

  await producer.page
    .getByLabel(/^Notifications/)
    .last()
    .click();
  await producer.see("notifications");
  await producer.read(/Test Artist.*follow/i);
  await producer.read(/Test Artist.*like/i);
  await producer.read(/Test Artist.*comment/i);
  await producer.shot("notifications");
});

step("the artist buys a licence and the payment confirms it", async () => {
  await artist.tapStart("feed-product-");
  await artist.tap("tier-premium");
  await artist.tap("listing-buy");
  await artist.fill("checkout-licensee", "Test Artist");
  await artist.shot("checkout");
  const [stripe] = await Promise.all([
    artist.context.waitForEvent("page"),
    artist.tap("checkout-pay"),
  ]);
  await stripe.waitForURL(/result=paid/);
  await stripe.close();
  await artist.page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await artist.see("order-open");
  await artist.shot("order");
});

step(
  "the artist receives exactly the files the producer uploaded",
  async () => {
    await artist.tap("order-open");
    await artist.see("shop-purchase");
    await artist.shot("purchase");
    for (const [name, bytes] of [
      ["full.mp3", MP3],
      ["full.wav", MASTER],
    ]) {
      const file = await artist.download(`Download ${name}`);
      assert.ok(file.equals(bytes), `${name} differs from the upload`);
    }
    const licence = await artist.download("Download License agreement");
    assert.equal(licence.subarray(0, 5).toString(), "%PDF-");
  },
);

step("the producer sees the sale", async () => {
  await producer.read(/bought|sold|sale/i);
  await producer.page
    .getByText(/bought|sold|sale/i)
    .filter({ visible: true })
    .first()
    .click();
  await producer.see("payouts");
  await producer.read(TITLE);
  await producer.shot("sale");
});

step(
  "the producer reports and blocks the artist, who keeps what they bought",
  async () => {
    // The listing was opened from a post, so going back ends on that post.
    await artist.tap("app-header-back");
    await artist.tap("listing-back");
    await artist.see("artist-feed");
    await artist.tap("tab-messages");
    await artist.tapText(`Thank you ${run}`);
    await artist.see("conversation");

    await producer.tap("app-header-back");
    await producer.tap("app-header-back");
    await producer.tapText(`Thank you ${run}`);
    await producer.tap("conversation-menu");
    await producer.tap("person-report");
    await producer.tap("report-spam");
    await producer.see("report-done");
    await producer.shot("reported");
    blocked = true;
    await producer.tap("report-block");
    await producer.read(/You blocked/);
    await producer.read("This conversation is gone");

    // Writing in the chat the artist still has open must not reach the producer.
    await artist.fill("composer-input", `Still there ${run}`);
    await artist.tap("composer-send");
    await artist.page.waitForTimeout(3000);
    await artist.shot("blocked-chat");
    assert.equal(
      sql(
        `select count(*) from private.messages where body = 'Still there ${run}';`,
      ).trim(),
      "0",
    );
    assert.ok(
      artist.problems.some((line) => line.endsWith("/rpc/send_message_v1")),
      "the server took a message from a blocked person",
    );
    await artist.tap("conversation-back");
    await artist.see("messages-inbox");

    // The purchase stays, the producer's posts are gone.
    await artist.tap("tab-shop");
    await artist.see("shop-home");
    await artist.tap("shop-purchases");
    await artist.tapStart("purchase-");
    const file = await artist.download("Download full.mp3");
    assert.ok(file.equals(MP3));
    await artist.tap("tab-home");
    await artist.tap("feed-search");
    // Search also finds similar titles, so posts from earlier runs may show.
    const [found] = await Promise.all([
      artist.page.waitForResponse(
        (response) =>
          /\/rpc\/search/.test(response.url()) &&
          (response.request().postData() ?? "").includes(TITLE),
      ),
      artist.fill("search-field", TITLE),
    ]);
    assert.equal(found.status(), 200);
    assert.ok(!(await found.text()).includes(TITLE), "a blocker's post shows");
    await artist.at("search-count").waitFor({ state: "attached" });
    await artist.shot("blocked");
  },
);

step("a stranger gets none of it, not even with the right ids", async () => {
  const one = (query) => sql(query).trim();
  const [buyer, item, file, message, chat, master] = [
    `select id from public.profiles where handle = '${artist.handle}'`,
    `select id from private.commerce_items where listing_title = '${TITLE}'`,
    `select f.id from private.commerce_item_files f join private.commerce_items i on i.id = f.item_id where i.listing_title = '${TITLE}' limit 1`,
    `select id from private.messages where body = 'Love this one ${run}'`,
    `select conversation_id from private.messages where body = 'Love this one ${run}'`,
    `select master_path from private.listing_files f join public.listings l on l.id = f.listing_id where l.title = '${TITLE}' limit 1`,
  ].map((query) => one(`${query};`));
  for (const id of [buyer, item, file, message, chat, master]) assert.ok(id);

  const email = `stranger.${run}@example.com`;
  const stranger = client();
  const { token } = await requestCode(stranger, email);
  const { session } = ok(await redeem(stranger, email, token));
  ok(
    await stranger.from("profiles").insert({
      handle: `str_${run}`,
      display_name: "Stranger",
      role: "artist",
    }),
  );

  for (const [who, sb] of [
    ["a stranger", stranger],
    ["a signed-out visitor", client()],
  ]) {
    for (const [name, args] of [
      ["list_messages_v1", { conversation_id: chat }],
      ["get_conversation_v1", { conversation_id: chat }],
      ["purchase_file_v1", { item_id: item, file_id: file }],
      ["cancel_purchase_v1", { item_id: item }],
      ["refund_sale_v1", { item_id: item }],
    ]) {
      const { data, error } = await sb.rpc(name, args);
      assert.ok(error, `${who} got ${JSON.stringify(data)} from ${name}`);
      assert.notEqual(error.code, "PGRST202", `${name} was called wrongly`);
    }
    assert.ok(
      (await sb.storage.from("beat-masters").download(master)).error,
      `${who} downloaded the paid file`,
    );
    assert.ok(
      (await sb.storage.from("beat-masters").createSignedUrl(master, 60)).error,
    );
    const renamed = await sb
      .from("profiles")
      .update({ display_name: "Taken over" })
      .eq("id", buyer)
      .select();
    assert.deepEqual(renamed.data ?? [], []);
  }
  for (const wanted of [{ fileId: file }, { licence: true }]) {
    const { status, body } = await servers.payments.post(
      "download",
      { itemId: item, ...wanted },
      { authorization: `Bearer ${session.access_token}`, apikey: key },
    );
    assert.ok(status >= 400 && status < 500, `download: ${status}`);
    assert.equal(body.url, undefined);
  }
  // Nobody can claim a payment without Stripe's signature.
  const forged = await servers.payments.event(
    {
      object: "event",
      type: "checkout.session.completed",
      data: { object: {} },
    },
    "whsec_forged",
  );
  assert.equal(forged.body.code, "invalid_signature");
});
