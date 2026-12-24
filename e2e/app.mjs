// Helpers that drive the real app in a browser, the way a person would: one browser context is one
// phone. Elements are found by the test ids the components already carry.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { mailboxCode } from "../apps/web-dashboard/scripts/sandbox-local.mjs";
import { playground } from "../apps/web-dashboard/scripts/playground-targets.mjs";
import { webUrl } from "./server.mjs";

// `require` also finds a Playwright that is installed globally next to its browser.
const { chromium } = createRequire(import.meta.url)("playwright");
const SHOTS = process.env.E2E_SCREENSHOTS;

/** A second of silence is refused, so test files are a tone. */
export function toneWav({ seconds, hertz, rate = 44_100 }) {
  const frames = Math.floor(seconds * rate);
  const wav = Buffer.alloc(44 + frames * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + frames * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++)
    wav.writeInt16LE(
      Math.round(Math.sin((i * hertz * 2 * Math.PI) / rate) * 12_000),
      44 + i * 2,
    );
  return wav;
}

/** Uses the upload worker's own FFmpeg, so nothing has to be installed for the tests. */
export const toMp3 = (wav) =>
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      `beathub-ingest-${playground.id}`,
      ...["ffmpeg", "-v", "error", "-i", "pipe:0", "-f", "mp3", "pipe:1"],
    ],
    { input: wav, maxBuffer: 64 * 1024 * 1024 },
  );

export const launch = () => chromium.launch();

export class Phone {
  /** Problems the page reported by itself. A flow passes only when this stays empty. */
  problems = [];

  constructor(name, context, page) {
    this.name = name;
    this.context = context;
    this.page = page;
    page.on("pageerror", (error) => {
      // Chrome reports a sound that is stopped while it is still starting. Nothing went wrong.
      if (!/interrupted by a call to pause/.test(error.message))
        this.problems.push(error.message);
    });
    page.on("response", (response) => {
      if (response.status() >= 500)
        this.problems.push(`${response.status()} ${response.url()}`);
    });
  }

  static async open(browser, name) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const phone = new Phone(name, context, page);
    await page.goto(webUrl);
    return phone;
  }

  /** The visible element with this test id. Screens below the current one stay mounted but hidden. */
  at(id) {
    return this.page.locator(`[data-testid="${id}"]:visible`).last();
  }
  tap(id) {
    return this.at(id).click();
  }
  fill(id, text) {
    return this.at(id).fill(text);
  }
  see(id, options) {
    return this.at(id).waitFor(options);
  }
  /** Waits for visible text anywhere on the screen. */
  read(text) {
    return this.page
      .getByText(text)
      .filter({ visible: true })
      .first()
      .waitFor();
  }

  tapText(text) {
    return this.page.getByText(text).filter({ visible: true }).first().click();
  }
  /** The first visible element whose test id starts like this, such as the post on screen. */
  tapStart(prefix) {
    return this.page
      .locator(`[data-testid^="${prefix}"]:visible`)
      .first()
      .click();
  }

  /** Presses a download and returns the file's bytes. */
  async download(label) {
    const [file] = await Promise.all([
      this.page.waitForEvent("download"),
      this.page.getByLabel(label, { exact: true }).last().click(),
    ]);
    return readFileSync(await file.path());
  }

  async pickFile(id, file) {
    const chooser = this.page.waitForEvent("filechooser");
    await this.tap(id);
    await (await chooser).setFiles(file);
  }

  async shot(label) {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await this.page.screenshot({ path: `${SHOTS}/${label}-${this.name}.png` });
  }

  async signUp({ email, handle, displayName }) {
    await this.tap("welcome-sign-in");
    await this.fill("sign-in-email", email);
    await this.tap("sign-in-send");
    await this.see("code-input");
    let code = null;
    for (let i = 0; i < 40 && !code; i++) {
      code = await mailboxCode(email);
      if (!code) await this.page.waitForTimeout(250);
    }
    assert.ok(code, `no sign-in code for ${email}`);
    // The sixth digit signs in by itself.
    await this.fill("code-input", code);
    await this.see("create-profile");
    await this.fill("profile-handle", handle);
    await this.fill("profile-name", displayName);
    await this.tap("profile-continue");
    await this.see("artist-feed");
    Object.assign(this, { email, handle, displayName });
  }
}
