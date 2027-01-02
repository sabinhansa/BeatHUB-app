import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Rejection } from "./probe.mjs";
import { processUpload } from "./process.mjs";

const root = mkdtempSync(join(tmpdir(), "beathub-process-"));
after(() => rmSync(root, { recursive: true, force: true }));

function make(name, ...args) {
  const path = join(root, name);
  execFileSync("ffmpeg", ["-v", "error", "-y", ...args, path]);
  return path;
}
const tone = (hz, seconds) => [
  "-f",
  "lavfi",
  "-i",
  `sine=frequency=${hz}:sample_rate=44100:duration=${seconds}`,
];

function process(kind, path, mime, options = {}, extra = {}) {
  return processUpload({
    path,
    mime,
    directory: mkdtempSync(join(root, "job-")),
    ticket: { kind, options, max_seconds: 60, ...extra.ticket },
    beat: extra.beat,
  });
}

function samples(path) {
  const raw = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      path,
      "-ac",
      "1",
      "-ar",
      "44100",
      "-f",
      "f32le",
      "pipe:1",
    ],
    { maxBuffer: 1 << 28 },
  );
  return new Float32Array(
    raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length),
  );
}

/** Strength of one frequency in a slice of time. */
function level(data, hz, from, to) {
  let re = 0;
  let im = 0;
  const start = Math.round(from * 44100);
  const end = Math.round(to * 44100);
  for (let i = start; i < end; i++) {
    const angle = (2 * Math.PI * hz * i) / 44100;
    re += data[i] * Math.cos(angle);
    im += data[i] * Math.sin(angle);
  }
  return (2 * Math.hypot(re, im)) / (end - start);
}

const rejects = (promise, code) =>
  assert.rejects(
    promise,
    (error) => error instanceof Rejection && error.message === code,
  );

test("a full beat keeps its bytes and gives a short preview of the chosen window", async () => {
  // Three seconds of 300 Hz, then 900 Hz. The window sits in the second part.
  const beat = make(
    "beat.wav",
    ...tone(300, 10),
    ...tone(900, 10),
    "-filter_complex",
    "[0][1]concat=n=2:v=0:a=1",
  );
  const original = readFileSync(beat);
  const files = await process("master", beat, "audio/wav", {
    previewStartSec: 12,
    previewLengthSec: 5,
  });
  assert.equal(files.master.local, beat);
  assert.deepEqual(readFileSync(beat), original);
  assert.ok(Math.abs(files.master.durationSec - 20) < 0.05);
  assert.ok(Math.abs(files.preview.durationSec - 5) < 0.1);
  assert.ok(files.preview.bytes < files.master.bytes / 10);
  const heard = samples(files.preview.local);
  assert.ok(level(heard, 900, 1, 3) > 20 * level(heard, 300, 1, 3));
});

test("a window past the end moves back inside the beat", async () => {
  const beat = make("short.mp3", ...tone(300, 8));
  const { preview } = await process("master", beat, "audio/mpeg", {
    previewStartSec: 100,
    previewLengthSec: 5,
  });
  assert.ok(Math.abs(preview.durationSec - 5) < 0.1);
});

test("artwork inside a music file is accepted and left out of the preview", async () => {
  const art = make(
    "art.png",
    "-f",
    "lavfi",
    "-i",
    "color=red:s=64x64",
    "-frames:v",
    "1",
  );
  const beat = make(
    "tagged.mp3",
    ...tone(300, 8),
    "-i",
    art,
    "-map",
    "0",
    "-map",
    "1",
    "-disposition:v",
    "attached_pic",
  );
  const { preview } = await process("master", beat, "audio/mpeg", {
    previewStartSec: 0,
    previewLengthSec: 5,
  });
  const streams = execFileSync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "stream=codec_type",
    "-of",
    "csv=p=0",
    preview.local,
  ]);
  assert.equal(streams.toString().trim(), "audio");
});

test("a take is trimmed by its lead and mixed over the beat", async () => {
  const beat = make("under.wav", ...tone(300, 10));
  // The singer is silent for 1.5 s, of which 0.5 s came before the beat started.
  const voice = make("voice.m4a", ...tone(1200, 4), "-af", "adelay=1500:all=1");
  const { audio } = await process(
    "take",
    voice,
    "audio/mp4",
    { leadMs: 500, withBeat: true },
    { beat: { path: beat, mime: "audio/wav" } },
  );
  const heard = samples(audio.local);
  assert.ok(
    level(heard, 300, 0.1, 0.8) > 0.03,
    "the beat plays from the start",
  );
  const onset = [...Array(400).keys()]
    .map((i) => i / 100)
    .find((t) => level(heard, 1200, t, t + 0.02) > 0.02);
  assert.ok(Math.abs(onset - 1) < 0.06, `voice starts at ${onset}`);
  assert.ok(
    Math.abs(audio.durationSec - 5) < 0.15,
    `length ${audio.durationSec}`,
  );
});

test("a take without headphones does not get the beat twice", async () => {
  const voice = make("room.webm", ...tone(1200, 3), "-c:a", "libopus");
  const { audio } = await process("take", voice, "audio/webm", {
    leadMs: 0,
    withBeat: false,
  });
  const heard = samples(audio.local);
  assert.ok(level(heard, 1200, 1, 2) > 0.02);
  assert.ok(level(heard, 300, 1, 2) < 0.002);
});

test("a tall phone video becomes a 720p stream with poster and sound, without its location", async () => {
  const clip = make(
    "clip.mov",
    "-f",
    "lavfi",
    "-i",
    "testsrc=s=1080x1920:r=60:d=2",
    ...tone(500, 2),
    "-metadata",
    "location=+44.4268+026.1025/",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
  );
  const files = await process("video", clip, "video/quicktime");
  assert.deepEqual([files.video.width, files.video.height], [720, 1280]);
  assert.deepEqual([files.poster.width, files.poster.height], [720, 1280]);
  assert.ok(Math.abs(files.audio.durationSec - 2) < 0.15);
  assert.ok(!readFileSync(files.video.local).includes("44.4268"));
});

test("a video is cut, gets the beat under it and takes its cover from the chosen moment", async () => {
  // Red for four seconds, then blue, with a 1500 Hz tone as its own sound.
  const clip = make(
    "cut.mp4",
    "-f",
    "lavfi",
    "-i",
    "color=red:s=360x640:d=4[a];color=blue:s=360x640:d=4[b];[a][b]concat",
    ...tone(1500, 8),
    "-pix_fmt",
    "yuv420p",
  );
  // The beat changes from 300 Hz to 700 Hz after two seconds, and is shorter than the clip.
  const beat = {
    path: make(
      "short-beat.m4a",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=300:sample_rate=44100:duration=2[a];sine=frequency=700:sample_rate=44100:duration=1[b];[a][b]concat=v=0:a=1",
    ),
    mime: "audio/mp4",
  };
  const options = {
    startSec: 2,
    lengthSec: 5,
    coverSec: 6,
    beatId: "x",
    beatStartSec: 1,
    voiceVolume: 0.5,
    beatVolume: 1,
  };
  const files = await process("video", clip, "video/mp4", options, { beat });
  assert.ok(Math.abs(files.video.durationSec - 5) < 0.15);
  const sound = samples(files.audio.local);
  const own = level(sound, 1500, 0.2, 0.8);
  assert.ok(own > 0.03);
  // Beat position 1 to 2, then 2 to 3, then the start again.
  assert.ok(level(sound, 300, 0.2, 0.8) > 1.5 * own);
  assert.ok(level(sound, 700, 1.2, 1.8) > 1.5 * own);
  assert.ok(level(sound, 300, 2.3, 3.7) > 1.5 * own);
  const [red, , blue] = execFileSync("ffmpeg", [
    ...["-v", "error", "-i", files.poster.local, "-vf", "scale=1:1"],
    ...["-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"],
  ]);
  assert.ok(blue > 200 && red < 60);

  const beatOnly = await process(
    "video",
    clip,
    "video/mp4",
    { ...options, voiceVolume: 0 },
    { beat },
  );
  assert.ok(level(samples(beatOnly.audio.local), 1500, 0.2, 4.8) < 0.005);
});

test("a silent video is accepted once it has a beat, and a long one once it is cut", async () => {
  const mute = make(
    "mute-long.mp4",
    ...["-f", "lavfi", "-i", "color=green:s=64x64:r=5:d=70"],
    ...["-pix_fmt", "yuv420p"],
  );
  const beat = { path: make("b.m4a", ...tone(300, 3)), mime: "audio/mp4" };
  const cut = { beatId: "x", startSec: 65 };
  const files = await process("video", mute, "video/mp4", cut, { beat });
  assert.ok(Math.abs(files.audio.durationSec - 5) < 0.2);
  await rejects(
    process("video", mute, "video/mp4", { beatId: "x" }, { beat }),
    "too_long",
  );
  await rejects(
    process("video", mute, "video/mp4", { startSec: 65 }),
    "no_sound",
  );
  await rejects(
    process(
      "video",
      mute,
      "video/mp4",
      { startSec: 80, beatId: "x" },
      { beat },
    ),
    "invalid_media",
  );
});

test("a sideways iPhone video is turned upright", async () => {
  const flat = make(
    "flat.mp4",
    "-f",
    "lavfi",
    "-i",
    "testsrc=s=640x360:d=1",
    ...tone(500, 1),
    "-pix_fmt",
    "yuv420p",
  );
  const turned = make(
    "turned.mp4",
    "-display_rotation",
    "90",
    "-i",
    flat,
    "-c",
    "copy",
  );
  const { video } = await process("video", turned, "video/mp4");
  assert.deepEqual([video.width, video.height], [360, 640]);
});

test("an HDR iPhone video plays as normal colour", async () => {
  const clip = make(
    "hdr.mov",
    "-f",
    "lavfi",
    "-i",
    "testsrc=s=320x640:d=1",
    ...tone(500, 1),
    "-c:v",
    "libx265",
    "-x265-params",
    "log-level=none:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc",
    "-pix_fmt",
    "yuv420p10le",
    "-color_primaries",
    "bt2020",
    "-color_trc",
    "arib-std-b67",
    "-colorspace",
    "bt2020nc",
  );
  const { video } = await process("video", clip, "video/quicktime");
  const colour = execFileSync("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v",
    "-show_entries",
    "stream=pix_fmt,color_transfer",
    "-of",
    "csv=p=0",
    video.local,
  ]);
  assert.match(colour.toString(), /yuv420p,bt709/);
});

test("a photo is turned upright, cropped square and loses its location", async () => {
  const plain = readFileSync(
    make(
      "photo.jpg",
      "-f",
      "lavfi",
      "-i",
      "testsrc=s=1600x1200",
      "-frames:v",
      "1",
    ),
  );
  // An EXIF block with orientation 6 (turn right) and a marker standing in for GPS data.
  const tiff = Buffer.concat([
    Buffer.from("4d4d002a00000008", "hex"),
    Buffer.from(
      "0002" +
        "0112000300000001" +
        "00060000" +
        "010e000200000010" +
        "00000026" +
        "00000000",
      "hex",
    ),
    Buffer.from("GPS-44.42-26.10\0"),
  ]);
  const body = Buffer.concat([Buffer.from("Exif\0\0"), tiff]);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(body.length + 2);
  const path = join(root, "exif.jpg");
  writeFileSync(
    path,
    Buffer.concat([
      plain.subarray(0, 2),
      Buffer.from("ffe1", "hex"),
      length,
      body,
      plain.subarray(2),
    ]),
  );
  const { avatar } = await process("avatar", path, "image/jpeg");
  assert.deepEqual([avatar.width, avatar.height], [512, 512]);
  assert.ok(!readFileSync(avatar.local).includes("GPS-44"));
  const { cover } = await process("cover", path, "image/jpeg");
  assert.deepEqual([cover.width, cover.height], [1080, 1440]);
});

test("files that are not what they claim, too long, silent or cut off are refused", async () => {
  const wav = make("plain.wav", ...tone(300, 3));
  await rejects(
    process("master", wav, "audio/mpeg", {
      previewStartSec: 0,
      previewLengthSec: 5,
    }),
    "invalid_media",
  );
  await rejects(
    process(
      "master",
      wav,
      "audio/wav",
      { previewStartSec: 0, previewLengthSec: 5 },
      { ticket: { max_seconds: 2 } },
    ),
    "too_long",
  );
  const text = join(root, "text.wav");
  writeFileSync(text, "this is not audio at all, only text");
  await rejects(process("master", text, "audio/wav"), "unsupported_media");
  const mute = make(
    "mute.mp4",
    "-f",
    "lavfi",
    "-i",
    "testsrc=s=320x240:d=1",
    "-pix_fmt",
    "yuv420p",
  );
  await rejects(process("video", mute, "video/mp4"), "no_sound");
  const cut = join(root, "cut.zip");
  writeFileSync(cut, Buffer.from("504b030414000000", "hex"));
  await rejects(process("master", cut, "application/zip"), "invalid_media");
  const whole = join(root, "kit.zip");
  // An empty entry is enough: the worker stores archives and never unpacks them.
  writeFileSync(
    whole,
    Buffer.concat([
      Buffer.from("504b0304", "hex"),
      Buffer.alloc(26),
      Buffer.from("504b0506", "hex"),
      Buffer.alloc(18),
    ]),
  );
  const files = await process("master", whole, "application/zip");
  assert.deepEqual(Object.keys(files), ["master"]);
});
