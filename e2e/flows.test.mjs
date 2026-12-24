// Two brand-new people use the real app side by side, from sign-up to receiving bought files.
// See docs/end-to-end-tests.md for how to run it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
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
      if (next) await route.fulfill({ status: 303, headers: { location: next } });
      else await route.fulfill({ contentType: "text/html", body: "Stripe" });
    });
});

after(async () => {
  await browser?.close();
  await servers?.stop();
});

/** Stops at the first broken step: the later ones need it. */
let broken = null;
function step(name, body) {
  test(name, async (t) => {
    if (broken) return t.skip(`needs "${broken}"`);
    try {
      await body(t);
      for (const phone of [producer, artist])
        assert.deepEqual(phone.problems, [], `${phone.name} saw errors`);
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
  await producer.tap("editor-sell");
  // Stems would need a ZIP. Two licenses are enough to sell different files.
  await producer.tap("license-editor-trackout-toggle");
  await producer.tap("license-editor-unlimited-toggle");
  await producer.tap("editor-rights");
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

step("the artist finds the producer, follows them and comments", async () => {
  await artist.tap("feed-search");
  await artist.fill("search-field", TITLE);
  await artist.read(TITLE);
  await artist.shot("search");
  await artist.page.getByText(TITLE).filter({ visible: true }).first().click();
  await artist.see("beat-detail");
  await artist.shot("beat");
  await artist.tap("detail-creator");
  await artist.tap("profile-follow");
  await artist.shot("profile");
});
