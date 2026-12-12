import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { playgroundIdentities, testerCount } from "./playground-fixtures.mjs";

test("tester counts are bounded and produce stable, unique identities", () => {
  assert.equal(testerCount(), 6);
  for (const bad of ["1", "101", "2.5", "02", "--testers", ""]) {
    assert.throws(() => testerCount(bad), /2 through 100/);
  }

  const minimum = playgroundIdentities(2);
  const defaults = playgroundIdentities(6);
  const maximum = playgroundIdentities(100);
  assert.deepEqual(minimum.slice(0, 2), defaults.slice(0, 2));
  assert.deepEqual(defaults, playgroundIdentities(6));
  assert.deepEqual(defaults.slice(-3), maximum.slice(-3));
  assert.deepEqual(
    new Set(minimum.slice(0, 2).map(({ role }) => role)),
    new Set(["artist", "producer"]),
  );
  assert.equal(maximum.length, 103);
  assert.equal(new Set(maximum.map(({ email }) => email)).size, 103);
  assert.equal(new Set(maximum.map(({ id }) => id)).size, 103);
  assert.deepEqual(
    defaults.slice(-3).map(({ access }) => access),
    ["owner", "revoked", "never invited"],
  );
  assert.equal(defaults.at(-1).id, undefined);
});

test("previews are deterministic PCM and covers are 256px PNGs", async () => {
  process.env.BEATHUB_LOCAL_PUBLISHABLE_KEY ??= "sb_publishable_fixture";
  const { mediaFixtures } = await import("./seed-sandbox-media.mjs");
  const media = mediaFixtures(true);
  assert.deepEqual(media, mediaFixtures(true));
  assert.equal(media.length, 4);
  const [beat, demo] = media;
  assert.notDeepEqual(beat[4], demo[4]);
  for (const [, , , type, body, duration] of media) {
    if (type === "audio/wav") {
      assert.equal(body.toString("ascii", 0, 4), "RIFF");
      assert.equal(duration, 10);
      assert.equal(body.readUInt32LE(40) / body.readUInt32LE(28), duration);
    } else {
      assert.equal(type, "image/png");
      assert.equal(body.toString("hex", 0, 8), "89504e470d0a1a0a");
      assert.equal(body.readUInt32BE(16), 256);
      assert.equal(body.readUInt32BE(20), 256);
    }
  }
});

test("CLI rejects invalid inputs and refuses OTP output to pipes", () => {
  const script = fileURLToPath(new URL("./playground.mjs", import.meta.url));
  for (const [args, error] of [
    [["up", "--testers", "1"], /2 through 100/],
    [["down", "--all"], /Usage:/],
    [["code", "paper_kick"], /private interactive terminal/],
  ]) {
    const result = spawnSync(process.execPath, [script, ...args], {
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, error);
  }
});
